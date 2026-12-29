// Abalone - 61-cell hexagonal marble sumo with inline Sumito pushes, sidesteps, and AI

const RADIUS = 4; // axial coords |q|<=4, |r|<=4, |q+r|<=4 -> 61 cells
const CELL_R = 26;
const HEX_DIRS = [
    [1, 0], [1, -1], [0, -1],
    [-1, 0], [-1, 1], [0, 1],
];

const canvas = document.getElementById('abaloneCanvas');
const ctx = canvas.getContext('2d');

const ALL_CELLS = [];
for (let r = -RADIUS; r <= RADIUS; r++) {
    for (let q = -RADIUS; q <= RADIUS; q++) {
        if (Math.abs(q + r) <= RADIUS) {
            ALL_CELLS.push([q, r]);
        }
    }
}

function keyOf(q, r) { return `${q},${r}`; }
function inBoard(q, r) {
    return Math.abs(q) <= RADIUS && Math.abs(r) <= RADIUS && Math.abs(q + r) <= RADIUS;
}
function hexToPixel(q, r) {
    const x = canvas.width / 2 + CELL_R * (Math.sqrt(3) * q + (Math.sqrt(3) / 2) * r);
    const y = canvas.height / 2 + CELL_R * (1.5 * r);
    return [x, y];
}

let state = null;
let selected = []; // list of [q, r]
let aiBusy = false;

function createInitialState() {
    const board = new Map();
    for (const [q, r] of ALL_CELLS) {
        let piece = null;
        if (r === -4 || r === -3 || (r === -2 && q >= 0 && q <= 2)) piece = 'white';
        if (r === 4 || r === 3 || (r === 2 && q >= -2 && q <= 0)) piece = 'black';
        board.set(keyOf(q, r), piece);
    }
    return { board, score: { black: 0, white: 0 }, turn: 'black', winner: null };
}

function cloneState(s) {
    return {
        board: new Map(s.board),
        score: { ...s.score },
        turn: s.turn,
        winner: s.winner,
    };
}

function isCollinearContiguous(cells) {
    if (cells.length <= 1) return true;
    if (cells.length > 3) return false;
    // Check if there exists a hex direction along which cells form a contiguous line
    for (const [dq, dr] of HEX_DIRS.slice(0, 3)) {
        const sorted = [...cells].sort((a, b) => (a[0] * dq + a[1] * dr) - (b[0] * dq + b[1] * dr));
        let ok = true;
        for (let i = 1; i < sorted.length; i++) {
            if (sorted[i][0] - sorted[i - 1][0] !== dq || sorted[i][1] - sorted[i - 1][1] !== dr) {
                ok = false;
                break;
            }
        }
        if (ok) return true;
    }
    return false;
}

function lineAxis(cells) {
    if (cells.length < 2) return null;
    for (const [dq, dr] of HEX_DIRS.slice(0, 3)) {
        const sorted = [...cells].sort((a, b) => (a[0] * dq + a[1] * dr) - (b[0] * dq + b[1] * dr));
        if (sorted[1][0] - sorted[0][0] === dq && sorted[1][1] - sorted[0][1] === dr) {
            return [dq, dr];
        }
    }
    return null;
}

// Validate moving `cells` in direction (dq, dr)
function tryMove(s, cells, dq, dr) {
    const player = s.turn;
    const opp = player === 'black' ? 'white' : 'black';
    const axis = lineAxis(cells);
    const isInline = !axis || (axis[0] === dq && axis[1] === dr) || (axis[0] === -dq && axis[1] === -dr);

    if (!isInline) {
        // Broadside sidestep: every destination cell must be in-board and empty
        for (const [q, r] of cells) {
            const nq = q + dq, nr = r + dr;
            if (!inBoard(nq, nr) || s.board.get(keyOf(nq, nr)) !== null) return null;
        }
        const next = cloneState(s);
        for (const [q, r] of cells) next.board.set(keyOf(q, r), null);
        for (const [q, r] of cells) next.board.set(keyOf(q + dq, r + dr), player);
        next.turn = opp;
        return next;
    }

    // Inline move: find the leading marble in direction (dq, dr)
    const sorted = [...cells].sort((a, b) => (a[0] * dq + a[1] * dr) - (b[0] * dq + b[1] * dr));
    const head = sorted[sorted.length - 1];
    let cq = head[0] + dq, cr = head[1] + dr;
    if (!inBoard(cq, cr)) return null;

    const pushedOpp = [];
    while (inBoard(cq, cr)) {
        const occ = s.board.get(keyOf(cq, cr));
        if (occ === null) break;
        if (occ === player) return null; // blocked by own marble
        pushedOpp.push([cq, cr]);
        if (pushedOpp.length >= cells.length) return null; // insufficient Sumito strength
        cq += dq;
        cr += dr;
    }

    const next = cloneState(s);
    // Move pushed opponent marbles first (from furthest back)
    let pushedOff = false;
    for (let i = pushedOpp.length - 1; i >= 0; i--) {
        const [oq, or] = pushedOpp[i];
        next.board.set(keyOf(oq, or), null);
        const tq = oq + dq, tr = or + dr;
        if (inBoard(tq, tr)) {
            next.board.set(keyOf(tq, tr), opp);
        } else {
            pushedOff = true;
        }
    }
    // Move player's marbles
    for (const [q, r] of sorted) next.board.set(keyOf(q, r), null);
    for (const [q, r] of sorted) next.board.set(keyOf(q + dq, r + dr), player);

    if (pushedOff) {
        next.score[player] += 1;
        if (next.score[player] >= 6) {
            next.winner = player;
            return next;
        }
    }
    next.turn = opp;
    return next;
}

