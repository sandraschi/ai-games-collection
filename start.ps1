Param([switch]$Headless, [switch]$NoEngines)

if ($Headless -and -not $env:AI_GAMES_HEADLESS_HANDOFF) {
    $env:AI_GAMES_HEADLESS_HANDOFF = '1'
    $shellExe = if (Get-Command pwsh -ErrorAction SilentlyContinue) { 'pwsh' } else { 'powershell' }
    Start-Process $shellExe -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $PSCommandPath, '-Headless' -WindowStyle Hidden
    exit
}

$ErrorActionPreference = "Continue"
$ScriptRoot = Split-Path -Parent $PSCommandPath
$BackendPort = 10987
$LogsDir = Join-Path $ScriptRoot "logs"
New-Item -ItemType Directory -Force -Path $LogsDir | Out-Null

$FleetStartPath = Join-Path $ScriptRoot "scripts\FleetStartMode.ps1"
if (Test-Path -LiteralPath $FleetStartPath) {
    . $FleetStartPath
}

$EnginePorts = @(11211, 11212, 11213, 11214, 11216, 11351, 11352, 11353)

# Native engine wiring: registry ports, same scheme as Docker mode.
$env:AI_STOCKFISH_PORT = "11211"
$env:YANEURAOU_PORT = "11212"
$env:KATAGO_PORT = "11213"
$env:EDAX_PORT = "11214"
$env:OPENSPIEL_PORT = "11216"
$env:PIKAFISH_PORT = "11351"
$env:FAIRY_STOCKFISH_PORT = "11352"
$env:RAPFI_PORT = "11353"
$env:STOCKFISH_URL = "http://localhost:11211"
$env:SHOGI_URL = "http://localhost:11212"
$env:GO_URL = "http://localhost:11213"
$env:EDAX_URL = "http://localhost:11214"
$env:OPENSPIEL_URL = "http://localhost:11216"
$env:PIKAFISH_URL = "http://localhost:11351"
$env:FAIRY_STOCKFISH_URL = "http://localhost:11352"
$env:RAPFI_URL = "http://localhost:11353"

# Resolve project venv Python (avoid hidden pwsh + uv PATH failures)
$VenvPython = Join-Path $ScriptRoot ".venv\Scripts\python.exe"
if (-not (Test-Path -LiteralPath $VenvPython)) {
    Write-Host "Creating Python virtual environment via uv sync..." -ForegroundColor Yellow
    Push-Location $ScriptRoot
    uv sync
    Pop-Location
}
if (-not (Test-Path -LiteralPath $VenvPython)) {
    Write-Host "ERROR: Missing $VenvPython. Run 'uv sync' in $ScriptRoot first." -ForegroundColor Red
    exit 1
}

Write-Host 'Starting ai-games-collection...' -ForegroundColor Cyan

# Port zombie clearing (single query, filtered in memory)
$PortsToClear = @($BackendPort) + $EnginePorts
$existingListeners = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $PortsToClear -contains $_.LocalPort }
foreach ($conn in $existingListeners) {
    Stop-Process -Id $conn.OwningProcess -Force -ErrorAction SilentlyContinue
}

# Start engine servers directly with the project venv Python
$EngineDefs = @(
    @{ Name = "Stockfish";       Key = "stockfish";       Script = "engines\stockfish-server.py";       Port = 11211; Health = "/api/status" },
    @{ Name = "YaneuraOu";       Key = "shogi";           Script = "engines\shogi-server.py";           Port = 11212; Health = "/api/status" },
    @{ Name = "KataGo";          Key = "go";              Script = "engines\go-server.py";              Port = 11213; Health = "/api/status" },
    @{ Name = "Edax";            Key = "edax";            Script = "engines\edax-server.py";            Port = 11214; Health = "/api/status" },
    @{ Name = "OpenSpiel";       Key = "openspiel";       Script = "engines\open_spiel_server.py";      Port = 11216; Health = "/api/games" },
    @{ Name = "Pikafish";        Key = "pikafish";        Script = "engines\pikafish-server.py";        Port = 11351; Health = "/api/status" },
    @{ Name = "Fairy-Stockfish"; Key = "fairy-stockfish"; Script = "engines\fairy-stockfish-server.py"; Port = 11352; Health = "/api/status" },
    @{ Name = "Rapfi";           Key = "rapfi";           Script = "engines\rapfi-server.py";           Port = 11353; Health = "/api/status" }
)

