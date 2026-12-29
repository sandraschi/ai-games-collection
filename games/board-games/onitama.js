// Onitama - 5x5 martial arts board duel with 16 authentic cards and alpha-beta AI

const CARDS = [
    { name: 'Tiger',    color: 'blue', moves: [[0, -2], [0, 1]] },
    { name: 'Dragon',   color: 'red',  moves: [[-2, -1], [2, -1], [-1, 1], [1, 1]] },
    { name: 'Frog',     color: 'red',  moves: [[-2, 0], [-1, -1], [1, 1]] },
    { name: 'Rabbit',   color: 'blue', moves: [[2, 0], [1, -1], [-1, 1]] },
    { name: 'Crab',     color: 'blue', moves: [[-2, 0], [2, 0], [0, -1]] },
    { name: 'Elephant', color: 'red',  moves: [[-1, 0], [1, 0], [-1, -1], [1, -1]] },
    { name: 'Goose',    color: 'blue', moves: [[-1, 0], [-1, -1], [1, 0], [1, 1]] },
    { name: 'Rooster',  color: 'red',  moves: [[1, 0], [1, -1], [-1, 0], [-1, 1]] },
    { name: 'Monkey',   color: 'blue', moves: [[-1, -1], [1, -1], [-1, 1], [1, 1]] },
    { name: 'Mantis',   color: 'red',  moves: [[-1, -1], [1, -1], [0, 1]] },
    { name: 'Horse',    color: 'red',  moves: [[-1, 0], [0, -1], [0, 1]] },
    { name: 'Ox',       color: 'blue', moves: [[1, 0], [0, -1], [0, 1]] },
    { name: 'Crane',    color: 'blue', moves: [[0, -1], [-1, 1], [1, 1]] },
    { name: 'Boar',     color: 'red',  moves: [[-1, 0], [1, 0], [0, -1]] },
    { name: 'Eel',      color: 'blue', moves: [[-1, -1], [-1, 1], [1, 0]] },
    { name: 'Cobra',    color: 'red',  moves: [[1, -1], [1, 1], [-1, 0]] },
];

// Moves in CARDS are defined from Red's perspective (dr < 0 moves up toward row 0).
// For Blue (top), both dx and dy are negated (rotated 180 degrees).

let state = null;
let historyStack = [];
let selectedCardIdx = 0;
let selectedSquare = null;
let aiBusy = false;

function cloneState(s) {
    return {
        board: s.board.map(row => row.map(cell => (cell ? { ...cell } : null))),
        hands: { red: [...s.hands.red], blue: [...s.hands.blue] },
        side: s.side,
        turn: s.turn,
        winner: s.winner,
        winReason: s.winReason,
        lastMove: s.lastMove ? { ...s.lastMove } : null,
    };
}

function createInitialState() {
    const deck = [...CARDS].sort(() => Math.random() - 0.5).slice(0, 5);
    const board = Array.from({ length: 5 }, () => Array(5).fill(null));
    for (let c = 0; c < 5; c++) {
        board[0][c] = { player: 'blue', master: c === 2 };
        board[4][c] = { player: 'red', master: c === 2 };
    }
    const sideCard = deck[4];
    return {
        board,
        hands: { red: [deck[0], deck[1]], blue: [deck[2], deck[3]] },
        side: sideCard,
        turn: sideCard.color,
        winner: null,
        winReason: '',
        lastMove: null,
    };
}

function getCardTargets(s, r, c, card, player) {
    const sign = player === 'red' ? 1 : -1;
    const targets = [];
    for (const [dx, dy] of card.moves) {
        const nr = r + dy * sign;
        const nc = c + dx * sign;
        if (nr < 0 || nr > 4 || nc < 0 || nc > 4) continue;
        const occ = s.board[nr][nc];
        if (!occ || occ.player !== player) {
            targets.push([nr, nc]);
        }
    }
    return targets;
}

function getAllMoves(s, player) {
    const moves = [];
    const hand = s.hands[player];
    for (let cardIdx = 0; cardIdx < 2; cardIdx++) {
        const card = hand[cardIdx];
        for (let r = 0; r < 5; r++) {
            for (let c = 0; c < 5; c++) {
                const p = s.board[r][c];
                if (!p || p.player !== player) continue;
                for (const [nr, nc] of getCardTargets(s, r, c, card, player)) {
                    moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, cardIdx });
                }
            }
        }
    }
    return moves;
}

function applyMove(s, move) {
    const next = cloneState(s);
    const player = next.turn;
    const opp = player === 'red' ? 'blue' : 'red';
    const piece = next.board[move.fromR][move.fromC];
    const target = next.board[move.toR][move.toC];

    next.board[move.toR][move.toC] = piece;
    next.board[move.fromR][move.fromC] = null;
    next.lastMove = { fromR: move.fromR, fromC: move.fromC, toR: move.toR, toC: move.toC };

    const usedCard = next.hands[player][move.cardIdx];
    next.hands[player][move.cardIdx] = next.side;
    next.side = usedCard;

    if (target && target.master) {
        next.winner = player;
        next.winReason = 'Way of the Stone (Master captured)';
    } else if (piece.master && ((player === 'red' && move.toR === 0 && move.toC === 2) ||
                                (player === 'blue' && move.toR === 4 && move.toC === 2))) {
        next.winner = player;
        next.winReason = 'Way of the Stream (Shrine claimed)';
    } else {
        next.turn = opp;
    }
    return next;
}

