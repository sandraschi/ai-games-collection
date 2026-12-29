// Marble Logic Computer - Turing Tumble-inspired mechanical binary pegboard simulator

const COLS = 9;
const ROWS = 9;
const CELL = 60;

const CHALLENGES = [
    {
        name: '1. Gravity Conduit (All Blue)',
        desc: 'Route 6 Blue marbles straight to the Left trigger so all 6 Blue marbles drop.',
        start: 'B',
        supply: { B: 6, R: 0 },
        goal: 'BBBBBB',
    },
    {
        name: '2. Alternator (BRBRBR)',
        desc: 'Alternate Blue and Red marbles: route Blue to Right trigger (releases Red) and Red to Left trigger (releases Blue).',
        start: 'B',
        supply: { B: 4, R: 4 },
        goal: 'BRBRBR',
    },
    {
        name: '3. Flip-Flop Divider (BBRBBR)',
        desc: 'Use a Flip-Flop Bit under Blue so every 2nd Blue marble crosses to the Right trigger!',
        start: 'B',
        supply: { B: 6, R: 3 },
        goal: 'BBRBBR',
    },
    {
        name: '4. Free Sandbox (8 Blue + 8 Red)',
        desc: 'Build a binary counter with stacked Flip-Flop Bits and watch the bits count in binary!',
        start: 'B',
        supply: { B: 8, R: 8 },
        goal: '',
    },
];

const canvas = document.getElementById('pegCanvas');
const ctx = canvas.getContext('2d');

let challengeIdx = 0;
let selectedTool = 'R'; // 'R' (\), 'L' (/), 'BIT', 'X', 'ERASE'
let pegs = new Map(); // "c,r" -> { kind: 'R'|'L'|'BIT'|'X', state: 0|1 }
let simRunning = false;
let activeMarble = null; // { color, c, r, dirFrom }
let supply = { B: 0, R: 0 };
let outputSeq = '';
let simTimer = null;

function keyOf(c, r) { return `${c},${r}`; }

function loadChallenge(idx) {
    stopSim();
    challengeIdx = idx;
    pegs = new Map();
    outputSeq = '';
    const ch = CHALLENGES[idx];
    document.getElementById('goalSeq').textContent = ch.goal || '(Sandbox - any sequence)';
    document.getElementById('gotSeq').textContent = '(waiting)';
    document.getElementById('goalBadge').textContent = ch.goal ? `Goal: ${ch.goal}` : 'Sandbox Mode';
    document.getElementById('statusText').textContent = ch.desc;
    render();
}

function stopSim() {
    simRunning = false;
    activeMarble = null;
    if (simTimer) { clearInterval(simTimer); simTimer = null; }
}

function releaseNext(color) {
    if (supply[color] <= 0) {
        stopSim();
        const ch = CHALLENGES[challengeIdx];
        if (ch.goal && outputSeq.startsWith(ch.goal)) {
            document.getElementById('statusText').textContent = `SOLVED! Mechanical computer produced ${outputSeq}!`;
        } else if (ch.goal) {
            document.getElementById('statusText').textContent = `Stopped with "${outputSeq}" (wanted "${ch.goal}"). Adjust pegs and retry!`;
        } else {
            document.getElementById('statusText').textContent = `Sandbox complete: ${outputSeq}`;
        }
        render();
        return;
    }
    supply[color] -= 1;
    const startCol = color === 'B' ? 2 : 6;
    activeMarble = { color, c: startCol, r: 0, prevDir: 0 };
}

function stepSim() {
    if (!activeMarble) return;
    const m = activeMarble;
    const peg = pegs.get(keyOf(m.c, m.r));
    let dc = 0;

    if (peg) {
        if (peg.kind === 'R') {
            dc = 1;
        } else if (peg.kind === 'L') {
            dc = -1;
        } else if (peg.kind === 'BIT') {
            dc = peg.state === 0 ? 1 : -1;
            peg.state = 1 - peg.state; // Flip the mechanical bit!
        } else if (peg.kind === 'X') {
            dc = m.prevDir !== 0 ? m.prevDir : 1;
        }
    }

    const nc = Math.max(0, Math.min(COLS - 1, m.c + dc));
    const nr = m.r + 1;
    m.prevDir = dc;
    m.c = nc;
    m.r = nr;

    if (m.r >= ROWS) {
        outputSeq += m.color;
        document.getElementById('gotSeq').textContent = outputSeq;
        const ch = CHALLENGES[challengeIdx];
        if (ch.goal && outputSeq === ch.goal) {
            stopSim();
            document.getElementById('statusText').textContent = `SOLVED! Mechanical computer produced ${outputSeq}!`;
            render();
            return;
        }
        const nextTrigger = m.c < Math.floor(COLS / 2) ? 'B' : 'R';
        releaseNext(nextTrigger);
    }
    render();
}

function startSim() {
    stopSim();
    const ch = CHALLENGES[challengeIdx];
    supply = { ...ch.supply };
    outputSeq = '';
    document.getElementById('gotSeq').textContent = '...';
    simRunning = true;
    releaseNext(ch.start);
    render();
    simTimer = setInterval(stepSim, 180);
}

