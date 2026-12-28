#!/usr/bin/env python3
"""
Real KataGo Backend Server
Runs actual KataGo engine (AlphaGo-level AI!)
**Timestamp**: 2025-12-03
"""

import asyncio
import os
import socket
import subprocess
import sys
from pathlib import Path

import aiohttp_cors
from aiohttp import web
from engine_input import single_line, whole_number


class KataGoEngine:
    def __init__(self, exe_path, model_path=None, config_path=None):
        self.exe_path = exe_path
        self.model_path = model_path
        self.config_path = config_path
        self.process = None

    def is_running(self):
        """KataGo exits at once when it has no network file"""
        return self.process is not None and self.process.returncode is None

    async def start(self):
        """Start KataGo process"""
        args = [self.exe_path, "gtp"]
        if self.model_path:
            args.extend(["-model", self.model_path])
        if self.config_path:
            args.extend(["-config", self.config_path])
        self.process = await asyncio.create_subprocess_exec(
            *args,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            cwd=str(Path(self.exe_path).resolve().parent),
        )

        # Initialize GTP
        await self.send_command("name")
        response = await self.wait_for_response()
        if not response or not self.is_running():
            err = ""
            if self.process and self.process.stderr:
                try:
                    err_bytes = await asyncio.wait_for(self.process.stderr.read(2048), timeout=1.0)
                    err = err_bytes.decode(errors="replace").strip()
                except Exception:
                    pass
            raise RuntimeError(f"KataGo failed to initialize GTP: {err or 'process exited'}")
        print(f"[OK] KataGo engine initialized: {response}")

    async def send_command(self, command):
        """Send command to KataGo"""
        if self.process and self.process.stdin:
            self.process.stdin.write(f"{command}\n".encode())
            await self.process.stdin.drain()

    async def wait_for_response(self):
        """Wait for a complete GTP response (terminated by a blank line)."""
        response_lines = []
        started = False
        while True:
            line = await self.process.stdout.readline()
            if not line:
                break
            decoded = line.decode(errors="replace").strip()
            if not started:
                if decoded == "":
                    continue
                if decoded.startswith("="):
                    started = True
                    first = decoded[1:].strip()
                    if first:
                        response_lines.append(first)
                elif decoded.startswith("?"):
                    started = True
                    response_lines.append(decoded)
            else:
                if decoded == "":
                    break
                response_lines.append(decoded)
        return " ".join(response_lines)

    async def get_best_move(self, board_size=19, moves=[], komi=7.5):
        """Get best move from position"""
        # Clear board
        await self.send_command(f"boardsize {board_size}")
        await self.wait_for_response()

        await self.send_command("clear_board")
        await self.wait_for_response()

        # Set komi
        await self.send_command(f"komi {komi}")
        await self.wait_for_response()

        # Play moves
        for move in moves:
            await self.send_command(f"play {move}")
            await self.wait_for_response()

        # Get best move
        await self.send_command("genmove b" if len(moves) % 2 == 0 else "genmove w")
        move = await self.wait_for_response()

        return move


# Global engine instance
engine = None


async def handle_get_move(request):
    """Handle move requests from frontend"""
    try:
        data = await request.json()
        board_size = whole_number(data.get("board_size", 19), 2, 19)
        moves = [single_line(move, 12) for move in data.get("moves", [])]
        komi = float(data.get("komi", 7.5))

        print(f"📩 Go move request: Size={board_size}, Moves={len(moves)}")

        move = await engine.get_best_move(board_size, moves, komi)

        print(f"[OK] Best move: {move}")

        return web.json_response(
            {
                "success": True,
                "move": move,
                "engine": "KataGo",
                "strength": "AlphaGo Level",
            }
        )

    except Exception as e:
        print(f"[ERROR] Error: {e}")
        return web.json_response({"success": False, "error": str(e)}, status=500)


async def handle_status(request):
    """Status endpoint"""
    return web.json_response(
        {
            "status": "online",
            "engine": "KataGo",
            "version": "v1.15.3",
            "strength": "AlphaGo Level (~5000 ELO)",
            "ready": engine is not None and engine.is_running(),
        }
    )


def is_port_in_use(port):
    """Check if port is already in use"""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        try:
            s.bind(("127.0.0.1", port))
            return False
        except OSError:
            return True


def kill_process_on_port(port):
    """Kill process using the specified port (Windows)"""
    try:
        # Find process using the port
        result = subprocess.run(
            ["netstat", "-ano"], capture_output=True, text=True, check=True
        )

        for line in result.stdout.split("\n"):
            if f":{port}" in line and "LISTENING" in line:
                parts = line.split()
                if len(parts) >= 5:
                    pid = parts[-1]
                    # Kill the process
                    subprocess.run(
                        ["taskkill", "/F", "/PID", pid],
                        capture_output=True,
                        check=False,
                    )
                    print(f"[WARN]  Killed process {pid} using port {port}")
                    return True
        return False
    except Exception as e:
        print(f"[WARN]  Could not kill process on port {port}: {e}")
        return False


