// Santorini - 5x5 tower building strategy with Greek God powers and minimax AI

const SIZE = 5;
const DIRS = [
    [-1, -1], [-1, 0], [-1, 1],
    [0, -1],           [0, 1],
    [1, -1],  [1, 0],  [1, 1],
];

let state = null;
let selectedWorker = null; // worker index in state.workers[turn]
let atlasDomeMode = false;
let aiBusy = false;

function createInitialState() {
    return {
        levels: Array.from({ length: SIZE }, () => Array(SIZE).fill(0)), // 0..3, 4 = dome
        workers: { p1: [], p2: [] }, // each: { r, c }
        gods: {
            p1: document.getElementById('p1God').value,
            p2: document.getElementById('p2God').value,
        },
        turn: 'p1',
        phase: 'setup', // 'setup' | 'move' | 'move2' | 'build' | 'build2' | 'over'
        activeIdx: -1,
        movedFrom: null,
        firstBuild: null,
        winner: null,
        winReason: '',
    };
}

function cloneState(s) {
    return {
        levels: s.levels.map(r => [...r]),
        workers: {
            p1: s.workers.p1.map(w => ({ ...w })),
            p2: s.workers.p2.map(w => ({ ...w })),
        },
        gods: { ...s.gods },
        turn: s.turn,
        phase: s.phase,
        activeIdx: s.activeIdx,
        movedFrom: s.movedFrom ? { ...s.movedFrom } : null,
        firstBuild: s.firstBuild ? { ...s.firstBuild } : null,
        winner: s.winner,
        winReason: s.winReason,
    };
}

function workerAt(s, r, c) {
    for (const p of ['p1', 'p2']) {
        for (let i = 0; i < s.workers[p].length; i++) {
            const w = s.workers[p][i];
            if (w.r === r && w.c === c) return { player: p, idx: i };
        }
    }
    return null;
}

function getMoveTargets(s, player, idx, forbidCell = null) {
    const w = s.workers[player][idx];
    const curLvl = s.levels[w.r][w.c];
    const god = s.gods[player];
    const targets = [];
    for (const [dr, dc] of DIRS) {
        const nr = w.r + dr, nc = w.c + dc;
        if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) continue;
        if (forbidCell && forbidCell.r === nr && forbidCell.c === nc) continue;
        const lvl = s.levels[nr][nc];
        if (lvl >= 4 || lvl > curLvl + 1) continue;
        const occ = workerAt(s, nr, nc);
        if (!occ) {
            targets.push({ r: nr, c: nc, swap: false });
        } else if (god === 'apollo' && occ.player !== player) {
            targets.push({ r: nr, c: nc, swap: true });
        }
    }
    return targets;
}

function getBuildTargets(s, player, idx, forbidCell = null) {
    const w = s.workers[player][idx];
    const targets = [];
    for (const [dr, dc] of DIRS) {
        const nr = w.r + dr, nc = w.c + dc;
        if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) continue;
        if (forbidCell && forbidCell.r === nr && forbidCell.c === nc) continue;
        if (s.levels[nr][nc] >= 4) continue;
        if (workerAt(s, nr, nc)) continue;
        targets.push({ r: nr, c: nc });
    }
    return targets;
}

function hasAnyLegalMove(s, player) {
    for (let i = 0; i < s.workers[player].length; i++) {
        if (getMoveTargets(s, player, i).length > 0) return true;
    }
    return false;
}

function endTurn(s) {
    const opp = s.turn === 'p1' ? 'p2' : 'p1';
    s.turn = opp;
    s.phase = 'move';
    s.activeIdx = -1;
    s.movedFrom = null;
    s.firstBuild = null;
    atlasDomeMode = false;
    if (!hasAnyLegalMove(s, opp)) {
        s.winner = opp === 'p1' ? 'p2' : 'p1';
        s.phase = 'over';
        s.winReason = 'Opponent has no legal moves';
    }
}

