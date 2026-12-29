// Fairy-Stockfish Variants Arena - live UCI backend on port 11352

const GLYPHS = {
    K: '\u2654', Q: '\u2655', R: '\u2656', B: '\u2657', N: '\u2658', P: '\u2659',
    k: '\u265A', q: '\u265B', r: '\u265C', b: '\u265D', n: '\u265E', p: '\u265F',
};

const VARIANTS = {
    kingofthehill: {
        rows: 8, cols: 8,
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        notes: 'Checkmate OR bring your King onto any of the 4 golden center squares (d4, e4, d5, e5) to win immediately!',
    },
    atomic: {
        rows: 8, cols: 8,
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        notes: 'Every capture triggers an explosion removing the capturing piece and all adjacent non-pawn pieces!',
    },
    '3check': {
        rows: 8, cols: 8,
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        notes: 'Give check 3 times (or checkmate) to win!',
    },
    antichess: {
        rows: 8, cols: 8,
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1',
        notes: 'Captures are forced; lose all your pieces (or get stalemated) to win! Kings can be captured.',
    },
    crazyhouse: {
        rows: 8, cols: 8,
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[] w KQkq - 0 1',
        notes: 'Captured pieces switch sides and can be dropped back onto the board (Fairy-Stockfish plays full drops!).',
    },
    horde: {
        rows: 8, cols: 8,
        fen: 'rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP w kq - 0 1',
        notes: 'White commands a horde of 36 pawns against Black\'s full royal army!',
    },
    losalamos: {
        rows: 6, cols: 6,
        fen: 'rnqknr/pppppp/6/6/PPPPPP/RNQKNR w - - 0 1',
        notes: '1956 Los Alamos 6x6 chess (no bishops) - the first chess variant ever played by a computer (MANIAC I)!',
    },
    gardner: {
        rows: 5, cols: 5,
        fen: 'rnbqk/ppppp/5/PPPPP/RNBQK w - - 0 1',
        notes: 'Martin Gardner\'s famous 5x5 mini-chess.',
    },
};

let variant = 'kingofthehill';
let rows = 8, cols = 8;
let board = [];
let turn = 'w';
let selected = null;
let lastMove = null;
let moveList = [];
let aiBusy = false;

function baseUrl() {
    return (window.apiConfig && window.apiConfig.fairyStockfishUrl) || 'http://127.0.0.1:11352';
}

function parseFEN(fen) {
    const placement = fen.split(' ')[0].replace(/\[.*\]/, '');
    const ranks = placement.split('/');
    const g = [];
    for (const rank of ranks) {
        const row = [];
        for (const ch of rank) {
            if (ch >= '1' && ch <= '9') {
                for (let i = 0; i < parseInt(ch, 10); i++) row.push(null);
            } else {
                row.push(ch);
            }
        }
        g.push(row);
    }
    return g;
}

function toFEN() {
    const ranks = board.map(row => {
        let s = '', emp = 0;
        for (const c of row) {
            if (!c) emp++;
            else {
                if (emp) { s += emp; emp = 0; }
                s += c;
            }
        }
        if (emp) s += emp;
        return s;
    });
    const suffix = variant === 'crazyhouse' ? '[]' : '';
    return `${ranks.join('/')}${suffix} ${turn} - - 0 ${Math.floor(moveList.length / 2) + 1}`;
}

function coordToUCI(r, c) {
    return String.fromCharCode(97 + c) + String(rows - r);
}

function applyUCIMove(uci) {
    if (uci.includes('@')) {
        // Crazyhouse drop like P@e4
        const piece = uci[0];
        const tc = uci.charCodeAt(2) - 97;
        const tr = rows - parseInt(uci.slice(3), 10);
        if (tr >= 0 && tr < rows && tc >= 0 && tc < cols) {
            board[tr][tc] = turn === 'w' ? piece.toUpperCase() : piece.toLowerCase();
            lastMove = { fromR: tr, fromC: tc, toR: tr, toC: tc };
        }
        return;
    }
    const fc = uci.charCodeAt(0) - 97;
    const fr = rows - parseInt(uci[1], 10);
    const tc = uci.charCodeAt(2) - 97;
    const tr = rows - parseInt(uci[3], 10);
    const promo = uci[4];
    const moving = board[fr][fc];
    const captured = board[tr][tc];
    board[fr][fc] = null;

    if (variant === 'atomic' && captured) {
        board[tr][tc] = null;
        for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
                const nr = tr + dr, nc = tc + dc;
                if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
                    const p = board[nr][nc];
                    if (p && p.toLowerCase() !== 'p') board[nr][nc] = null;
                }
            }
        }
    } else {
        board[tr][tc] = promo ? (turn === 'w' ? promo.toUpperCase() : promo.toLowerCase()) : moving;
    }
    lastMove = { fromR: fr, fromC: fc, toR: tr, toC: tc };
}