async def start_background_tasks(app):
    """Start KataGo engine on startup"""
    global engine

    try:
        # Find KataGo executable, model, and config (env vars override auto-detect if valid)
        repo_root = Path(__file__).resolve().parent.parent
        katago_dir = repo_root / "katago"
        env_path = os.environ.get("KATAGO_PATH")
        katago_exe = None
        if env_path and Path(env_path).is_file():
            katago_exe = env_path
            print(f"[OK] Found KataGo (from env): {katago_exe}")
        else:
            if env_path:
                print(
                    f"[WARN] KATAGO_PATH does not exist ({env_path}); falling back to repo binary",
                    file=sys.stderr,
                )
            katago_paths = [
                katago_dir / "katago.exe",
                katago_dir / "KataGo.exe",
                katago_dir / "katago",
            ]

            for path in katago_paths:
                if path.is_file():
                    katago_exe = str(path.resolve())
                    break

        if not katago_exe:
            print("[ERROR] ERROR: KataGo executable not found!", file=sys.stderr)
            print("Expected paths:", file=sys.stderr)
            for p in katago_paths:
                print(f"  - {p}", file=sys.stderr)
            print(
                "[WARN]  Server will start but Go features will not work!",
                file=sys.stderr,
            )
            return

        # Find KataGo neural network model (.bin.gz or .txt.gz)
        env_model = os.environ.get("KATAGO_MODEL")
        model_path = None
        if env_model and Path(env_model).is_file():
            model_path = env_model
        else:
            for pattern in ("*.bin.gz", "*.txt.gz"):
                matches = sorted(katago_dir.glob(pattern))
                if matches:
                    model_path = str(matches[0].resolve())
                    break

        # Find KataGo GTP config
        env_cfg = os.environ.get("KATAGO_CONFIG")
        config_path = None
        if env_cfg and Path(env_cfg).is_file():
            config_path = env_cfg
        elif (katago_dir / "default_gtp.cfg").is_file():
            config_path = str((katago_dir / "default_gtp.cfg").resolve())

        if not model_path:
            print(
                f"[ERROR] No KataGo model (*.bin.gz / *.txt.gz) found in {katago_dir}",
                file=sys.stderr,
            )
            return

        print(f"[OK] Found KataGo: {katago_exe} (model={Path(model_path).name})")

        engine = KataGoEngine(katago_exe, model_path=model_path, config_path=config_path)
        await engine.start()
        print("[START] KataGo backend ready!")
    except Exception as e:
        print(f"[ERROR] CRITICAL ERROR starting KataGo engine: {e}", file=sys.stderr)
        import traceback

        traceback.print_exc(file=sys.stderr)
        print(
            "[WARN]  Server will start but Go features will not work!", file=sys.stderr
        )


def main():
    port = int(os.environ.get("KATAGO_PORT", 11213))

    # Check if port is in use
    if is_port_in_use(port):
        print(f"[WARN]  Port {port} is already in use!")
        print(f"Attempting to free port {port}...")
        if kill_process_on_port(port):
            import time

            time.sleep(1)  # Wait a moment for port to be freed
            if is_port_in_use(port):
                print(
                    f"[ERROR] Port {port} is still in use. Please close the process manually."
                )
                print(f"   Run: netstat -ano | findstr :{port}")
                sys.exit(1)
        else:
            print(
                f"[ERROR] Could not free port {port}. Please close the process manually."
            )
            print(f"   Run: netstat -ano | findstr :{port}")
            sys.exit(1)

    app = web.Application()

    # CORS configuration
    cors = aiohttp_cors.setup(
        app,
        defaults={
            "*": aiohttp_cors.ResourceOptions(
                allow_credentials=True,
                expose_headers="*",
                allow_headers="*",
                allow_methods="*",
            )
        },
    )

    # Routes
    app.router.add_post("/api/move", handle_get_move)
    app.router.add_get("/api/status", handle_status)

    # Add CORS to all routes
    for route in list(app.router.routes()):
        cors.add(route)

    # Startup
    app.on_startup.append(start_background_tasks)

    print()
    print("===================================================")
    print("  REAL KATAGO BACKEND SERVER")
    print("===================================================")
    print()
    print("Port: 9545 (Go backend)")
    print("Frontend: http://localhost:9876")
    print()
    print("Press Ctrl+C to stop")
    print()

    try:
        print(f"[INFO] Starting web server on port {port}...")
        web.run_app(app, host=os.environ.get("KATAGO_HOST", "127.0.0.1"), port=port)
    except OSError as e:
        if e.errno == 10048:
            print(f"[ERROR] ERROR: Port {port} conflict: {e}", file=sys.stderr)
            print(f"   Another process is using port {port}", file=sys.stderr)
            print(f"   Run: netstat -ano | findstr :{port}", file=sys.stderr)
        else:
            print(f"[ERROR] ERROR: Server failed to start: {e}", file=sys.stderr)
            import traceback

            traceback.print_exc(file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        print("\n[WARN]  Server stopped by user")
        sys.exit(0)
    except Exception as e:
        print(f"[ERROR] CRITICAL ERROR: {e}", file=sys.stderr)
        import traceback

        traceback.print_exc(file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