// Generate complete move+build actions for AI
function generateAIActions(s, player) {
    const actions = [];
    const god = s.gods[player];
    for (let i = 0; i < s.workers[player].length; i++) {
        const moves = getMoveTargets(s, player, i);
        for (const m of moves) {
            const afterMove = cloneState(s);
            const w = afterMove.workers[player][i];
            const prevR = w.r, prevC = w.c;
            if (m.swap) {
                const occ = workerAt(afterMove, m.r, m.c);
                afterMove.workers[occ.player][occ.idx] = { r: prevR, c: prevC };
            }
            w.r = m.r;
            w.c = m.c;
            if (afterMove.levels[m.r][m.c] === 3) {
                afterMove.winner = player;
                afterMove.phase = 'over';
                afterMove.winReason = 'Climbed to Level 3';
                actions.push({ next: afterMove, win: true });
                continue;
            }
            const builds = getBuildTargets(afterMove, player, i);
            for (const b of builds) {
                const normal = cloneState(afterMove);
                normal.levels[b.r][b.c] += 1;
                endTurn(normal);
                actions.push({ next: normal, win: false });

                if (god === 'atlas' && afterMove.levels[b.r][b.c] === 2) {
                    const domed = cloneState(afterMove);
                    domed.levels[b.r][b.c] = 4;
                    endTurn(domed);
                    actions.push({ next: domed, win: false });
                }
            }
        }
    }
    return actions;
}

function evaluateSantorini(s) {
    if (s.winner === 'p2') return 10000;
    if (s.winner === 'p1') return -10000;
    let score = 0;
    const scoreSide = (player, sign) => {
        for (let i = 0; i < s.workers[player].length; i++) {
            const w = s.workers[player][i];
            const lvl = s.levels[w.r][w.c];
            const center = (2 - Math.abs(w.r - 2)) + (2 - Math.abs(w.c - 2));
            score += sign * (lvl * lvl * 35 + center * 5);
            for (const m of getMoveTargets(s, player, i)) {
                const ml = s.levels[m.r][m.c];
                if (ml === 3) score += sign * 180;
                else if (ml === 2 && lvl >= 1) score += sign * 25;
            }
        }
    };
    scoreSide('p2', 1);
    scoreSide('p1', -1);
    return score;
}

function chooseAIMove(s) {
    const actions = generateAIActions(s, 'p2');
    if (!actions.length) return null;
    for (const a of actions) {
        if (a.win) return a.next;
    }
    actions.forEach(a => { a.score = evaluateSantorini(a.next); });
    actions.sort((a, b) => b.score - a.score);
    const top = actions.slice(0, Math.min(20, actions.length));

    let bestScore = -Infinity;
    let bestNext = top[0].next;
    for (const item of top) {
        const replies = generateAIActions(item.next, 'p1');
        let worst = Infinity;
        for (const rep of replies) {
            const v = evaluateSantorini(rep.next);
            if (v < worst) worst = v;
            if (worst <= bestScore) break;
        }
        if (worst > bestScore) {
            bestScore = worst;
            bestNext = item.next;
        }
    }
    return bestNext;
}

