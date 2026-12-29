// Shobu - 4-board abstract strategy game with authentic passive + mirrored aggressive push rules & AI

// Boards:
// 0: top-left (dark),  1: top-right (light)  -> White home boards
// 2: bot-left (light), 3: bot-right (dark)   -> Black home boards
const BOARD_COLOR = ['dark', 'light', 'light', 'dark'];
const HOME_BOARDS = { black: [2, 3], white: [0, 1] };
const DIRS = [
    [-1, -1], [-1, 0], [-1, 1],
    [0, -1],           [0, 1],
    [1, -1],  [1, 0],  [1, 1],
];

let state = null;
let selected = null; // { b, r, c }
let passivePick = null; // { b, fromR, fromC, toR, toC, dr, dc, dist, oppColor }
let aiBusy = false;

function createInitialState() {
    const boards = Array.from({ length: 4 }, () => {
        const g = Array.from({ length: 4 }, () => Array(4).fill(null));
        for (let c = 0; c < 4; c++) {
            g[0][c] = 'white';
            g[3][c] = 'black';
        }
        return g;
    });
    return { boards, turn: 'black', winner: null };
}

function cloneState(s) {
    return {
        boards: s.boards.map(b => b.map(row => [...row])),
        turn: s.turn,
        winner: s.winner,
    };
}

function inBounds(r, c) {
    return r >= 0 && r < 4 && c >= 0 && c < 4;
}

function canPassive(board, r, c, dr, dc, dist) {
    for (let step = 1; step <= dist; step++) {
        const nr = r + dr * step, nc = c + dc * step;
        if (!inBounds(nr, nc) || board[nr][nc] !== null) return false;
    }
    return true;
}

function canAggressive(board, r, c, dr, dc, dist, player) {
    const opp = player === 'black' ? 'white' : 'black';
    let pushed = null;
    for (let step = 1; step <= dist; step++) {
        const nr = r + dr * step, nc = c + dc * step;
        if (!inBounds(nr, nc)) return false;
        const occ = board[nr][nc];
        if (occ === player) return false;
        if (occ === opp) {
            if (pushed) return false; // cannot push two stones
            pushed = { r: nr, c: nc };
        }
    }
    if (pushed) {
        const destR = r + dr * (dist + 1);
        const destC = c + dc * (dist + 1);
        if (inBounds(destR, destC) && board[destR][destC] !== null) return false;
    }
    return true;
}

function applyAggressiveOnBoard(board, r, c, dr, dc, dist, player) {
    const opp = player === 'black' ? 'white' : 'black';
    let hadOpp = false;
    for (let step = 1; step <= dist; step++) {
        const nr = r + dr * step, nc = c + dc * step;
        if (board[nr][nc] === opp) {
            hadOpp = true;
            board[nr][nc] = null;
        }
    }
    board[r][c] = null;
    board[r + dr * dist][c + dc * dist] = player;
    if (hadOpp) {
        const pushR = r + dr * (dist + 1);
        const pushC = c + dc * (dist + 1);
        if (inBounds(pushR, pushC)) {
            board[pushR][pushC] = opp;
        }
    }
}

function checkWinner(s) {
    for (let b = 0; b < 4; b++) {
        let w = 0, bl = 0;
        for (let r = 0; r < 4; r++) {
            for (let c = 0; c < 4; c++) {
                if (s.boards[b][r][c] === 'white') w++;
                else if (s.boards[b][r][c] === 'black') bl++;
            }
        }
        if (w === 0) return 'black';
        if (bl === 0) return 'white';
    }
    return null;
}

