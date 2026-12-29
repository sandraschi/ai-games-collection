// Vector Rally (Paper Racetrack) - Graph-paper inertia racing with BFS optimal ghost car

const CELL = 20;
const COLS = 45;
const ROWS = 29;

const canvas = document.getElementById('trackCanvas');
const ctx = canvas.getContext('2d');

// Build three procedural tracks on a 45x29 grid:
// 0 = grass, 1 = asphalt, 2 = start, 3 = finish
function buildTrack(index) {
    const grid = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    const paintRect = (x0, y0, x1, y1, val = 1) => {
        for (let y = Math.max(1, y0); y <= Math.min(ROWS - 2, y1); y++) {
            for (let x = Math.max(1, x0); x <= Math.min(COLS - 2, x1); x++) {
                grid[y][x] = val;
            }
        }
    };

    let start = { x: 5, y: 23 };
    if (index === 0) {
        // Circuit 1: Wide sweeping Monza-style S-oval
        paintRect(3, 19, 36, 25, 1);
        paintRect(31, 6, 39, 24, 1);
        paintRect(10, 4, 38, 10, 1);
        paintRect(4, 5, 11, 16, 1);
        paintRect(4, 12, 22, 17, 1);
        // Carve inner islands cleanly
        paintRect(13, 11, 29, 18, 0);
        paintRect(12, 18, 29, 19, 1);
        // Start & finish (left-to-right on top-left -> bottom-right -> finish at top-left)
        for (let y = 20; y <= 24; y++) grid[y][4] = 2;
        for (let x = 5; x <= 10; x++) grid[6][x] = 3;
        start = { x: 4, y: 22 };
    } else if (index === 1) {
        // Circuit 2: Vienna Ring (clockwise chicane)
        paintRect(3, 20, 26, 25, 1);
        paintRect(21, 13, 27, 24, 1);
        paintRect(22, 13, 40, 18, 1);
        paintRect(35, 4, 41, 17, 1);
        paintRect(8, 4, 40, 9, 1);
        for (let y = 21; y <= 24; y++) grid[y][4] = 2;
        for (let y = 5; y <= 8; y++) grid[y][9] = 3;
        start = { x: 4, y: 22 };
    } else {
        // Circuit 3: Alpine Hairpins
        paintRect(3, 22, 39, 26, 1);
        paintRect(35, 14, 40, 25, 1);
        paintRect(8, 13, 39, 17, 1);
        paintRect(7, 5, 12, 16, 1);
        paintRect(8, 4, 40, 8, 1);
        for (let y = 23; y <= 25; y++) grid[y][4] = 2;
        for (let y = 5; y <= 7; y++) grid[y][39] = 3;
        start = { x: 4, y: 24 };
    }
    return { grid, start };
}

// Check if line segment (x0,y0)->(x1,y1) stays on asphalt/start/finish
function segmentClear(grid, x0, y0, x1, y1) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 3;
    if (steps === 0) return grid[y0] && grid[y0][x0] > 0;
    for (let i = 1; i <= steps; i++) {
        const x = Math.round(x0 + ((x1 - x0) * i) / steps);
        const y = Math.round(y0 + ((y1 - y0) * i) / steps);
        if (x < 0 || x >= COLS || y < 0 || y >= ROWS || grid[y][x] === 0) {
            return false;
        }
    }
    return true;
}

// BFS optimal solver over (x, y, vx, vy) state space
function computeOptimalGhost(grid, start) {
    const MAX_V = 6;
    const key = (x, y, vx, vy) => `${x},${y},${vx},${vy}`;
    const startKey = key(start.x, start.y, 0, 0);
    const parent = new Map();
    parent.set(startKey, null);
    const queue = [{ x: start.x, y: start.y, vx: 0, vy: 0 }];
    let head = 0;

    while (head < queue.length && head < 180000) {
        const cur = queue[head++];
        if (grid[cur.y][cur.x] === 3 && (cur.vx !== 0 || cur.vy !== 0)) {
            const path = [];
            let k = key(cur.x, cur.y, cur.vx, cur.vy);
            while (k) {
                const [x, y] = k.split(',').map(Number);
                path.push({ x, y });
                k = parent.get(k);
            }
            return path.reverse();
        }
        for (let dvx = -1; dvx <= 1; dvx++) {
            for (let dvy = -1; dvy <= 1; dvy++) {
                const nvx = cur.vx + dvx;
                const nvy = cur.vy + dvy;
                if (Math.abs(nvx) > MAX_V || Math.abs(nvy) > MAX_V) continue;
                if (nvx === 0 && nvy === 0) continue;
                const nx = cur.x + nvx;
                const ny = cur.y + nvy;
                if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
                if (!segmentClear(grid, cur.x, cur.y, nx, ny)) continue;
                const nk = key(nx, ny, nvx, nvy);
                if (!parent.has(nk)) {
                    parent.set(nk, key(cur.x, cur.y, cur.vx, cur.vy));
                    queue.push({ x: nx, y: ny, vx: nvx, vy: nvy });
                }
            }
        }
    }
    return null;
}