function render() {
    const boardEl = document.getElementById('board');
    boardEl.innerHTML = '';

    const legalMoves = new Set();
    const legalBuilds = new Set();
    if (!aiBusy && state.phase !== 'over') {
        if (state.phase === 'move' && selectedWorker !== null) {
            for (const m of getMoveTargets(state, state.turn, selectedWorker)) {
                legalMoves.add(`${m.r},${m.c}`);
            }
        } else if (state.phase === 'move2') {
            for (const m of getMoveTargets(state, state.turn, state.activeIdx, state.movedFrom)) {
                legalMoves.add(`${m.r},${m.c}`);
            }
        } else if (state.phase === 'build' || state.phase === 'build2') {
            for (const b of getBuildTargets(state, state.turn, state.activeIdx, state.firstBuild)) {
                legalBuilds.add(`${b.r},${b.c}`);
            }
        }
    }

    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
            const cell = document.createElement('div');
            cell.className = `cell ${(r + c) % 2 === 0 ? 'a' : 'b'}`;
            const lvl = state.levels[r][c];
            if (lvl >= 1) { const d = document.createElement('div'); d.className = 'tower-l1'; cell.appendChild(d); }
            if (lvl >= 2) { const d = document.createElement('div'); d.className = 'tower-l2'; cell.appendChild(d); }
            if (lvl >= 3) { const d = document.createElement('div'); d.className = 'tower-l3'; cell.appendChild(d); }
            if (lvl >= 4) { const d = document.createElement('div'); d.className = 'dome'; cell.appendChild(d); }
            if (lvl > 0 && lvl < 4) {
                const badge = document.createElement('div');
                badge.className = 'lvl-badge';
                badge.textContent = lvl;
                cell.appendChild(badge);
            }

            const occ = workerAt(state, r, c);
            if (occ) {
                const wEl = document.createElement('div');
                wEl.className = `worker ${occ.player}`;
                wEl.textContent = occ.idx + 1;
                cell.appendChild(wEl);
                if (occ.player === state.turn &&
                    ((state.phase === 'move' && selectedWorker === occ.idx) ||
                     ((state.phase === 'move2' || state.phase === 'build' || state.phase === 'build2') && state.activeIdx === occ.idx))) {
                    cell.classList.add('selected');
                }
            }

            const key = `${r},${c}`;
            if (legalMoves.has(key)) cell.classList.add('legal-move');
            if (legalBuilds.has(key)) cell.classList.add('legal-build');

            cell.addEventListener('click', () => onCellClick(r, c));
            boardEl.appendChild(cell);
        }
    }

    const atlasBtn = document.getElementById('atlasDomeBtn');
    const canAtlas = (state.phase === 'build' || state.phase === 'build2') && state.gods[state.turn] === 'atlas' && !aiBusy;
    atlasBtn.style.display = canAtlas ? 'inline-block' : 'none';
    atlasBtn.textContent = atlasDomeMode ? 'Build: DOME (Atlas)' : 'Build: Normal Block';

    const statusEl = document.getElementById('statusText');
    const badgeEl = document.getElementById('phaseBadge');
    const pName = state.turn === 'p1' ? 'Red' : 'Emerald';
    if (state.winner) {
        statusEl.textContent = `${state.winner === 'p1' ? 'Red' : 'Emerald'} wins - ${state.winReason}!`;
        badgeEl.textContent = 'Game Over';
    } else if (aiBusy) {
        statusEl.textContent = 'Emerald AI is planning its move and build...';
        badgeEl.textContent = 'AI Thinking';
    } else if (state.phase === 'setup') {
        statusEl.textContent = `Setup: ${pName} places Worker ${state.workers[state.turn].length + 1}.`;
        badgeEl.textContent = 'Phase: Setup';
    } else if (state.phase === 'move') {
        statusEl.textContent = `${pName}: Select a worker and click a green square to move.`;
        badgeEl.textContent = 'Phase: Move';
    } else if (state.phase === 'move2') {
        statusEl.textContent = `${pName} (Artemis): Click a green square for a 2nd step, or click your worker to build now.`;
        badgeEl.textContent = 'Phase: Move (Artemis)';
    } else if (state.phase === 'build') {
        statusEl.textContent = `${pName}: Click a blue square adjacent to your worker to build.`;
        badgeEl.textContent = 'Phase: Build';
    } else if (state.phase === 'build2') {
        statusEl.textContent = `${pName} (Demeter): Click another blue square for a 2nd build, or click your worker to end turn.`;
        badgeEl.textContent = 'Phase: 2nd Build';
    }
}

