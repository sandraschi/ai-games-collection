// Fermat's Optics - Stained-glass laser & prism puzzle with additive RGB mixing

const COLS = 10;
const ROWS = 8;
const CELL = 60;

// Bitmask colors: R=1, G=2, B=4
const COLOR_HEX = {
    1: '#ff4242', // Red
    2: '#42ff6e', // Green
    3: '#ffe842', // Yellow (R+G)
    4: '#4290ff', // Blue
    5: '#ff52f0', // Magenta (R+B)
    6: '#42f6ff', // Cyan (G+B)
    7: '#ffffff', // White (R+G+B)
};

// Directions: 0=Right, 1=Down, 2=Left, 3=Up
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

// Reflect direction on '/' (orient=0) or '\' (orient=1)
function reflectDir(dir, orient) {
    if (orient === 0) {
        // '/' mirror: R->U, U->R, L->D, D->L
        return [3, 2, 1, 0][dir];
    }
    // '\' mirror: R->D, D->R, L->U, U->L
    return [1, 0, 3, 2][dir];
}

const LEVELS = [
    {
        name: '1. First Reflection',
        items: [
            { x: 1, y: 4, kind: 'emitter', dir: 0, color: 1 },
            { x: 6, y: 4, kind: 'mirror', orient: 1 },
            { x: 6, y: 1, kind: 'target', color: 1 },
            { x: 3, y: 2, kind: 'wall' },
        ],
    },
    {
        name: '2. Golden Nave (R + G = Yellow)',
        items: [
            { x: 1, y: 2, kind: 'emitter', dir: 0, color: 1 },
            { x: 1, y: 6, kind: 'emitter', dir: 0, color: 2 },
            { x: 5, y: 2, kind: 'mirror', orient: 0 },
            { x: 5, y: 6, kind: 'mirror', orient: 1 },
            { x: 5, y: 4, kind: 'target', color: 3 },
        ],
    },
    {
        name: '3. Twin Rose (Beam Splitter)',
        items: [
            { x: 1, y: 4, kind: 'emitter', dir: 0, color: 4 },
            { x: 4, y: 4, kind: 'splitter', orient: 1 },
            { x: 4, y: 1, kind: 'target', color: 4 },
            { x: 8, y: 4, kind: 'mirror', orient: 0 },
            { x: 8, y: 6, kind: 'target', color: 4 },
        ],
    },
    {
        name: '4. Venetian Magenta (R + B)',
        items: [
            { x: 1, y: 1, kind: 'emitter', dir: 0, color: 1 },
            { x: 8, y: 6, kind: 'emitter', dir: 2, color: 4 },
            { x: 5, y: 1, kind: 'mirror', orient: 0 },
            { x: 5, y: 6, kind: 'splitter', orient: 0 },
            { x: 5, y: 4, kind: 'target', color: 5 },
            { x: 2, y: 6, kind: 'target', color: 4 },
        ],
    },
    {
        name: '5. Stained Glass Filter',
        items: [
            { x: 1, y: 3, kind: 'emitter', dir: 0, color: 7 }, // White beam
            { x: 4, y: 3, kind: 'splitter', orient: 0 },
            { x: 4, y: 6, kind: 'filter', color: 1 }, // Only Red passes
            { x: 4, y: 7, kind: 'target', color: 1 },
            { x: 7, y: 3, kind: 'filter', color: 6 }, // Cyan passes (G+B)
            { x: 9, y: 3, kind: 'target', color: 6 },
        ],
    },
    {
        name: '6. Trinity Rose (Pure White)',
        items: [
            { x: 1, y: 1, kind: 'emitter', dir: 0, color: 1 },
            { x: 1, y: 4, kind: 'emitter', dir: 0, color: 2 },
            { x: 1, y: 6, kind: 'emitter', dir: 0, color: 4 },
            { x: 6, y: 1, kind: 'mirror', orient: 0 },
            { x: 6, y: 6, kind: 'mirror', orient: 1 },
            { x: 6, y: 4, kind: 'target', color: 7 },
            { x: 3, y: 2, kind: 'wall' },
            { x: 3, y: 5, kind: 'wall' },
        ],
    },
];

