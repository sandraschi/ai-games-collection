// Hive - Boardless hex insect strategy with One-Hive articulation check, Beetle stacking, and AI

const HEX_R = 32;
const HEX_DIRS = [
    [1, 0], [1, -1], [0, -1],
    [-1, 0], [-1, 1], [0, 1],
];

const BUG_INFO = {
    Q: { name: 'Queen Bee',   color: '#e5a928', count: 1 },
    A: { name: 'Soldier Ant', color: '#3b82d6', count: 3 },
    G: { name: 'Grasshopper', color: '#3da65a', count: 3 },
    B: { name: 'Beetle',      color: '#9b59b6', count: 2 },
    S: { name: 'Spider',      color: '#b86b35', count: 2 },
};

const canvas = document.getElementById('hiveCanvas');
const ctx = canvas.getContext('2d');

let state = null;
let selectedReserveType = null;
let selectedHex = null; // "q,r"
let viewOffset = { x: 380, y: 280 };
let aiBusy = false;

function keyOf(q, r) { return `${q},${r}`; }
function parseKey(k) { const [q, r] = k.split(',').map(Number); return [q, r]; }

function hexToPixel(q, r) {
    const x = HEX_R * (Math.sqrt(3) * q + (Math.sqrt(3) / 2) * r) + viewOffset.x;
    const y = HEX_R * (1.5 * r) + viewOffset.y;
    return [x, y];
}

function createInitialState() {
    const makeRes = () => ({ Q: 1, A: 3, G: 3, B: 2, S: 2 });
    return {
        stacks: new Map(), // key "q,r" -> [{ player, type }, ...]
        reserves: { white: makeRes(), black: makeRes() },
        turnsTaken: { white: 0, black: 0 },
        turn: 'white',
        winner: null,
    };
}

function cloneState(s) {
    const stacks = new Map();
    for (const [k, v] of s.stacks.entries()) {
        stacks.set(k, v.map(p => ({ ...p })));
    }
    return {
        stacks,
        reserves: { white: { ...s.reserves.white }, black: { ...s.reserves.black } },
        turnsTaken: { ...s.turnsTaken },
        turn: s.turn,
        winner: s.winner,
    };
}

function topAt(s, k) {
    const st = s.stacks.get(k);
    return st && st.length ? st[st.length - 1] : null;
}

function neighbors(q, r) {
    return HEX_DIRS.map(([dq, dr]) => [q + dq, r + dr]);
}

function isHiveConnected(stacks, ignoreKey = null) {
    const keys = [];
    for (const [k, st] of stacks.entries()) {
        if (st.length === 0) continue;
        if (k === ignoreKey && st.length === 1) continue;
        keys.push(k);
    }
    if (keys.length <= 1) return true;
    const set = new Set(keys);
    const seen = new Set([keys[0]]);
    const queue = [keys[0]];
    while (queue.length) {
        const [q, r] = parseKey(queue.shift());
        for (const [nq, nr] of neighbors(q, r)) {
            const nk = keyOf(nq, nr);
            if (set.has(nk) && !seen.has(nk)) {
                seen.add(nk);
                queue.push(nk);
            }
        }
    }
    return seen.size === keys.length;
}

function canSlideStep(stacks, q, r, dirIdx, ignoreKey) {
    const [dq, dr] = HEX_DIRS[dirIdx];
    const nq = q + dq, nr = r + dr;
    const nk = keyOf(nq, nr);
    if (stacks.has(nk) && stacks.get(nk).length > 0 && nk !== ignoreKey) return false;
    const leftDir = HEX_DIRS[(dirIdx + 5) % 6];
    const rightDir = HEX_DIRS[(dirIdx + 1) % 6];
    const lk = keyOf(q + leftDir[0], r + leftDir[1]);
    const rk = keyOf(q + rightDir[0], r + rightDir[1]);
    const occ = (k) => k !== ignoreKey && stacks.has(k) && stacks.get(k).length > 0;
    const leftOcc = occ(lk);
    const rightOcc = occ(rk);
    // Must not squeeze through two occupied flanks, and must touch at least one tile
    if (leftOcc && rightOcc) return false;
    if (!leftOcc && !rightOcc) return false;
    return true;
}

