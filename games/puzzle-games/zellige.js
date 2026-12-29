// Zellige Tile Weaver - Moorish geometric edge-matching courtyard tiling puzzle

const GRID = 6;
const CELL = 90;
const EDGE_TYPES = ['W', 'V', 'T', 'G']; // Water, Vine, Terracotta, Gold
const EDGE_COLORS = {
    W: '#2e9be0',
    V: '#29b874',
    T: '#d97834',
    G: '#f0c45d',
};

const boardCanvas = document.getElementById('boardCanvas');
const bctx = boardCanvas.getContext('2d');
const prevCanvas = document.getElementById('previewCanvas');
const pctx = prevCanvas.getContext('2d');

let board = null; // 6x6 of { edges: [N, E, S, W] } or null
let currentTile = null;
let deckLeft = 35;
let score = 0;
let hoverCell = null;

function randomTile() {
    // Bias toward 2-color or 3-color harmonious tiles so matches feel rewarding
    const palette = [...EDGE_TYPES].sort(() => Math.random() - 0.5).slice(0, Math.random() < 0.55 ? 2 : 3);
    const edges = Array.from({ length: 4 }, () => palette[Math.floor(Math.random() * palette.length)]);
    return { edges };
}

function rotateTile(tile) {
    const [n, e, s, w] = tile.edges;
    tile.edges = [w, n, e, s];
}

function checkPlacement(r, c, tile) {
    if (board[r][c] !== null) return { ok: false, matches: 0 };
    const neighbors = [
        [r - 1, c, 0, 2], // N touches neighbor S
        [r, c + 1, 1, 3], // E touches neighbor W
        [r + 1, c, 2, 0], // S touches neighbor N
        [r, c - 1, 3, 1], // W touches neighbor E
    ];
    let touches = 0;
    let matches = 0;
    for (const [nr, nc, myIdx, oppIdx] of neighbors) {
        if (nr < 0 || nr >= GRID || nc < 0 || nc >= GRID) continue;
        const nb = board[nr][nc];
        if (nb) {
            touches++;
            if (nb.edges[oppIdx] === tile.edges[myIdx]) {
                matches++;
            } else {
                return { ok: false, matches: 0 };
            }
        }
    }
    return { ok: touches > 0, matches };
}

