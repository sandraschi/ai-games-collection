// Tak (5x5) - full road detection, stack movement, capstone crushing, and alpha-beta AI

const SIZE = 5;
const START_FLATS = 21;
const START_CAPS = 1;

let state = null;
let placeType = 'flat'; // 'flat' | 'wall' | 'cap'
let moveCtx = null; // { r, c, hand: [...], dir: [dr, dc] | null, droppedAny: boolean }
let aiBusy = false;

function createInitialState() {
    return {
        board: Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => [])),
        reserves: {
            white: { flat: START_FLATS, cap: START_CAPS },
            black: { flat: START_FLATS, cap: START_CAPS },
        },
        turn: 'white',
        ply: 0,
        winner: null,
        winReason: '',
    };
}

function cloneState(s) {
    return {
        board: s.board.map(row => row.map(stack => stack.map(p => ({ ...p })))),
        reserves: {
            white: { ...s.reserves.white },
            black: { ...s.reserves.black },
        },
        turn: s.turn,
        ply: s.ply,
        winner: s.winner,
        winReason: s.winReason,
    };
}

function topPiece(stack) {
    return stack.length ? stack[stack.length - 1] : null;
}

function isRoadPiece(p, player) {
    return p && p.player === player && (p.type === 'flat' || p.type === 'cap');
}

function hasRoad(s, player) {
    // Check top-to-bottom (row 0 -> SIZE-1) and left-to-right (col 0 -> SIZE-1)
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const vertical of [true, false]) {
        const visited = Array.from({ length: SIZE }, () => Array(SIZE).fill(false));
        const queue = [];
        for (let i = 0; i < SIZE; i++) {
            const r = vertical ? 0 : i;
            const c = vertical ? i : 0;
            if (isRoadPiece(topPiece(s.board[r][c]), player)) {
                visited[r][c] = true;
                queue.push([r, c]);
            }
        }
        while (queue.length) {
            const [r, c] = queue.shift();
            if ((vertical && r === SIZE - 1) || (!vertical && c === SIZE - 1)) return true;
            for (const [dr, dc] of dirs) {
                const nr = r + dr, nc = c + dc;
                if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE || visited[nr][nc]) continue;
                if (isRoadPiece(topPiece(s.board[nr][nc]), player)) {
                    visited[nr][nc] = true;
                    queue.push([nr, nc]);
                }
            }
        }
    }
    return false;
}

function checkGameEnd(s, mover) {
    const opp = mover === 'white' ? 'black' : 'white';
    const moverRoad = hasRoad(s, mover);
    const oppRoad = hasRoad(s, opp);
    if (moverRoad) {
        s.winner = mover;
        s.winReason = 'Road victory';
        return;
    }
    if (oppRoad) {
        s.winner = opp;
        s.winReason = 'Road victory';
        return;
    }
    const boardFull = s.board.every(row => row.every(st => st.length > 0));
    const outOfPieces = (p) => s.reserves[p].flat === 0 && s.reserves[p].cap === 0;
    if (boardFull || outOfPieces('white') || outOfPieces('black')) {
        let wFlats = 0, bFlats = 0;
        for (let r = 0; r < SIZE; r++) {
            for (let c = 0; c < SIZE; c++) {
                const t = topPiece(s.board[r][c]);
                if (t && t.type === 'flat') {
                    if (t.player === 'white') wFlats++;
                    else bFlats++;
                }
            }
        }
        if (wFlats > bFlats) {
            s.winner = 'white';
            s.winReason = `Flat count (${wFlats} to ${bFlats})`;
        } else if (bFlats > wFlats) {
            s.winner = 'black';
            s.winReason = `Flat count (${bFlats} to ${wFlats})`;
        } else {
            s.winner = 'draw';
            s.winReason = `Flat tie (${wFlats} each)`;
        }
    }
}

function canStepOnto(stack, movingPiece, isLastStone) {
    const top = topPiece(stack);
    if (!top) return true;
    if (top.type === 'flat') return true;
    if (top.type === 'wall' && movingPiece.type === 'cap' && isLastStone) return true;
    return false;
}