function render() {
    const el = document.getElementById('board');
    el.style.gridTemplateColumns = `repeat(${cols}, 64px)`;
    el.innerHTML = '';

    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const sq = document.createElement('div');
            sq.className = `sq ${(r + c) % 2 === 0 ? 'light' : 'dark'}`;
            if (variant === 'kingofthehill' && (r === 3 || r === 4) && (c === 3 || c === 4)) {
                sq.classList.add('hill');
            }
            if (selected && selected.r === r && selected.c === c) sq.classList.add('selected');
            if (lastMove && ((lastMove.fromR === r && lastMove.fromC === c) || (lastMove.toR === r && lastMove.toC === c))) {
                sq.classList.add('last');
            }
            const piece = board[r][c];
            if (piece) sq.textContent = GLYPHS[piece] || piece;
            sq.addEventListener('click', () => onSquareClick(r, c));
            el.appendChild(sq);
        }
    }

    const logEl = document.getElementById('moveLog');
    logEl.textContent = moveList.map((m, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ${m}` : ` ${m}\n`)).join('');
    logEl.scrollTop = logEl.scrollHeight;
}

async function requestAIMove() {
    aiBusy = true;
    document.getElementById('statusText').textContent = `Fairy-Stockfish (${variant}) is thinking...`;
    try {
        const skill = parseInt(document.getElementById('skillSelect').value, 10);
        const resp = await fetch(`${baseUrl()}/api/move`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fen: toFEN(), variant, skill, movetime: 700 }),
            signal: AbortSignal.timeout(10000),
        });
        const data = await resp.json();
        if (data.success && data.move) {
            applyUCIMove(data.move);
            moveList.push(data.move);
            turn = 'w';
            document.getElementById('statusText').textContent = `Fairy-Stockfish played ${data.move}. Your turn (White).`;
        } else {
            document.getElementById('statusText').textContent = `Game over or no legal move (${data.error || 'done'}).`;
        }
    } catch (err) {
        document.getElementById('statusText').textContent = `Engine error: ${err.message} (make sure start.bat launched Fairy-Stockfish on :11352)`;
    } finally {
        aiBusy = false;
        render();
    }
}

function onSquareClick(r, c) {
    if (aiBusy || turn !== 'w') return;
    const p = board[r][c];
    if (selected) {
        if (selected.r === r && selected.c === c) {
            selected = null;
            render();
            return;
        }
        if (p && p === p.toUpperCase()) {
            selected = { r, c };
            render();
            return;
        }
        const moving = board[selected.r][selected.c];
        let uci = coordToUCI(selected.r, selected.c) + coordToUCI(r, c);
        if (moving === 'P' && r === 0) uci += 'q';
        applyUCIMove(uci);
        moveList.push(uci);
        selected = null;
        turn = 'b';
        render();
        requestAIMove();
        return;
    }
    if (p && p === p.toUpperCase()) {
        selected = { r, c };
        render();
    }
}

async function checkEngine() {
    try {
        const resp = await fetch(`${baseUrl()}/api/status`, { signal: AbortSignal.timeout(3000) });
        const data = await resp.json();
        document.getElementById('engineBadge').textContent = data.ready
            ? `Engine: ${data.engine} (READY)`
            : 'Engine: Offline';
    } catch {
        document.getElementById('engineBadge').textContent = 'Engine: Offline (:11352)';
    }
}

function startNewGame() {
    variant = document.getElementById('variantSelect').value;
    const cfg = VARIANTS[variant];
    rows = cfg.rows;
    cols = cfg.cols;
    board = parseFEN(cfg.fen);
    turn = 'w';
    selected = null;
    lastMove = null;
    moveList = [];
    aiBusy = false;
    document.getElementById('variantNotes').textContent = cfg.notes;
    document.getElementById('statusText').textContent = `Playing ${variant} vs Fairy-Stockfish 14 LB. White (You) to move.`;
    render();
    checkEngine();
}

document.getElementById('variantSelect').addEventListener('change', startNewGame);
document.getElementById('newGameBtn').addEventListener('click', startNewGame);

startNewGame();