function getPlacementHexes(s, player) {
    if (s.stacks.size === 0) return [keyOf(0, 0)];
    if (s.stacks.size === 1) {
        const [q0, r0] = parseKey([...s.stacks.keys()][0]);
        return neighbors(q0, r0).map(([q, r]) => keyOf(q, r));
    }
    const candidates = new Set();
    for (const [k, st] of s.stacks.entries()) {
        if (!st.length) continue;
        const [q, r] = parseKey(k);
        for (const [nq, nr] of neighbors(q, r)) {
            const nk = keyOf(nq, nr);
            if (!s.stacks.has(nk)) candidates.add(nk);
        }
    }
    const valid = [];
    for (const ck of candidates) {
        const [q, r] = parseKey(ck);
        let touchesOwn = false;
        let touchesEnemy = false;
        for (const [nq, nr] of neighbors(q, r)) {
            const top = topAt(s, keyOf(nq, nr));
            if (top) {
                if (top.player === player) touchesOwn = true;
                else touchesEnemy = true;
            }
        }
        if (touchesOwn && !touchesEnemy) valid.push(ck);
    }
    return valid;
}

function getPieceMoves(s, fromKey) {
    const st = s.stacks.get(fromKey);
    if (!st || !st.length) return [];
    const piece = st[st.length - 1];
    // Cannot move until own Queen is placed
    if (s.reserves[piece.player].Q > 0) return [];
    // One-hive check if lifting this piece
    if (st.length === 1 && !isHiveConnected(s.stacks, fromKey)) return [];

    const [q, r] = parseKey(fromKey);
    const ignoreKey = st.length === 1 ? fromKey : null;
    const moves = new Set();

    if (piece.type === 'Q') {
        for (let d = 0; d < 6; d++) {
            if (canSlideStep(s.stacks, q, r, d, ignoreKey)) {
                moves.add(keyOf(q + HEX_DIRS[d][0], r + HEX_DIRS[d][1]));
            }
        }
    } else if (piece.type === 'B') {
        for (let d = 0; d < 6; d++) {
            const nq = q + HEX_DIRS[d][0], nr = r + HEX_DIRS[d][1];
            const nk = keyOf(nq, nr);
            const targetOcc = s.stacks.has(nk) && s.stacks.get(nk).length > 0;
            if (targetOcc || st.length > 1) {
                // Climbing onto or down from hive
                moves.add(nk);
            } else if (canSlideStep(s.stacks, q, r, d, ignoreKey)) {
                moves.add(nk);
            }
        }
    } else if (piece.type === 'G') {
        for (const [dq, dr] of HEX_DIRS) {
            let cq = q + dq, cr = r + dr;
            let jumped = false;
            while (s.stacks.has(keyOf(cq, cr)) && s.stacks.get(keyOf(cq, cr)).length > 0) {
                jumped = true;
                cq += dq;
                cr += dr;
            }
            if (jumped) moves.add(keyOf(cq, cr));
        }
    } else if (piece.type === 'A') {
        const visited = new Set([fromKey]);
        const queue = [[q, r]];
        while (queue.length) {
            const [cq, cr] = queue.shift();
            for (let d = 0; d < 6; d++) {
                if (!canSlideStep(s.stacks, cq, cr, d, ignoreKey)) continue;
                const nq = cq + HEX_DIRS[d][0], nr = cr + HEX_DIRS[d][1];
                const nk = keyOf(nq, nr);
                if (!visited.has(nk)) {
                    visited.add(nk);
                    moves.add(nk);
                    queue.push([nq, nr]);
                }
            }
        }
    } else if (piece.type === 'S') {
        const dfs = (cq, cr, depth, path) => {
            if (depth === 3) {
                moves.add(keyOf(cq, cr));
                return;
            }
            for (let d = 0; d < 6; d++) {
                if (!canSlideStep(s.stacks, cq, cr, d, ignoreKey)) continue;
                const nq = cq + HEX_DIRS[d][0], nr = cr + HEX_DIRS[d][1];
                const nk = keyOf(nq, nr);
                if (!path.has(nk)) {
                    path.add(nk);
                    dfs(nq, nr, depth + 1, path);
                    path.delete(nk);
                }
            }
        };
        dfs(q, r, 0, new Set([fromKey]));
    }
    moves.delete(fromKey);
    return [...moves];
}

function queenSurroundCount(s, player) {
    for (const [k, st] of s.stacks.entries()) {
        if (st.some(p => p.player === player && p.type === 'Q')) {
            const [q, r] = parseKey(k);
            let cnt = 0;
            for (const [nq, nr] of neighbors(q, r)) {
                if (s.stacks.has(keyOf(nq, nr))) cnt++;
            }
            return cnt;
        }
    }
    return 0;
}

function checkWinner(s) {
    const wSur = queenSurroundCount(s, 'white');
    const bSur = queenSurroundCount(s, 'black');
    if (wSur === 6 && bSur === 6) return 'draw';
    if (wSur === 6) return 'black';
    if (bSur === 6) return 'white';
    return null;
}