function getValidDirectionTargets(s, cells) {
    if (!cells.length) return [];
    const results = [];
    const cellSet = new Set(cells.map(([q, r]) => keyOf(q, r)));
    for (const [dq, dr] of HEX_DIRS) {
        const next = tryMove(s, cells, dq, dr);
        if (!next) continue;
        // Pick a visible anchor cell to click for this direction
        const axis = lineAxis(cells);
        const isInline = !axis || (axis[0] === dq && axis[1] === dr) || (axis[0] === -dq && axis[1] === -dr);
        let anchor = null;
        if (isInline) {
            const sorted = [...cells].sort((a, b) => (a[0] * dq + a[1] * dr) - (b[0] * dq + b[1] * dr));
            const head = sorted[sorted.length - 1];
            anchor = [head[0] + dq, head[1] + dr];
        } else {
            for (const [q, r] of cells) {
                const nq = q + dq, nr = r + dr;
                if (!cellSet.has(keyOf(nq, nr))) {
                    anchor = [nq, nr];
                    break;
                }
            }
        }
        if (anchor && inBoard(anchor[0], anchor[1])) {
            results.push({ anchor, dq, dr, next });
        }
    }
    return results;
}

function evaluateAbalone(s) {
    if (s.winner === 'white') return 10000;
    if (s.winner === 'black') return -10000;
    let score = (s.score.white - s.score.black) * 400;
    for (const [q, r] of ALL_CELLS) {
        const p = s.board.get(keyOf(q, r));
        if (!p) continue;
        const distCenter = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
        const val = (RADIUS - distCenter) * 14;
        let cohesion = 0;
        for (const [dq, dr] of HEX_DIRS) {
            if (s.board.get(keyOf(q + dq, r + dr)) === p) cohesion += 3;
        }
        score += (p === 'white' ? 1 : -1) * (val + cohesion);
    }
    return score;
}

function generateAIMoves(s) {
    const p = s.turn;
    const own = ALL_CELLS.filter(([q, r]) => s.board.get(keyOf(q, r)) === p);
    const seen = new Set();
    const groups = [];
    for (const [q, r] of own) {
        groups.push([[q, r]]);
        for (const [dq, dr] of HEX_DIRS.slice(0, 3)) {
            const q2 = q + dq, r2 = r + dr;
            if (s.board.get(keyOf(q2, r2)) === p) {
                groups.push([[q, r], [q2, r2]]);
                const q3 = q2 + dq, r3 = r2 + dr;
                if (s.board.get(keyOf(q3, r3)) === p) {
                    groups.push([[q, r], [q2, r2], [q3, r3]]);
                }
            }
        }
    }
    const moves = [];
    for (const g of groups) {
        for (const [dq, dr] of HEX_DIRS) {
            const next = tryMove(s, g, dq, dr);
            if (!next) continue;
            const sig = `${g[0][0]},${g[0][1]}:${g.length}:${dq},${dr}`;
            if (!seen.has(sig)) {
                seen.add(sig);
                moves.push(next);
            }
        }
    }
    return moves;
}

function chooseAbaloneAI(s) {
    const moves = generateAIMoves(s);
    if (!moves.length) return null;
    let bestScore = -Infinity;
    let best = moves[0];
    for (const next of moves) {
        const sc = evaluateAbalone(next) + Math.random() * 5;
        if (sc > bestScore) {
            bestScore = sc;
            best = next;
        }
    }
    return best;
}