function finishTurn(s) {
    const mover = s.turn;
    s.ply += 1;
    checkGameEnd(s, mover);
    if (!s.winner) {
        s.turn = mover === 'white' ? 'black' : 'white';
    }
}

function placeStone(s, r, c, type) {
    if (s.board[r][c].length > 0) return null;
    const next = cloneState(s);
    const pieceOwner = next.ply < 2 ? (next.turn === 'white' ? 'black' : 'white') : next.turn;
    const actualType = next.ply < 2 ? 'flat' : type;
    if (actualType === 'cap') {
        if (next.reserves[pieceOwner].cap <= 0) return null;
        next.reserves[pieceOwner].cap -= 1;
    } else {
        if (next.reserves[pieceOwner].flat <= 0) return null;
        next.reserves[pieceOwner].flat -= 1;
    }
    next.board[r][c].push({ player: pieceOwner, type: actualType });
    finishTurn(next);
    return next;
}

// Generate candidate moves for AI (placements + single/multi-step slides)
function generateAIMoves(s) {
    const moves = [];
    const p = s.turn;
    if (s.ply < 2) {
        for (let r = 0; r < SIZE; r++) {
            for (let c = 0; c < SIZE; c++) {
                if (s.board[r][c].length === 0) {
                    moves.push({ kind: 'place', r, c, type: 'flat' });
                }
            }
        }
        return moves;
    }

    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
            const st = s.board[r][c];
            if (st.length === 0) {
                if (s.reserves[p].flat > 0) {
                    moves.push({ kind: 'place', r, c, type: 'flat' });
                    if (s.ply >= 6) moves.push({ kind: 'place', r, c, type: 'wall' });
                }
                if (s.reserves[p].cap > 0 && s.ply >= 6) {
                    moves.push({ kind: 'place', r, c, type: 'cap' });
                }
            } else if (topPiece(st).player === p) {
                const maxCarry = Math.min(SIZE, st.length);
                const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
                for (const [dr, dc] of dirs) {
                    for (let carry = 1; carry <= maxCarry; carry++) {
                        // Simple 1-step and 2-step slide patterns
                        const nr = r + dr, nc = c + dc;
                        if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) continue;
                        const moving = st.slice(st.length - carry);
                        if (canStepOnto(s.board[nr][nc], moving[moving.length - 1], carry === 1)) {
                            moves.push({ kind: 'slide', r, c, dr, dc, drops: [carry] });
                        }
                        if (carry >= 2) {
                            const nr2 = r + dr * 2, nc2 = c + dc * 2;
                            if (nr2 >= 0 && nr2 < SIZE && nc2 >= 0 && nc2 < SIZE &&
                                canStepOnto(s.board[nr][nc], moving[0], false) &&
                                canStepOnto(s.board[nr2][nc2], moving[moving.length - 1], carry - 1 === 1)) {
                                moves.push({ kind: 'slide', r, c, dr, dc, drops: [1, carry - 1] });
                            }
                        }
                    }
                }
            }
        }
    }
    return moves;
}

function applyAIMove(s, m) {
    if (m.kind === 'place') return placeStone(s, m.r, m.c, m.type);
    const next = cloneState(s);
    const total = m.drops.reduce((a, b) => a + b, 0);
    const hand = next.board[m.r][m.c].splice(next.board[m.r][m.c].length - total, total);
    let cr = m.r, cc = m.c;
    for (const d of m.drops) {
        cr += m.dr;
        cc += m.dc;
        const dropChunk = hand.splice(0, d);
        const dest = next.board[cr][cc];
        const destTop = topPiece(dest);
        if (destTop && destTop.type === 'wall' && dropChunk[0].type === 'cap') {
            destTop.type = 'flat';
        }
        dest.push(...dropChunk);
    }
    finishTurn(next);
    return next;
}

function evaluateTak(s) {
    if (s.winner === 'black') return 10000;
    if (s.winner === 'white') return -10000;
    let score = 0;
    const dirs = [[1, 0], [0, 1]];
    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
            const st = s.board[r][c];
            const top = topPiece(st);
            if (!top) continue;
            const sign = top.player === 'black' ? 1 : -1;
            const center = (2 - Math.abs(r - 2)) + (2 - Math.abs(c - 2));
            const base = top.type === 'cap' ? 22 : top.type === 'flat' ? 14 : 7;
            score += sign * (base + center * 2 + (st.length - 1) * 3);
            if (top.type !== 'wall') {
                for (const [dr, dc] of dirs) {
                    const nr = r + dr, nc = c + dc;
                    if (nr < SIZE && nc < SIZE && isRoadPiece(topPiece(s.board[nr][nc]), top.player)) {
                        score += sign * 9;
                    }
                }
            }
        }
    }
    return score;
}