function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Warm wood pegboard background
    ctx.fillStyle = '#241d17';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Top hopper markers
    ctx.fillStyle = 'rgba(56, 146, 232, 0.25)';
    ctx.fillRect(2 * CELL, 0, CELL, 14);
    ctx.fillStyle = 'rgba(224, 76, 68, 0.25)';
    ctx.fillRect(6 * CELL, 0, CELL, 14);
    ctx.fillStyle = '#7fc0ff';
    ctx.font = 'bold 11px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BLUE IN', 2 * CELL + CELL / 2, 11);
    ctx.fillStyle = '#ff8a80';
    ctx.fillText('RED IN', 6 * CELL + CELL / 2, 11);

    // Bottom trigger chutes
    const midX = Math.floor(COLS / 2) * CELL;
    ctx.fillStyle = 'rgba(56, 146, 232, 0.2)';
    ctx.fillRect(0, canvas.height - 16, midX, 16);
    ctx.fillStyle = 'rgba(224, 76, 68, 0.2)';
    ctx.fillRect(midX, canvas.height - 16, canvas.width - midX, 16);
    ctx.fillStyle = '#7fc0ff';
    ctx.fillText('LEFT CHUTE -> NEXT BLUE', midX / 2, canvas.height - 4);
    ctx.fillStyle = '#ff8a80';
    ctx.fillText('RIGHT CHUTE -> NEXT RED', midX + (canvas.width - midX) / 2, canvas.height - 4);

    // Draw peg holes and installed parts
    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            const cx = c * CELL + CELL / 2;
            const cy = r * CELL + CELL / 2;
            ctx.fillStyle = '#3a2f24';
            ctx.beginPath();
            ctx.arc(cx, cy, 4, 0, Math.PI * 2);
            ctx.fill();

            const peg = pegs.get(keyOf(c, r));
            if (!peg) continue;

            if (peg.kind === 'R' || peg.kind === 'L') {
                ctx.strokeStyle = '#37b874';
                ctx.lineWidth = 7;
                ctx.lineCap = 'round';
                ctx.beginPath();
                if (peg.kind === 'R') {
                    ctx.moveTo(cx - 18, cy - 14);
                    ctx.lineTo(cx + 18, cy + 14);
                } else {
                    ctx.moveTo(cx + 18, cy - 14);
                    ctx.lineTo(cx - 18, cy + 14);
                }
                ctx.stroke();
            } else if (peg.kind === 'BIT') {
                ctx.fillStyle = peg.state === 0 ? '#3a7cd6' : '#d65c3a';
                ctx.strokeStyle = '#efb952';
                ctx.lineWidth = 2.5;
                ctx.beginPath();
                ctx.arc(cx, cy, 18, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.fillStyle = '#fff';
                ctx.font = 'bold 14px Consolas, monospace';
                ctx.textBaseline = 'middle';
                ctx.fillText(peg.state === 0 ? '0>' : '<1', cx, cy + 1);
            } else if (peg.kind === 'X') {
                ctx.strokeStyle = '#e09a3c';
                ctx.lineWidth = 5;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(cx - 15, cy - 15); ctx.lineTo(cx + 15, cy + 15);
                ctx.moveTo(cx + 15, cy - 15); ctx.lineTo(cx - 15, cy + 15);
                ctx.stroke();
            }
        }
    }

    // Active falling marble
    if (activeMarble) {
        const mx = activeMarble.c * CELL + CELL / 2;
        const my = activeMarble.r * CELL + CELL / 2;
        const grad = ctx.createRadialGradient(mx - 4, my - 4, 2, mx, my, 12);
        if (activeMarble.color === 'B') {
            grad.addColorStop(0, '#c6e6ff');
            grad.addColorStop(0.6, '#2b82e0');
            grad.addColorStop(1, '#103b70');
        } else {
            grad.addColorStop(0, '#ffd0cc');
            grad.addColorStop(0.6, '#e04238');
            grad.addColorStop(1, '#7a1914');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(mx, my, 12, 0, Math.PI * 2);
        ctx.fill();
    }
}

canvas.addEventListener('click', (e) => {
    if (simRunning) return;
    const rect = canvas.getBoundingClientRect();
    const c = Math.floor(((e.clientX - rect.left) * (canvas.width / rect.width)) / CELL);
    const r = Math.floor(((e.clientY - rect.top) * (canvas.height / rect.height)) / CELL);
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return;
    const k = keyOf(c, r);

    if (selectedTool === 'ERASE') {
        pegs.delete(k);
    } else if (selectedTool === 'BIT') {
        const cur = pegs.get(k);
        if (cur && cur.kind === 'BIT') {
            cur.state = 1 - cur.state;
        } else {
            pegs.set(k, { kind: 'BIT', state: 0 });
        }
    } else {
        pegs.set(k, { kind: selectedTool, state: 0 });
    }
    render();
});

const toolMap = { toolR: 'R', toolL: 'L', toolBit: 'BIT', toolCross: 'X', toolErase: 'ERASE' };
for (const [id, tool] of Object.entries(toolMap)) {
    document.getElementById(id).addEventListener('click', () => {
        selectedTool = tool;
        Object.keys(toolMap).forEach(k => document.getElementById(k).classList.toggle('active', k === id));
    });
}

const sel = document.getElementById('challengeSelect');
CHALLENGES.forEach((ch, i) => {
    const opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = ch.name;
    sel.appendChild(opt);
});
sel.addEventListener('change', (e) => loadChallenge(parseInt(e.target.value, 10)));
document.getElementById('runBtn').addEventListener('click', startSim);
document.getElementById('clearBtn').addEventListener('click', () => { stopSim(); pegs.clear(); render(); });

loadChallenge(0);