const canvas = document.getElementById('opticsCanvas');
const ctx = canvas.getContext('2d');

let levelIdx = 0;
let grid = null; // Map "x,y" -> item
let segments = [];
let targetHits = new Map();

function keyOf(x, y) { return `${x},${y}`; }

function loadLevel(idx) {
    levelIdx = (idx + LEVELS.length) % LEVELS.length;
    document.getElementById('levelSelect').value = String(levelIdx);
    grid = new Map();
    for (const item of LEVELS[levelIdx].items) {
        grid.set(keyOf(item.x, item.y), { ...item });
    }
    traceBeams();
    render();
}

function traceBeams() {
    segments = [];
    targetHits = new Map();
    const visited = new Set(); // "x,y,dir,color"
    const queue = [];

    for (const item of grid.values()) {
        if (item.kind === 'emitter') {
            queue.push({ x: item.x, y: item.y, dir: item.dir, color: item.color });
        }
    }

    let safety = 0;
    while (queue.length && safety++ < 600) {
        const ray = queue.shift();
        const sig = `${ray.x},${ray.y},${ray.dir},${ray.color}`;
        if (visited.has(sig)) continue;
        visited.add(sig);

        const [dx, dy] = DIRS[ray.dir];
        let cx = ray.x + dx;
        let cy = ray.y + dy;

        while (cx >= 0 && cx < COLS && cy >= 0 && cy < ROWS) {
            const item = grid.get(keyOf(cx, cy));
            if (!item) {
                cx += dx;
                cy += dy;
                continue;
            }
            segments.push({ x0: ray.x, y0: ray.y, x1: cx, y1: cy, color: ray.color });

            if (item.kind === 'wall' || item.kind === 'emitter') {
                break;
            } else if (item.kind === 'target') {
                const k = keyOf(cx, cy);
                targetHits.set(k, (targetHits.get(k) || 0) | ray.color);
                // Beams pass through stained-glass rose windows so multiple colors can converge!
                queue.push({ x: cx, y: cy, dir: ray.dir, color: ray.color });
                break;
            } else if (item.kind === 'mirror') {
                const nd = reflectDir(ray.dir, item.orient);
                queue.push({ x: cx, y: cy, dir: nd, color: ray.color });
                break;
            } else if (item.kind === 'splitter') {
                const nd = reflectDir(ray.dir, item.orient);
                queue.push({ x: cx, y: cy, dir: nd, color: ray.color });
                queue.push({ x: cx, y: cy, dir: ray.dir, color: ray.color });
                break;
            } else if (item.kind === 'filter') {
                const filtered = ray.color & item.color;
                if (filtered > 0) {
                    queue.push({ x: cx, y: cy, dir: ray.dir, color: filtered });
                }
                break;
            }
        }
        if (cx < 0 || cx >= COLS || cy < 0 || cy >= ROWS) {
            segments.push({ x0: ray.x, y0: ray.y, x1: cx - dx * 0.5, y1: cy - dy * 0.5, color: ray.color });
        }
    }
}