function drawTile(ctx, x, y, size, tile, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    const cx = x + size / 2;
    const cy = y + size / 2;

    // Cream ceramic base
    ctx.fillStyle = '#f3eadb';
    ctx.fillRect(x + 2, y + 2, size - 4, size - 4);

    // Four directional geometric petals (N, E, S, W)
    const tris = [
        [[x + 4, y + 4], [x + size - 4, y + 4], [cx, cy]],
        [[x + size - 4, y + 4], [x + size - 4, y + size - 4], [cx, cy]],
        [[x + size - 4, y + size - 4], [x + 4, y + size - 4], [cx, cy]],
        [[x + 4, y + size - 4], [x + 4, y + 4], [cx, cy]],
    ];
    for (let i = 0; i < 4; i++) {
        const col = EDGE_COLORS[tile.edges[i]];
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(tris[i][0][0], tris[i][0][1]);
        ctx.lineTo(tris[i][1][0], tris[i][1][1]);
        ctx.lineTo(tris[i][2][0], tris[i][2][1]);
        ctx.closePath();
        ctx.fill();

        // Inner filigree arc
        ctx.strokeStyle = 'rgba(255, 250, 240, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
    }

    // Central 8-point Moorish star medallion
    ctx.fillStyle = '#1f293a';
    ctx.strokeStyle = '#f0c45d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const rOut = size * 0.21;
    const rIn = size * 0.11;
    for (let i = 0; i < 16; i++) {
        const ang = (Math.PI / 8) * i;
        const rad = i % 2 === 0 ? rOut : rIn;
        const px = cx + rad * Math.cos(ang);
        const py = cy + rad * Math.sin(ang);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
}

function render() {
    bctx.clearRect(0, 0, boardCanvas.width, boardCanvas.height);
    bctx.fillStyle = '#251f19';
    bctx.fillRect(0, 0, boardCanvas.width, boardCanvas.height);

    let anyLegal = false;
    for (let r = 0; r < GRID; r++) {
        for (let c = 0; c < GRID; c++) {
            const x = c * CELL;
            const y = r * CELL;
            bctx.strokeStyle = 'rgba(234, 185, 92, 0.18)';
            bctx.lineWidth = 1;
            bctx.strokeRect(x, y, CELL, CELL);

            if (board[r][c]) {
                drawTile(bctx, x, y, CELL, board[r][c], 1);
            } else if (currentTile) {
                const chk = checkPlacement(r, c, currentTile);
                if (chk.ok) {
                    anyLegal = true;
                    bctx.fillStyle = 'rgba(234, 185, 92, 0.14)';
                    bctx.fillRect(x + 3, y + 3, CELL - 6, CELL - 6);
                    bctx.strokeStyle = 'rgba(234, 185, 92, 0.65)';
                    bctx.lineWidth = 2;
                    bctx.strokeRect(x + 4, y + 4, CELL - 8, CELL - 8);
                    if (hoverCell && hoverCell.r === r && hoverCell.c === c) {
                        drawTile(bctx, x, y, CELL, currentTile, 0.72);
                    }
                }
            }
        }
    }

    // Preview canvas
    pctx.clearRect(0, 0, prevCanvas.width, prevCanvas.height);
    pctx.fillStyle = '#1b1713';
    pctx.fillRect(0, 0, prevCanvas.width, prevCanvas.height);
    if (currentTile) {
        drawTile(pctx, 10, 10, 100, currentTile, 1);
    }

    document.getElementById('scoreText').textContent = `Score: ${score} | Tiles Left: ${deckLeft}`;
    const statusEl = document.getElementById('statusText');
    if (!currentTile) {
        statusEl.textContent = `Courtyard complete! Final Score: ${score}. Click New Courtyard to weave again.`;
    } else if (!anyLegal) {
        statusEl.textContent = 'No match at this angle - press R to rotate, or click Discard Tile.';
    } else {
        statusEl.textContent = 'Click a golden courtyard slot to weave your tile (R or right-click to rotate).';
    }
}

function startNewGame() {
    board = Array.from({ length: GRID }, () => Array(GRID).fill(null));
    // Place central fountain starter tile
    board[2][2] = { edges: ['W', 'V', 'T', 'G'] };
    deckLeft = GRID * GRID - 1;
    score = 0;
    currentTile = randomTile();
    render();
}

boardCanvas.addEventListener('mousemove', (e) => {
    const rect = boardCanvas.getBoundingClientRect();
    const c = Math.floor(((e.clientX - rect.left) * (boardCanvas.width / rect.width)) / CELL);
    const r = Math.floor(((e.clientY - rect.top) * (boardCanvas.height / rect.height)) / CELL);
    hoverCell = (r >= 0 && r < GRID && c >= 0 && c < GRID) ? { r, c } : null;
    render();
});

boardCanvas.addEventListener('click', (e) => {
    if (!currentTile) return;
    const rect = boardCanvas.getBoundingClientRect();
    const c = Math.floor(((e.clientX - rect.left) * (boardCanvas.width / rect.width)) / CELL);
    const r = Math.floor(((e.clientY - rect.top) * (boardCanvas.height / rect.height)) / CELL);
    if (r < 0 || r >= GRID || c < 0 || c >= GRID) return;
    const chk = checkPlacement(r, c, currentTile);
    if (!chk.ok) return;

    board[r][c] = { edges: [...currentTile.edges] };
    const mult = [0, 1, 2, 3, 5][chk.matches] || 1;
    score += chk.matches * 10 * mult;
    deckLeft -= 1;
    currentTile = deckLeft > 0 ? randomTile() : null;
    render();
});

boardCanvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (currentTile) { rotateTile(currentTile); render(); }
});

window.addEventListener('keydown', (e) => {
    if ((e.key === 'r' || e.key === 'R') && currentTile) {
        rotateTile(currentTile);
        render();
    }
});

document.getElementById('rotateBtn').addEventListener('click', () => {
    if (currentTile) { rotateTile(currentTile); render(); }
});
document.getElementById('skipBtn').addEventListener('click', () => {
    if (!currentTile) return;
    score = Math.max(0, score - 5);
    deckLeft -= 1;
    currentTile = deckLeft > 0 ? randomTile() : null;
    render();
});
document.getElementById('newGameBtn').addEventListener('click', startNewGame);

startNewGame();