function mustPlaceQueen(s, player) {
    return s.turnsTaken[player] === 3 && s.reserves[player].Q > 0;
}

function applyAction(s, action) {
    const next = cloneState(s);
    const p = next.turn;
    if (action.kind === 'place') {
        next.reserves[p][action.type] -= 1;
        if (!next.stacks.has(action.to)) next.stacks.set(action.to, []);
        next.stacks.get(action.to).push({ player: p, type: action.type });
    } else if (action.kind === 'move') {
        const fromSt = next.stacks.get(action.from);
        const piece = fromSt.pop();
        if (fromSt.length === 0) next.stacks.delete(action.from);
        if (!next.stacks.has(action.to)) next.stacks.set(action.to, []);
        next.stacks.get(action.to).push(piece);
    }
    next.turnsTaken[p] += 1;
    next.winner = checkWinner(next);
    if (!next.winner) {
        next.turn = p === 'white' ? 'black' : 'white';
    }
    return next;
}

function generateAllActions(s, player) {
    const actions = [];
    const forceQ = mustPlaceQueen(s, player);
    const placeHexes = getPlacementHexes(s, player);
    for (const type of Object.keys(BUG_INFO)) {
        if (forceQ && type !== 'Q') continue;
        if (s.reserves[player][type] > 0) {
            for (const hk of placeHexes) {
                actions.push({ kind: 'place', type, to: hk });
            }
        }
    }
    if (!forceQ && s.reserves[player].Q === 0) {
        for (const [k, st] of s.stacks.entries()) {
            if (st.length && st[st.length - 1].player === player) {
                for (const dest of getPieceMoves(s, k)) {
                    actions.push({ kind: 'move', from: k, to: dest });
                }
            }
        }
    }
    return actions;
}

function evaluateHive(s) {
    if (s.winner === 'black') return 10000;
    if (s.winner === 'white') return -10000;
    const wSur = queenSurroundCount(s, 'white');
    const bSur = queenSurroundCount(s, 'black');
    let score = wSur * 120 - bSur * 120;
    for (const [k, st] of s.stacks.entries()) {
        const top = st[st.length - 1];
        const sign = top.player === 'black' ? 1 : -1;
        const mob = getPieceMoves(s, k).length;
        score += sign * (mob * 4 + (st.length > 1 ? 18 : 0));
    }
    return score;
}

function chooseHiveAIMove(s) {
    const actions = generateAllActions(s, 'black');
    if (!actions.length) return null;
    let bestScore = -Infinity;
    let best = actions[0];
    for (const a of actions) {
        const next = applyAction(s, a);
        const sc = evaluateHive(next) + Math.random() * 4;
        if (sc > bestScore) {
            bestScore = sc;
            best = a;
        }
    }
    return best;
}

function drawHex(cx, cy, radius, fill, stroke, lineWidth = 2) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
        const ang = (Math.PI / 180) * (60 * i - 30);
        const x = cx + radius * Math.cos(ang);
        const y = cy + radius * Math.sin(ang);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}

function getActiveTargets() {
    if (state.winner || aiBusy) return [];
    if (selectedReserveType) return getPlacementHexes(state, state.turn);
    if (selectedHex) return getPieceMoves(state, selectedHex);
    return [];
}