function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Dark cathedral floor
    ctx.fillStyle = '#0e111a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle stone grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= COLS; x++) {
        ctx.beginPath(); ctx.moveTo(x * CELL, 0); ctx.lineTo(x * CELL, ROWS * CELL); ctx.stroke();
    }
    for (let y = 0; y <= ROWS; y++) {
        ctx.beginPath(); ctx.moveTo(0, y * CELL); ctx.lineTo(COLS * CELL, y * CELL); ctx.stroke();
    }

    // Additive laser beams
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const seg of segments) {
        const x0 = seg.x0 * CELL + CELL / 2;
        const y0 = seg.y0 * CELL + CELL / 2;
        const x1 = seg.x1 * CELL + CELL / 2;
        const y1 = seg.y1 * CELL + CELL / 2;
        const col = COLOR_HEX[seg.color] || '#ffffff';

        ctx.strokeStyle = col;
        ctx.shadowColor = col;
        ctx.shadowBlur = 14;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
    }
    ctx.restore();

    // Draw optical elements
    let totalTargets = 0;
    let litTargets = 0;

    for (const item of grid.values()) {
        const cx = item.x * CELL + CELL / 2;
        const cy = item.y * CELL + CELL / 2;

        if (item.kind === 'wall') {
            ctx.fillStyle = '#2c3345';
            ctx.fillRect(item.x * CELL + 6, item.y * CELL + 6, CELL - 12, CELL - 12);
            ctx.strokeStyle = '#4e5a78';
            ctx.lineWidth = 2;
            ctx.strokeRect(item.x * CELL + 6, item.y * CELL + 6, CELL - 12, CELL - 12);
        } else if (item.kind === 'emitter') {
            const col = COLOR_HEX[item.color];
            ctx.fillStyle = '#222838';
            ctx.strokeStyle = col;
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(cx, cy, 18, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = col;
            ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2); ctx.fill();
        } else if (item.kind === 'mirror' || item.kind === 'splitter') {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(item.orient === 0 ? -Math.PI / 4 : Math.PI / 4);
            ctx.strokeStyle = item.kind === 'mirror' ? '#d8e6ff' : '#7ae7ff';
            ctx.lineWidth = item.kind === 'mirror' ? 6 : 4;
            if (item.kind === 'splitter') ctx.setLineDash([6, 4]);
            ctx.beginPath(); ctx.moveTo(-20, 0); ctx.lineTo(20, 0); ctx.stroke();
            ctx.restore();
            // Subtle click halo
            ctx.strokeStyle = 'rgba(240, 200, 105, 0.25)';
            ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.arc(cx, cy, 24, 0, Math.PI * 2); ctx.stroke();
        } else if (item.kind === 'filter') {
            const col = COLOR_HEX[item.color];
            ctx.fillStyle = col + '33';
            ctx.strokeStyle = col;
            ctx.lineWidth = 3;
            ctx.fillRect(cx - 16, cy - 16, 32, 32);
            ctx.strokeRect(cx - 16, cy - 16, 32, 32);
        } else if (item.kind === 'target') {
            totalTargets++;
            const got = targetHits.get(keyOf(item.x, item.y)) || 0;
            const exact = got === item.color;
            if (exact) litTargets++;
            const col = COLOR_HEX[item.color];

            ctx.save();
            ctx.strokeStyle = col;
            ctx.lineWidth = exact ? 4 : 2.5;
            if (exact) { ctx.shadowColor = col; ctx.shadowBlur = 18; }
            ctx.beginPath(); ctx.arc(cx, cy, 20, 0, Math.PI * 2); ctx.stroke();
            ctx.fillStyle = exact ? col : (got ? (COLOR_HEX[got] + '55') : '#151924');
            ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
        }
    }

    document.getElementById('progressBadge').textContent = `${litTargets} / ${totalTargets} Rose Windows Lit`;
    const statusEl = document.getElementById('statusText');
    if (totalTargets > 0 && litTargets === totalTargets) {
        statusEl.textContent = `SOLVED: ${LEVELS[levelIdx].name}! Click Next for the next cathedral puzzle.`;
    } else {
        statusEl.textContent = `${LEVELS[levelIdx].name} - click any mirror or splitter to rotate it.`;
    }
}

canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) * (canvas.width / rect.width)) / CELL);
    const y = Math.floor(((e.clientY - rect.top) * (canvas.height / rect.height)) / CELL);
    const item = grid.get(keyOf(x, y));
    if (item && (item.kind === 'mirror' || item.kind === 'splitter')) {
        item.orient = 1 - item.orient;
        traceBeams();
        render();
    }
});

const sel = document.getElementById('levelSelect');
LEVELS.forEach((lv, i) => {
    const opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = lv.name;
    sel.appendChild(opt);
});
sel.addEventListener('change', (e) => loadLevel(parseInt(e.target.value, 10)));
document.getElementById('prevBtn').addEventListener('click', () => loadLevel(levelIdx - 1));
document.getElementById('nextBtn').addEventListener('click', () => loadLevel(levelIdx + 1));
document.getElementById('resetBtn').addEventListener('click', () => loadLevel(levelIdx));

loadLevel(0);