if (-not $NoEngines) {
    Write-Host 'Starting AI engines...' -ForegroundColor Cyan
    foreach ($eng in $EngineDefs) {
        $scriptPath = Join-Path $ScriptRoot $eng.Script
        if (-not (Test-Path -LiteralPath $scriptPath)) {
            Write-Host "  $($eng.Name): skipped ($scriptPath missing)" -ForegroundColor Yellow
            continue
        }
        $outLog = Join-Path $LogsDir "engine-$($eng.Key).stdout.log"
        $errLog = Join-Path $LogsDir "engine-$($eng.Key).stderr.log"
        $proc = Start-Process -FilePath $VenvPython `
            -ArgumentList @($scriptPath) `
            -WorkingDirectory $ScriptRoot `
            -WindowStyle Hidden `
            -RedirectStandardOutput $outLog `
            -RedirectStandardError $errLog `
            -PassThru
        Write-Host "  $($eng.Name) starting on port $($eng.Port) (PID $($proc.Id))..." -ForegroundColor Gray
    }
}

# Start FastAPI gateway directly with project venv Python
Write-Host 'Starting gateway...' -ForegroundColor Cyan
$gwOut = Join-Path $LogsDir "gateway.stdout.log"
$gwErr = Join-Path $LogsDir "gateway.stderr.log"
$GatewayProc = Start-Process -FilePath $VenvPython `
    -ArgumentList @("-m", "uvicorn", "web_sota.server:app", "--host", "127.0.0.1", "--port", "$BackendPort", "--log-level", "warning") `
    -WorkingDirectory $ScriptRoot `
    -WindowStyle Hidden `
    -RedirectStandardOutput $gwOut `
    -RedirectStandardError $gwErr `
    -PassThru

# Gateway readiness poll
$gwReady = $false
for ($i = 0; $i -lt 60; $i++) {
    try {
        $r = Invoke-WebRequest -Uri "http://127.0.0.1:$BackendPort/health" -TimeoutSec 2 -UseBasicParsing -ErrorAction Stop
        if ($r.StatusCode -eq 200) { $gwReady = $true; break }
    } catch {}
    Start-Sleep 1
}

if ($gwReady) {
    Write-Host "Gateway ready on http://127.0.0.1:$BackendPort (PID $($GatewayProc.Id))" -ForegroundColor Green
} else {
    Write-Host "WARNING: Gateway did not respond on :$BackendPort (see $gwErr)" -ForegroundColor Red
}

# Engine readiness report (up to 10s wait for engines to bind)
if (-not $NoEngines) {
    $deadline = (Get-Date).AddSeconds(10)
    $upMap = @{}
    while ((Get-Date) -lt $deadline) {
        foreach ($eng in $EngineDefs) {
            if ($upMap[$eng.Key]) { continue }
            try {
                $resp = Invoke-WebRequest -Uri "http://127.0.0.1:$($eng.Port)$($eng.Health)" -TimeoutSec 1 -UseBasicParsing -ErrorAction Stop
                if ($resp.StatusCode -eq 200) { $upMap[$eng.Key] = $true }
            } catch {}
        }
        if ($upMap.Count -eq $EngineDefs.Count) { break }
        Start-Sleep -Milliseconds 500
    }
    foreach ($eng in $EngineDefs) {
        if ($upMap[$eng.Key]) {
            Write-Host "  $($eng.Name) ready on http://127.0.0.1:$($eng.Port)" -ForegroundColor Green
        } else {
            Write-Host "  $($eng.Name) NOT ready on :$($eng.Port) (check logs\engine-$($eng.Key).stderr.log)" -ForegroundColor Yellow
        }
    }
}

Write-Host "Games:    http://127.0.0.1:$BackendPort/" -ForegroundColor Yellow
Write-Host "AI disabled: start with -NoEngines or run just serve" -ForegroundColor DarkGray

# Open browser (unless -Headless)
if (-not $Headless) {
    Start-Process "http://127.0.0.1:$BackendPort/"
}

# Keep-alive while gateway runs
while (-not $GatewayProc.HasExited) {
    Start-Sleep 2
}
Write-Host "Gateway exited with code $($GatewayProc.ExitCode). Check $gwErr" -ForegroundColor Red