function evaluateState(s) {
    if (s.winner === 'blue') return 10000;
    if (s.winner === 'red') return -10000;
    let score = 0;
    const centerWeight = [
        [0, 2, 4, 2, 0],
        [2, 5, 7, 5, 2],
        [3, 7, 10, 7, 3],
        [2, 5, 7, 5, 2],
        [0, 2, 4, 2, 0],
    ];
    for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 5; c++) {
            const p = s.board[r][c];
            if (!p) continue;
            const sign = p.player === 'blue' ? 1 : -1;
            const val = p.master ? 220 : 65;
            const shrineDist = p.player === 'blue'
                ? (4 - r) + Math.abs(c - 2)
                : r + Math.abs(c - 2);
            const adv = p.master ? (8 - shrineDist) * 10 : centerWeight[r][c];
            score += sign * (val + adv);
        }
    }
    return score;
}

function alphaBeta(s, depth, alpha, beta, maximizing) {
    if (s.winner || depth === 0) {
        const val = evaluateState(s);
        return val > 0 ? val + depth : val < 0 ? val - depth : val;
    }
    const moves = getAllMoves(s, s.turn);
    if (moves.length === 0) return 0;

    // Order captures first for better pruning
    moves.sort((a, b) => {
        const capA = s.board[a.toR][a.toC] ? (s.board[a.toR][a.toC].master ? 100 : 10) : 0;
        const capB = s.board[b.toR][b.toC] ? (s.board[b.toR][b.toC].master ? 100 : 10) : 0;
        return capB - capA;
    });

    if (maximizing) {
        let best = -Infinity;
        for (const m of moves) {
            const v = alphaBeta(applyMove(s, m), depth - 1, alpha, beta, false);
            if (v > best) best = v;
            if (best > alpha) alpha = best;
            if (beta <= alpha) break;
        }
        return best;
    } else {
        let best = Infinity;
        for (const m of moves) {
            const v = alphaBeta(applyMove(s, m), depth - 1, alpha, beta, true);
            if (v < best) best = v;
            if (best < beta) beta = best;
            if (beta <= alpha) break;
        }
        return best;
    }
}

function chooseAIMove(s, depth) {
    const moves = getAllMoves(s, 'blue');
    if (moves.length === 0) return null;
    let bestScore = -Infinity;
    let bestMoves = [];
    for (const m of moves) {
        const next = applyMove(s, m);
        const score = alphaBeta(next, depth - 1, -Infinity, Infinity, false);
        if (score > bestScore) {
            bestScore = score;
            bestMoves = [m];
        } else if (score === bestScore) {
            bestMoves.push(m);
        }
    }
    return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

function renderCard(card, owner, idx, clickable) {
    const el = document.createElement('div');
    el.className = 'card';
    if (clickable && state.turn === owner && selectedCardIdx === idx && !state.winner) {
        el.classList.add('selected');
    }
    if (!clickable) el.classList.add('disabled');

    const header = document.createElement('div');
    header.className = 'card-header';
    header.innerHTML = `<span>${card.name}</span><span style="color:${card.color === 'red' ? '#ef6860' : '#64a2f0'}">${card.color === 'red' ? 'RED' : 'BLUE'}</span>`;
    el.appendChild(header);

    const grid = document.createElement('div');
    grid.className = 'card-grid';
    const sign = owner === 'blue' ? -1 : 1;
    const moveSet = new Set(card.moves.map(([dx, dy]) => `${2 + dy * sign},${2 + dx * sign}`));

    for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 5; c++) {
            const cell = document.createElement('div');
            cell.className = 'cg-cell';
            if (r === 2 && c === 2) {
                cell.classList.add('origin');
            } else if (moveSet.has(`${r},${c}`)) {
                cell.classList.add(owner === 'red' ? 'move-red' : owner === 'blue' ? 'move-blue' : 'move-neutral');
            }
            grid.appendChild(cell);
        }
    }
    el.appendChild(grid);

    if (clickable) {
        el.addEventListener('click', () => {
            if (state.winner || aiBusy || state.turn !== owner) return;
            selectedCardIdx = idx;
            render();
        });
    }
    return el;
}

function isAIEnabled() {
    return document.getElementById('modeSelect').value !== 'pvp';
}

function getAIDepth() {
    return document.getElementById('modeSelect').value === 'ai-hard' ? 5 : 3;
}