function chooseTakAIMove(s) {
    const moves = generateAIMoves(s);
    if (!moves.length) return null;
    // Fast 1-ply win/block check + 2-ply minimax over top candidates
    let scored = moves.map(m => {
        const next = applyAIMove(s, m);
        return { m, next, val: evaluateTak(next) };
    });
    for (const item of scored) {
        if (item.next.winner === 'black') return item.m;
    }
    scored.sort((a, b) => b.val - a.val);
    const shortlist = scored.slice(0, Math.min(22, scored.length));

    let bestScore = -Infinity;
    let bestMove = shortlist[0].m;
    for (const item of shortlist) {
        const replies = generateAIMoves(item.next);
        let worst = Infinity;
        for (const rep of replies) {
            const after = applyAIMove(item.next, rep);
            const v = evaluateTak(after);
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

function render() {
    const boardEl = document.getElementById('board');
    boardEl.innerHTML = '';

    const validTargets = new Set();
    if (moveCtx) {
        const dirs = moveCtx.dir ? [moveCtx.dir] : [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dr, dc] of dirs) {
            const nr = moveCtx.r + dr, nc = moveCtx.c + dc;
            if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) {
                if (canStepOnto(state.board[nr][nc], moveCtx.hand[moveCtx.hand.length - 1], moveCtx.hand.length === 1)) {
                    validTargets.add(`${nr},${nc}`);
                }
            }
        }
        if (moveCtx.droppedAny) validTargets.add(`${moveCtx.r},${moveCtx.c}`);
    }

    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
            const cell = document.createElement('div');
            cell.className = `cell ${(r + c) % 2 === 0 ? 'a' : 'b'}`;
            if (moveCtx && moveCtx.r === r && moveCtx.c === c) cell.classList.add('selected');
            if (validTargets.has(`${r},${c}`)) cell.classList.add('target');

            const stack = state.board[r][c];
            if (stack.length) {
                const sv = document.createElement('div');
                sv.className = 'stack-visual';
                const start = Math.max(0, stack.length - 5);
                for (let i = start; i < stack.length; i++) {
                    const p = stack[i];
                    const stEl = document.createElement('div');
                    stEl.className = `stone ${p.player} ${p.type}`;
                    stEl.style.transform = `translateY(${-(i - start) * 5}px)${p.type === 'wall' ? ' rotate(45deg)' : ''}`;
                    sv.appendChild(stEl);
                }
                cell.appendChild(sv);
                if (stack.length > 1) {
                    const badge = document.createElement('div');
                    badge.className = 'stack-count';
                    badge.textContent = stack.length;
                    cell.appendChild(badge);
                }
            }

            cell.addEventListener('click', () => onCellClick(r, c));
            boardEl.appendChild(cell);
        }
    }

    document.getElementById('whiteReserve').innerHTML =
        `<strong>White</strong><br>Flats: ${state.reserves.white.flat} | Cap: ${state.reserves.white.cap}`;
    document.getElementById('blackReserve').innerHTML =
        `<strong>Black</strong><br>Flats: ${state.reserves.black.flat} | Cap: ${state.reserves.black.cap}`;

    const statusEl = document.getElementById('statusText');
    if (state.winner) {
        statusEl.textContent = state.winner === 'draw'
            ? `Draw - ${state.winReason}`
            : `${state.winner === 'white' ? 'White' : 'Black'} wins - ${state.winReason}!`;
    } else if (aiBusy) {
        statusEl.textContent = 'Black AI is planning its road...';
    } else if (state.ply < 2) {
        statusEl.textContent = `Opening swap: ${state.turn === 'white' ? 'White' : 'Black'} places an opponent flat stone.`;
    } else if (moveCtx) {
        statusEl.textContent = `Carrying ${moveCtx.hand.length} stone(s) - click a highlighted square to drop 1, or click current square to drop all remaining.`;
    } else {
        statusEl.textContent = `${state.turn === 'white' ? 'White' : 'Black'} to move (placing: ${placeType}).`;
    }

    const insp = document.getElementById('stackInspector');
    if (moveCtx) {
        insp.textContent = 'In hand (bottom -> top): ' + moveCtx.hand.map(p => `${p.player[0].toUpperCase()}-${p.type}`).join(', ');
    } else {
        insp.textContent = 'Click an empty square to place, or click your own stack to pick up stones and slide them.';
    }
}