let trackIdx = 0;
let track = null;
let ghostPath = null;
let showGhost = true;
let car = null; // { x, y, vx, vy, turns, crashes, finished }
let trail = [];
let history = [];
let hoverCandidate = null;

function initCircuit(idx) {
    trackIdx = idx;
    track = buildTrack(idx);
    car = { x: track.start.x, y: track.start.y, vx: 0, vy: 0, turns: 0, crashes: 0, finished: false };
    trail = [{ x: car.x, y: car.y, crash: false }];
    history = [];
    ghostPath = computeOptimalGhost(track.grid, track.start);
    draw();
}

function getCandidates() {
    if (car.finished) return [];
    const list = [];
    for (let dvx = -1; dvx <= 1; dvx++) {
        for (let dvy = -1; dvy <= 1; dvy++) {
            const nvx = car.vx + dvx;
            const nvy = car.vy + dvy;
            const nx = car.x + nvx;
            const ny = car.y + nvy;
            if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
            const clear = segmentClear(track.grid, car.x, car.y, nx, ny);
            list.push({ nx, ny, nvx, nvy, clear });
        }
    }
    return list;
}

function applyCandidate(cand) {
    if (car.finished) return;
    history.push({ car: { ...car }, trail: trail.map(t => ({ ...t })) });
    car.turns += 1;
    if (!cand.clear) {
        // Crash: stay at previous cell, zero velocity, +1 penalty turn
        car.vx = 0;
        car.vy = 0;
        car.crashes += 1;
        car.turns += 1;
        trail.push({ x: cand.nx, y: cand.ny, crash: true });
        trail.push({ x: car.x, y: car.y, crash: false });
    } else {
        car.x = cand.nx;
        car.y = cand.ny;
        car.vx = cand.nvx;
        car.vy = cand.nvy;
        trail.push({ x: car.x, y: car.y, crash: false });
        if (track.grid[car.y][car.x] === 3) {
            car.finished = true;
        }
    }
    draw();
}