function onCellClick(r, c) {
    if (aiBusy || state.phase === 'over') return;
    if (document.getElementById('modeSelect').value === 'ai' && state.turn === 'p2') return;

    if (state.phase === 'setup') {
        if (workerAt(state, r, c)) return;
        state.workers[state.turn].push({ r, c });
        if (state.workers.p1.length === 2 && state.workers.p2.length === 2) {
            state.turn = 'p1';
            state.phase = 'move';
        } else if (state.workers[state.turn].length === 2) {
            state.turn = state.turn === 'p1' ? 'p2' : 'p1';
        }
        render();
        maybeRunAI();
        return;
    }

    if (state.phase === 'move') {
        if (selectedWorker !== null) {
            const targets = getMoveTargets(state, state.turn, selectedWorker);
            const hit = targets.find(t => t.r === r && t.c === c);
            if (hit) {
                const w = state.workers[state.turn][selectedWorker];
                const prev = { r: w.r, c: w.c };
                if (hit.swap) {
                    const occ = workerAt(state, r, c);
                    state.workers[occ.player][occ.idx] = { r: prev.r, c: prev.c };
                }
                w.r = r;
                w.c = c;
                state.activeIdx = selectedWorker;
                state.movedFrom = prev;
                selectedWorker = null;
                if (state.levels[r][c] === 3) {
                    state.winner = state.turn;
                    state.phase = 'over';
                    state.winReason = 'Climbed to Level 3';
                } else if (state.gods[state.turn] === 'artemis' && getMoveTargets(state, state.turn, state.activeIdx, prev).length > 0) {
                    state.phase = 'move2';
                } else {
                    state.phase = 'build';
                }
                render();
                return;
            }
        }
        const occ = workerAt(state, r, c);
        selectedWorker = (occ && occ.player === state.turn) ? occ.idx : null;
        render();
        return;
    }

    if (state.phase === 'move2') {
        const w = state.workers[state.turn][state.activeIdx];
        if (w.r === r && w.c === c) {
            state.phase = 'build';
            render();
            return;
        }
        const targets = getMoveTargets(state, state.turn, state.activeIdx, state.movedFrom);
        if (targets.some(t => t.r === r && t.c === c)) {
            w.r = r;
            w.c = c;
            if (state.levels[r][c] === 3) {
                state.winner = state.turn;
                state.phase = 'over';
                state.winReason = 'Climbed to Level 3';
            } else {
                state.phase = 'build';
            }
            render();
        }
        return;
    }

    if (state.phase === 'build' || state.phase === 'build2') {
        const w = state.workers[state.turn][state.activeIdx];
        if (state.phase === 'build2' && w.r === r && w.c === c) {
            endTurn(state);
            render();
            maybeRunAI();
            return;
        }
        const targets = getBuildTargets(state, state.turn, state.activeIdx, state.firstBuild);
        if (targets.some(t => t.r === r && t.c === c)) {
            if (atlasDomeMode && state.gods[state.turn] === 'atlas') {
                state.levels[r][c] = 4;
            } else {
                state.levels[r][c] += 1;
            }
            if (state.phase === 'build' && state.gods[state.turn] === 'demeter') {
                state.firstBuild = { r, c };
                if (getBuildTargets(state, state.turn, state.activeIdx, state.firstBuild).length > 0) {
                    state.phase = 'build2';
                    render();
                    return;
                }
            }
            endTurn(state);
            render();
            maybeRunAI();
        }
    }
}

function maybeRunAI() {
    if (state.phase === 'over' || document.getElementById('modeSelect').value !== 'ai' || state.turn !== 'p2') return;
    aiBusy = true;
    render();
    setTimeout(() => {
        if (state.phase === 'setup') {
            const preferred = [[2, 2], [1, 1], [3, 3], [1, 3], [3, 1], [2, 1], [2, 3]];
            for (const [r, c] of preferred) {
                if (!workerAt(state, r, c)) {
                    state.workers.p2.push({ r, c });
                    if (state.workers.p2.length === 2) break;
                }
            }
            state.turn = 'p1';
            state.phase = 'move';
        } else {
            const next = chooseAIMove(state);
            if (next) state = next;
        }
        aiBusy = false;
        render();
    }, 180);
}

document.getElementById('atlasDomeBtn').addEventListener('click', () => {
    atlasDomeMode = !atlasDomeMode;
    render();
});

function startNewGame() {
    selectedWorker = null;
    atlasDomeMode = false;
    aiBusy = false;
    state = createInitialState();
    render();
}

document.getElementById('newGameBtn').addEventListener('click', startNewGame);
document.getElementById('p1God').addEventListener('change', startNewGame);
document.getElementById('p2God').addEventListener('change', startNewGame);

startNewGame();