function onCellClick(r, c) {
    if (state.winner || aiBusy) return;
    if (document.getElementById('modeSelect').value === 'ai' && state.turn === 'black') return;

    if (moveCtx) {
        if (r === moveCtx.r && c === moveCtx.c) {
            if (!moveCtx.droppedAny) {
                // Put back and cancel
                state.board[moveCtx.r][moveCtx.c].push(...moveCtx.hand);
                moveCtx = null;
                render();
                return;
            }
            // Drop all remaining on current square
            const dest = state.board[r][c];
            dest.push(...moveCtx.hand);
            moveCtx = null;
            finishTurn(state);
            render();
            maybeRunAI();
            return;
        }
        const dr = r - moveCtx.r, dc = c - moveCtx.c;
        if (Math.abs(dr) + Math.abs(dc) !== 1) return;
        if (moveCtx.dir && (moveCtx.dir[0] !== dr || moveCtx.dir[1] !== dc)) return;
        if (!canStepOnto(state.board[r][c], moveCtx.hand[moveCtx.hand.length - 1], moveCtx.hand.length === 1)) return;

        // Drop bottom stone onto (r, c)
        const stone = moveCtx.hand.shift();
        const dest = state.board[r][c];
        const destTop = topPiece(dest);
        if (destTop && destTop.type === 'wall' && stone.type === 'cap') {
            destTop.type = 'flat';
        }
        dest.push(stone);
        moveCtx.r = r;
        moveCtx.c = c;
        moveCtx.dir = [dr, dc];
        moveCtx.droppedAny = true;

        if (moveCtx.hand.length === 0) {
            moveCtx = null;
            finishTurn(state);
            render();
            maybeRunAI();
        } else {
            render();
        }
        return;
    }

    const stack = state.board[r][c];
    if (stack.length === 0) {
        const next = placeStone(state, r, c, placeType);
        if (next) {
            state = next;
            render();
            maybeRunAI();
        }
        return;
    }

    if (state.ply >= 2 && topPiece(stack).player === state.turn) {
        const carry = Math.min(SIZE, stack.length);
        const hand = stack.splice(stack.length - carry, carry);
        moveCtx = { r, c, hand, dir: null, droppedAny: false, originR: r, originC: c, snapshot: null };
        render();
    }
}

function maybeRunAI() {
    if (state.winner || document.getElementById('modeSelect').value !== 'ai' || state.turn !== 'black') return;
    aiBusy = true;
    render();
    setTimeout(() => {
        const m = chooseTakAIMove(state);
        if (m) state = applyAIMove(state, m);
        aiBusy = false;
        render();
    }, 180);
}

function setPlaceType(t) {
    placeType = t;
    ['Flat', 'Wall', 'Cap'].forEach(label => {
        document.getElementById(`type${label}`).classList.toggle('active', label.toLowerCase() === t);
    });
    render();
}

document.getElementById('typeFlat').addEventListener('click', () => setPlaceType('flat'));
document.getElementById('typeWall').addEventListener('click', () => setPlaceType('wall'));
document.getElementById('typeCap').addEventListener('click', () => setPlaceType('cap'));
document.getElementById('cancelBtn').addEventListener('click', () => {
    if (moveCtx && !moveCtx.droppedAny) {
        state.board[moveCtx.r][moveCtx.c].push(...moveCtx.hand);
        moveCtx = null;
        render();
    }
});
document.getElementById('newGameBtn').addEventListener('click', () => {
    moveCtx = null;
    aiBusy = false;
    state = createInitialState();
    setPlaceType('flat');
});

state = createInitialState();
render();