function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Hexagonal mahogany dish background
    ctx.save();
    ctx.fillStyle = '#2c221b';
    ctx.strokeStyle = '#5e4431';
    ctx.lineWidth = 8;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
        const ang = (Math.PI / 180) * (60 * i);
        const x = canvas.width / 2 + 252 * Math.cos(ang);
        const y = canvas.height / 2 + 252 * Math.sin(ang);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    const selSet = new Set(selected.map(([q, r]) => keyOf(q, r)));
    const targets = getValidDirectionTargets(state, selected);
    const targetMap = new Map(targets.map(t => [keyOf(t.anchor[0], t.anchor[1]), t]));

    for (const [q, r] of ALL_CELLS) {
        const [cx, cy] = hexToPixel(q, r);
        const k = keyOf(q, r);
        const piece = state.board.get(k);

        // Cell dimple
        ctx.fillStyle = '#1b1511';
        ctx.beginPath();
        ctx.arc(cx, cy, 19, 0, Math.PI * 2);
        ctx.fill();

        if (piece) {
            const grad = ctx.createRadialGradient(cx - 6, cy - 6, 3, cx, cy, 18);
            if (piece === 'white') {
                grad.addColorStop(0, '#ffffff');
                grad.addColorStop(0.65, '#dcd6ca');
                grad.addColorStop(1, '#9d9588');
            } else {
                grad.addColorStop(0, '#6a707c');
                grad.addColorStop(0.55, '#242830');
                grad.addColorStop(1, '#0b0d10');
            }
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(cx, cy, 18, 0, Math.PI * 2);
            ctx.fill();
        }

        if (selSet.has(k)) {
            ctx.strokeStyle = '#e9bc5f';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.arc(cx, cy, 20, 0, Math.PI * 2);
            ctx.stroke();
        }

        if (targetMap.has(k)) {
            ctx.strokeStyle = '#4ee08a';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.arc(cx, cy, 20, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = 'rgba(78, 224, 138, 0.28)';
            ctx.fill();
        }
    }

    document.getElementById('blackScore').textContent = `${state.score.black} / 6`;
    document.getElementById('whiteScore').textContent = `${state.score.white} / 6`;

    const statusEl = document.getElementById('statusText');
    if (state.winner) {
        statusEl.textContent = `${state.winner === 'black' ? 'Black' : 'White'} wins - pushed 6 enemy marbles off!`;
    } else if (aiBusy) {
        statusEl.textContent = 'White AI is calculating a Sumito shove...';
    } else {
        statusEl.textContent = `${state.turn === 'black' ? 'Black' : 'White'} to move (${selected.length}/3 selected). Click a green target to move.`;
    }
}

canvas.addEventListener('click', (e) => {
    if (state.winner || aiBusy) return;
    if (document.getElementById('modeSelect').value === 'ai' && state.turn === 'white') return;

    const rect = canvas.getBoundingClientRect();
    const mx = (e.clientX - rect.left) * (canvas.width / rect.width);
    const my = (e.clientY - rect.top) * (canvas.height / rect.height);

    let hit = null;
    let bestD = 22;
    for (const [q, r] of ALL_CELLS) {
        const [cx, cy] = hexToPixel(q, r);
        const d = Math.hypot(mx - cx, my - cy);
        if (d < bestD) { bestD = d; hit = [q, r]; }
    }
    if (!hit) return;

    const k = keyOf(hit[0], hit[1]);
    const targets = getValidDirectionTargets(state, selected);
    const moveHit = targets.find(t => keyOf(t.anchor[0], t.anchor[1]) === k);
    if (moveHit) {
        state = moveHit.next;
        selected = [];
        render();
        maybeRunAI();
        return;
    }

    if (state.board.get(k) === state.turn) {
        const idx = selected.findIndex(([q, r]) => q === hit[0] && r === hit[1]);
        if (idx >= 0) {
            selected.splice(idx, 1);
            if (!isCollinearContiguous(selected)) selected = [];
        } else {
            const candidate = [...selected, hit];
            if (isCollinearContiguous(candidate)) {
                selected = candidate;
            } else {
                selected = [hit];
            }
        }
        render();
    }
});

function maybeRunAI() {
    if (state.winner || document.getElementById('modeSelect').value !== 'ai' || state.turn !== 'white') return;
    aiBusy = true;
    render();
    setTimeout(() => {
        const next = chooseAbaloneAI(state);
        if (next) state = next;
        aiBusy = false;
        render();
    }, 180);
}

document.getElementById('clearSelBtn').addEventListener('click', () => {
    selected = [];
    render();
});

document.getElementById('newGameBtn').addEventListener('click', () => {
    selected = [];
    aiBusy = false;
    state = createInitialState();
    render();
});

state = createInitialState();
render();