function getAllFullTurns(s, player) {
    const turns = [];
    for (const pb of HOME_BOARDS[player]) {
        const oppColor = BOARD_COLOR[pb] === 'light' ? 'dark' : 'light';
        const aggBoards = [0, 1, 2, 3].filter(i => BOARD_COLOR[i] === oppColor);
        const pBoard = s.boards[pb];
        for (let r = 0; r < 4; r++) {
            for (let c = 0; c < 4; c++) {
                if (pBoard[r][c] !== player) continue;
                for (const [dr, dc] of DIRS) {
                    for (const dist of [1, 2]) {
                        if (!canPassive(pBoard, r, c, dr, dc, dist)) continue;
                        for (const ab of aggBoards) {
                            const aBoard = s.boards[ab];
                            for (let ar = 0; ar < 4; ar++) {
                                for (let ac = 0; ac < 4; ac++) {
                                    if (aBoard[ar][ac] !== player) continue;
                                    if (canAggressive(aBoard, ar, ac, dr, dc, dist, player)) {
                                        turns.push({ pb, pr: r, pc: c, ab, ar, ac, dr, dc, dist });
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    return turns;
}

function applyFullTurn(s, t) {
    const next = cloneState(s);
    const p = next.turn;
    next.boards[t.pb][t.pr][t.pc] = null;
    next.boards[t.pb][t.pr + t.dr * t.dist][t.pc + t.dc * t.dist] = p;
    applyAggressiveOnBoard(next.boards[t.ab], t.ar, t.ac, t.dr, t.dc, t.dist, p);
    next.winner = checkWinner(next);
    if (!next.winner) next.turn = p === 'black' ? 'white' : 'black';
    return next;
}

function evaluateShobu(s) {
    if (s.winner === 'white') return 10000;
    if (s.winner === 'black') return -10000;
    let score = 0;
    for (let b = 0; b < 4; b++) {
        let wCount = 0, bCount = 0;
        for (let r = 0; r < 4; r++) {
            for (let c = 0; c < 4; c++) {
                const v = s.boards[b][r][c];
                if (!v) continue;
                const center = (1.5 - Math.abs(r - 1.5)) + (1.5 - Math.abs(c - 1.5));
                if (v === 'white') {
                    wCount++;
                    score += 30 + center * 4;
                } else {
                    bCount++;
                    score -= 30 + center * 4;
                }
            }
        }
        // Bonus for boards close to eliminating opponent
        if (bCount === 1) score += 90;
        if (bCount === 2) score += 30;
        if (wCount === 1) score -= 90;
        if (wCount === 2) score -= 30;
    }
    return score;
}

function chooseShobuAIMove(s) {
    const moves = getAllFullTurns(s, 'white');
    if (!moves.length) return null;
    const scored = moves.map(m => {
        const next = applyFullTurn(s, m);
        return { m, next, val: evaluateShobu(next) };
    });
    for (const item of scored) {
        if (item.next.winner === 'white') return item.m;
    }
    scored.sort((a, b) => b.val - a.val);
    const shortlist = scored.slice(0, Math.min(20, scored.length));

    let bestScore = -Infinity;
    let bestMove = shortlist[0].m;
    for (const item of shortlist) {
        const replies = getAllFullTurns(item.next, 'black');
        let worst = Infinity;
        for (let i = 0; i < replies.length; i++) {
            const v = evaluateShobu(applyFullTurn(item.next, replies[i]));
            if (v < worst) worst = v;
            if (worst <= bestScore) break;
        }
        if (worst > bestScore) {
            bestScore = worst;
            bestMove = item.m;
        }
    }
    return bestMove;
}

function getLegalPassiveTargets(b, r, c) {
    const res = [];
    for (const [dr, dc] of DIRS) {
        for (const dist of [1, 2]) {
            if (canPassive(state.boards[b], r, c, dr, dc, dist)) {
                res.push({ r: r + dr * dist, c: c + dc * dist, dr, dc, dist });
            }
        }
    }
    return res;
}

function render() {
    const activeBoards = passivePick
        ? [0, 1, 2, 3].filter(i => BOARD_COLOR[i] === passivePick.oppColor)
        : HOME_BOARDS[state.turn];

    const legalSet = new Set();
    if (!state.winner && !aiBusy && selected) {
        if (!passivePick) {
            for (const t of getLegalPassiveTargets(selected.b, selected.r, selected.c)) {
                legalSet.add(`${selected.b},${t.r},${t.c}`);
            }
        } else if (canAggressive(state.boards[selected.b], selected.r, selected.c, passivePick.dr, passivePick.dc, passivePick.dist, state.turn)) {
            legalSet.add(`${selected.b},${selected.r + passivePick.dr * passivePick.dist},${selected.c + passivePick.dc * passivePick.dist}`);
        }
    }

    for (let b = 0; b < 4; b++) {
        const el = document.getElementById(`board-${b}`);
        el.innerHTML = '';
        el.classList.toggle('active-board', !state.winner && activeBoards.includes(b));
        for (let r = 0; r < 4; r++) {
            for (let c = 0; c < 4; c++) {
                const cell = document.createElement('div');
                cell.className = `cell ${(r + c) % 2 === 0 ? 'a' : 'b'}`;
                if (selected && selected.b === b && selected.r === r && selected.c === c) {
                    cell.classList.add('selected');
                }
                if (legalSet.has(`${b},${r},${c}`)) {
                    cell.classList.add('legal');
                }
                const st = state.boards[b][r][c];
                if (st) {
                    const sEl = document.createElement('div');
                    sEl.className = `stone ${st}`;
                    cell.appendChild(sEl);
                }
                cell.addEventListener('click', () => onCellClick(b, r, c));
                el.appendChild(cell);
            }
        }
    }

    const statusEl = document.getElementById('statusText');
    const badgeEl = document.getElementById('phaseBadge');
    if (state.winner) {
        statusEl.textContent = `${state.winner === 'black' ? 'Black' : 'White'} wins - cleared an enemy board!`;
        badgeEl.textContent = 'Game Over';
    } else if (aiBusy) {
        statusEl.textContent = 'White AI is calculating its passive + aggressive pair...';
        badgeEl.textContent = 'AI Thinking';
    } else if (!passivePick) {
        statusEl.textContent = `${state.turn === 'black' ? 'Black' : 'White'} Step 1: Make a passive move on a highlighted home board.`;
        badgeEl.textContent = 'Phase: Passive';
    } else {
        statusEl.textContent = `${state.turn === 'black' ? 'Black' : 'White'} Step 2: Mirror that vector on a highlighted ${passivePick.oppColor} board (push allowed!).`;
        badgeEl.textContent = 'Phase: Aggressive';
    }
}

function onCellClick(b, r, c) {
    if (state.winner || aiBusy) return;
    if (document.getElementById('modeSelect').value === 'ai' && state.turn === 'white') return;

    if (!passivePick) {
        if (!HOME_BOARDS[state.turn].includes(b)) return;
        if (selected && selected.b === b) {
            const targets = getLegalPassiveTargets(b, selected.r, selected.c);
            const hit = targets.find(t => t.r === r && t.c === c);
            if (hit) {
                const oppColor = BOARD_COLOR[b] === 'light' ? 'dark' : 'light';
                // Check that at least one aggressive move exists for this vector
                const aggBoards = [0, 1, 2, 3].filter(i => BOARD_COLOR[i] === oppColor);
                let hasAgg = false;
                for (const ab of aggBoards) {
                    for (let ar = 0; ar < 4; ar++) {
                        for (let ac = 0; ac < 4; ac++) {
                            if (state.boards[ab][ar][ac] === state.turn &&
                                canAggressive(state.boards[ab], ar, ac, hit.dr, hit.dc, hit.dist, state.turn)) {
                                hasAgg = true;
                            }
                        }
                    }
                }
                if (!hasAgg) return;
                // Temporarily apply passive move
                state.boards[b][selected.r][selected.c] = null;
                state.boards[b][r][c] = state.turn;
                passivePick = { b, fromR: selected.r, fromC: selected.c, toR: r, toC: c, dr: hit.dr, dc: hit.dc, dist: hit.dist, oppColor };
                selected = null;
                render();
                return;
            }
        }
        selected = state.boards[b][r][c] === state.turn ? { b, r, c } : null;
        render();
        return;
    }

    // Aggressive phase
    if (BOARD_COLOR[b] !== passivePick.oppColor) return;
    if (selected && selected.b === b) {
        const expR = selected.r + passivePick.dr * passivePick.dist;
        const expC = selected.c + passivePick.dc * passivePick.dist;
        if (r === expR && c === expC && canAggressive(state.boards[b], selected.r, selected.c, passivePick.dr, passivePick.dc, passivePick.dist, state.turn)) {
            applyAggressiveOnBoard(state.boards[b], selected.r, selected.c, passivePick.dr, passivePick.dc, passivePick.dist, state.turn);
            passivePick = null;
            selected = null;
            state.winner = checkWinner(state);
            if (!state.winner) state.turn = state.turn === 'black' ? 'white' : 'black';
            render();
            maybeRunAI();
            return;
        }
    }
    selected = state.boards[b][r][c] === state.turn ? { b, r, c } : null;
    render();
}

function cancelPassive() {
    if (!passivePick || aiBusy) return;
    state.boards[passivePick.b][passivePick.toR][passivePick.toC] = null;
    state.boards[passivePick.b][passivePick.fromR][passivePick.fromC] = state.turn;
    passivePick = null;
    selected = null;
    render();
}

function maybeRunAI() {
    if (state.winner || document.getElementById('modeSelect').value !== 'ai' || state.turn !== 'white') return;
    aiBusy = true;
    render();
    setTimeout(() => {
        const m = chooseShobuAIMove(state);
        if (m) state = applyFullTurn(state, m);
        aiBusy = false;
        render();
    }, 200);
}

document.getElementById('cancelBtn').addEventListener('click', cancelPassive);
document.getElementById('newGameBtn').addEventListener('click', () => {
    passivePick = null;
    selected = null;
    aiBusy = false;
    state = createInitialState();
    render();
});

state = createInitialState();
render();