function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Subtle background hex dots
    const targets = new Set(getActiveTargets());

    // Draw legal target ghosts first
    for (const tk of targets) {
        if (state.stacks.has(tk)) continue;
        const [q, r] = parseKey(tk);
        const [cx, cy] = hexToPixel(q, r);
        drawHex(cx, cy, HEX_R - 2, 'rgba(239, 185, 75, 0.18)', '#efb94b', 2);
    }

    // Draw occupied hexes
    for (const [k, st] of state.stacks.entries()) {
        if (!st.length) continue;
        const [q, r] = parseKey(k);
        const [cx, cy] = hexToPixel(q, r);
        const top = st[st.length - 1];
        const fill = top.player === 'white' ? '#f5efe2' : '#262422';
        const stroke = k === selectedHex ? '#efb94b' : targets.has(k) ? '#55e08a' : (top.player === 'white' ? '#bfb39e' : '#55504a');
        drawHex(cx, cy, HEX_R - 1, fill, stroke, k === selectedHex || targets.has(k) ? 3.5 : 2);

        // Insect badge
        ctx.fillStyle = BUG_INFO[top.type].color;
        ctx.beginPath();
        ctx.arc(cx, cy, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 14px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(top.type, cx, cy + 1);

        if (st.length > 1) {
            ctx.fillStyle = '#efb94b';
            ctx.font = 'bold 11px Segoe UI, sans-serif';
            ctx.fillText(`x${st.length}`, cx, cy + 20);
        }
    }

    // Update reserve rack
    const rackEl = document.getElementById('rack');
    rackEl.innerHTML = '';
    const p = state.turn;
    document.getElementById('rackTitle').textContent = `${p === 'white' ? 'White' : 'Black'} Reserve`;
    const forceQ = mustPlaceQueen(state, p);

    for (const [type, info] of Object.entries(BUG_INFO)) {
        const count = state.reserves[p][type];
        const btn = document.createElement('button');
        btn.className = 'rack-btn';
        if (selectedReserveType === type) btn.classList.add('active');
        btn.disabled = count === 0 || (forceQ && type !== 'Q') || state.winner !== null || aiBusy;
        btn.innerHTML = `<span><strong style="color:${info.color}">${type}</strong> ${info.name}</span><span>x${count}</span>`;
        btn.addEventListener('click', () => {
            selectedHex = null;
            selectedReserveType = selectedReserveType === type ? null : type;
            render();
        });
        rackEl.appendChild(btn);
    }

    const statusEl = document.getElementById('statusText');
    document.getElementById('turnBadge').textContent = `Turn ${state.turnsTaken.white + state.turnsTaken.black + 1}`;
    if (state.winner) {
        statusEl.textContent = state.winner === 'draw'
            ? 'Draw - both Queens surrounded simultaneously!'
            : `${state.winner === 'white' ? 'White' : 'Black'} wins - enemy Queen Bee surrounded!`;
    } else if (aiBusy) {
        statusEl.textContent = 'Black AI is moving in the hive...';
    } else if (forceQ) {
        statusEl.textContent = `${p === 'white' ? 'White' : 'Black'} MUST place the Queen Bee (Q) this turn!`;
    } else {
        statusEl.textContent = `${p === 'white' ? 'White' : 'Black'} to move: pick a reserve bug to place, or click one of your tiles to move.`;
    }
}

function findHexAtPixel(mx, my) {
    const candidates = new Set([...state.stacks.keys(), ...getActiveTargets()]);
    let best = null;
    let bestD = HEX_R * 0.95;
    for (const k of candidates) {
        const [q, r] = parseKey(k);
        const [cx, cy] = hexToPixel(q, r);
        const d = Math.hypot(mx - cx, my - cy);
        if (d < bestD) {
            bestD = d;
            best = k;
        }
    }
    return best;
}

canvas.addEventListener('click', (e) => {
    if (state.winner || aiBusy) return;
    if (document.getElementById('modeSelect').value === 'ai' && state.turn === 'black') return;

    const rect = canvas.getBoundingClientRect();
    const mx = (e.clientX - rect.left) * (canvas.width / rect.width);
    const my = (e.clientY - rect.top) * (canvas.height / rect.height);
    const hit = findHexAtPixel(mx, my);
    if (!hit) return;

    const targets = new Set(getActiveTargets());
    if (selectedReserveType && targets.has(hit)) {
        state = applyAction(state, { kind: 'place', type: selectedReserveType, to: hit });
        selectedReserveType = null;
        selectedHex = null;
        render();
        maybeRunAI();
        return;
    }

    if (selectedHex && targets.has(hit)) {
        state = applyAction(state, { kind: 'move', from: selectedHex, to: hit });
        selectedHex = null;
        selectedReserveType = null;
        render();
        maybeRunAI();
        return;
    }

    const top = topAt(state, hit);
    if (top && top.player === state.turn && !mustPlaceQueen(state, state.turn) && state.reserves[state.turn].Q === 0) {
        selectedReserveType = null;
        selectedHex = selectedHex === hit ? null : hit;
        render();
    }
});

function maybeRunAI() {
    if (state.winner || document.getElementById('modeSelect').value !== 'ai' || state.turn !== 'black') return;
    aiBusy = true;
    render();
    setTimeout(() => {
        const act = chooseHiveAIMove(state);
        if (act) {
            state = applyAction(state, act);
        } else {
            state.turn = 'white'; // pass if blocked
        }
        aiBusy = false;
        render();
    }, 200);
}

document.getElementById('centerBtn').addEventListener('click', () => {
    viewOffset = { x: canvas.width / 2, y: canvas.height / 2 };
    render();
});

document.getElementById('newGameBtn').addEventListener('click', () => {
    selectedReserveType = null;
    selectedHex = null;
    aiBusy = false;
    state = createInitialState();
    render();
});

state = createInitialState();
render();