function render() {
    const boardEl = document.getElementById('board');
    boardEl.innerHTML = '';

    const legalTargets = new Map();
    if (!state.winner && !aiBusy && selectedSquare) {
        const card = state.hands[state.turn][selectedCardIdx];
        if (card) {
            for (const [tr, tc] of getCardTargets(state, selectedSquare.r, selectedSquare.c, card, state.turn)) {
                legalTargets.set(`${tr},${tc}`, true);
            }
        }
    }

    for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 5; c++) {
            const cell = document.createElement('div');
            cell.className = `cell ${(r + c) % 2 === 0 ? 'light' : 'dark'}`;
            if (r === 0 && c === 2) cell.classList.add('shrine-blue');
            if (r === 4 && c === 2) cell.classList.add('shrine-red');
            if (selectedSquare && selectedSquare.r === r && selectedSquare.c === c) cell.classList.add('selected');
            if (state.lastMove && ((state.lastMove.fromR === r && state.lastMove.fromC === c) ||
                                   (state.lastMove.toR === r && state.lastMove.toC === c))) {
                cell.classList.add('last-move');
            }
            const key = `${r},${c}`;
            const piece = state.board[r][c];
            if (legalTargets.has(key)) {
                cell.classList.add('legal');
                if (piece) cell.classList.add('has-enemy');
            }

            if (piece) {
                const pEl = document.createElement('div');
                pEl.className = `piece ${piece.player} ${piece.master ? 'master' : 'student'}`;
                pEl.textContent = piece.master ? 'M' : 'S';
                cell.appendChild(pEl);
            }

            cell.addEventListener('click', () => onCellClick(r, c));
            boardEl.appendChild(cell);
        }
    }

    const blueHandEl = document.getElementById('blueHand');
    const redHandEl = document.getElementById('redHand');
    const sideCardEl = document.getElementById('sideCard');
    blueHandEl.innerHTML = '';
    redHandEl.innerHTML = '';
    sideCardEl.innerHTML = '';

    const blueHuman = !isAIEnabled();
    state.hands.blue.forEach((card, i) => blueHandEl.appendChild(renderCard(card, 'blue', i, blueHuman && state.turn === 'blue')));
    state.hands.red.forEach((card, i) => redHandEl.appendChild(renderCard(card, 'red', i, state.turn === 'red')));
    sideCardEl.appendChild(renderCard(state.side, 'neutral', 0, false));

    const statusEl = document.getElementById('statusText');
    if (state.winner) {
        statusEl.textContent = `${state.winner === 'red' ? 'Red' : 'Blue'} wins - ${state.winReason}!`;
    } else if (aiBusy) {
        statusEl.textContent = 'Blue AI is calculating...';
    } else {
        statusEl.textContent = `${state.turn === 'red' ? 'Red' : 'Blue'} to move (using ${state.hands[state.turn][selectedCardIdx].name}).`;
    }
}

function onCellClick(r, c) {
    if (state.winner || aiBusy) return;
    if (isAIEnabled() && state.turn === 'blue') return;

    const clicked = state.board[r][c];
    if (selectedSquare) {
        const card = state.hands[state.turn][selectedCardIdx];
        const targets = getCardTargets(state, selectedSquare.r, selectedSquare.c, card, state.turn);
        if (targets.some(([tr, tc]) => tr === r && tc === c)) {
            historyStack.push(cloneState(state));
            state = applyMove(state, {
                fromR: selectedSquare.r,
                fromC: selectedSquare.c,
                toR: r,
                toC: c,
                cardIdx: selectedCardIdx,
            });
            selectedSquare = null;
            selectedCardIdx = 0;
            render();
            maybeTriggerAI();
            return;
        }
    }

    if (clicked && clicked.player === state.turn) {
        selectedSquare = { r, c };
    } else {
        selectedSquare = null;
    }
    render();
}

function maybeTriggerAI() {
    if (state.winner || !isAIEnabled() || state.turn !== 'blue') return;
    aiBusy = true;
    render();
    setTimeout(() => {
        const move = chooseAIMove(state, getAIDepth());
        if (move) {
            historyStack.push(cloneState(state));
            state = applyMove(state, move);
        }
        aiBusy = false;
        selectedSquare = null;
        selectedCardIdx = 0;
        render();
    }, 180);
}

function startNewGame() {
    historyStack = [];
    selectedCardIdx = 0;
    selectedSquare = null;
    aiBusy = false;
    state = createInitialState();
    render();
    maybeTriggerAI();
}

document.getElementById('newGameBtn').addEventListener('click', startNewGame);
document.getElementById('modeSelect').addEventListener('change', () => {
    render();
    maybeTriggerAI();
});
document.getElementById('undoBtn').addEventListener('click', () => {
    if (aiBusy || historyStack.length === 0) return;
    state = historyStack.pop();
    if (isAIEnabled() && state.turn === 'blue' && historyStack.length > 0) {
        state = historyStack.pop();
    }
    selectedSquare = null;
    render();
});

startNewGame();