function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Paper background
    ctx.fillStyle = '#f7f3e8';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw track cells
    for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
            const v = track.grid[y][x];
            if (v === 1) {
                ctx.fillStyle = '#e5e0d5';
                ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
            } else if (v === 2) {
                ctx.fillStyle = 'rgba(42, 157, 85, 0.35)';
                ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
            } else if (v === 3) {
                // Checkered finish
                ctx.fillStyle = (x + y) % 2 === 0 ? '#2b2d30' : '#f7f3e8';
                ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
            } else {
                ctx.fillStyle = 'rgba(130, 168, 120, 0.22)';
                ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
            }
        }
    }

    // Millimeter graph-paper grid lines
    ctx.strokeStyle = 'rgba(58, 114, 168, 0.2)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= COLS; x++) {
        ctx.beginPath();
        ctx.moveTo(x * CELL + 0.5, 0);
        ctx.lineTo(x * CELL + 0.5, ROWS * CELL);
        ctx.stroke();
    }
    for (let y = 0; y <= ROWS; y++) {
        ctx.beginPath();
        ctx.moveTo(0, y * CELL + 0.5);
        ctx.lineTo(COLS * CELL, y * CELL + 0.5);
        ctx.stroke();
    }

    // Ghost optimal racing line (up to current turn + full faint line)
    if (showGhost && ghostPath && ghostPath.length > 1) {
        ctx.strokeStyle = 'rgba(36, 104, 178, 0.28)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ghostPath.forEach((pt, idx) => {
            const px = pt.x * CELL + CELL / 2;
            const py = pt.y * CELL + CELL / 2;
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.setLineDash([]);

        // Ghost car current position at player's turn
        const gIdx = Math.min(car.turns, ghostPath.length - 1);
        const gp = ghostPath[gIdx];
        ctx.fillStyle = '#2468b2';
        ctx.beginPath();
        ctx.arc(gp.x * CELL + CELL / 2, gp.y * CELL + CELL / 2, 5.5, 0, Math.PI * 2);
        ctx.fill();
    }

    // Player fountain-pen trail
    for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1];
        const b = trail[i];
        ctx.strokeStyle = b.crash ? 'rgba(180, 60, 40, 0.45)' : '#c8332b';
        ctx.lineWidth = b.crash ? 1.5 : 3;
        ctx.beginPath();
        ctx.moveTo(a.x * CELL + CELL / 2, a.y * CELL + CELL / 2);
        ctx.lineTo(b.x * CELL + CELL / 2, b.y * CELL + CELL / 2);
        ctx.stroke();
    }

    // Inertia projection center
    const projX = (car.x + car.vx) * CELL + CELL / 2;
    const projY = (car.y + car.vy) * CELL + CELL / 2;
    if (!car.finished && (car.vx !== 0 || car.vy !== 0)) {
        ctx.strokeStyle = 'rgba(200, 51, 43, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(car.x * CELL + CELL / 2, car.y * CELL + CELL / 2);
        ctx.lineTo(projX, projY);
        ctx.stroke();
        ctx.setLineDash([]);
    }

    // Candidate acceleration dots
    const cands = getCandidates();
    for (const c of cands) {
        const cx = c.nx * CELL + CELL / 2;
        const cy = c.ny * CELL + CELL / 2;
        const isHover = hoverCandidate && hoverCandidate.nx === c.nx && hoverCandidate.ny === c.ny;
        ctx.fillStyle = c.clear
            ? (isHover ? '#ff3b30' : 'rgba(200, 51, 43, 0.85)')
            : 'rgba(130, 130, 130, 0.55)';
        ctx.beginPath();
        ctx.arc(cx, cy, isHover ? 7 : 5, 0, Math.PI * 2);
        ctx.fill();
        if (isHover) {
            ctx.strokeStyle = '#1b2838';
            ctx.lineWidth = 2;
            ctx.stroke();
        }
    }

    // Player car marker
    ctx.fillStyle = '#c8332b';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(car.x * CELL + CELL / 2, car.y * CELL + CELL / 2, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Update HUD
    const ghostTurns = ghostPath ? ghostPath.length - 1 : '?';
    document.getElementById('statsText').textContent =
        `Turns: ${car.turns} | Crashes: ${car.crashes} | Velocity: (${car.vx}, ${car.vy}) | Optimal Ghost: ${ghostTurns} turns`;

    const statusEl = document.getElementById('statusText');
    if (car.finished) {
        const diff = ghostPath ? car.turns - (ghostPath.length - 1) : 0;
        statusEl.textContent = diff <= 0
            ? `FINISH in ${car.turns} turns! You matched the BFS optimal racing line!`
            : `FINISH in ${car.turns} turns (+${diff} behind the BFS optimal ghost).`;
    } else {
        statusEl.textContent = 'Click one of the 9 red ink dots to set your next velocity vector.';
    }
}

function findNearestCandidate(mx, my) {
    const cands = getCandidates();
    let best = null;
    let bestD = 16;
    for (const c of cands) {
        const dx = mx - (c.nx * CELL + CELL / 2);
        const dy = my - (c.ny * CELL + CELL / 2);
        const d = Math.hypot(dx, dy);
        if (d < bestD) {
            bestD = d;
            best = c;
        }
    }
    return best;
}

canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    hoverCandidate = findNearestCandidate(e.clientX - rect.left, e.clientY - rect.top);
    draw();
});

canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const hit = findNearestCandidate(e.clientX - rect.left, e.clientY - rect.top);
    if (hit) applyCandidate(hit);
});

document.getElementById('trackSelect').addEventListener('change', (e) => {
    initCircuit(parseInt(e.target.value, 10));
});

document.getElementById('toggleGhostBtn').addEventListener('click', (e) => {
    showGhost = !showGhost;
    e.target.textContent = `Ghost: ${showGhost ? 'ON' : 'OFF'}`;
    draw();
});

document.getElementById('undoBtn').addEventListener('click', () => {
    if (!history.length) return;
    const prev = history.pop();
    car = prev.car;
    trail = prev.trail;
    draw();
});

document.getElementById('resetBtn').addEventListener('click', () => initCircuit(trackIdx));

initCircuit(0);
