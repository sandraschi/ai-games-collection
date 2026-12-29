// Claymation Chess - Sculpted 12fps plasticine chess pieces vs Stockfish 17.1 (with local fallback).
import * as THREE from 'three';
import { clay, claySet, lathe, eye, Clock, boil, squash } from 'claymation';
import { Chess } from 'chess.js';

const canvas = document.getElementById('c');
const statusEl = document.getElementById('status');
const subEl = document.getElementById('sub');
const engineBadge = document.getElementById('engineBadge');
const skillSelect = document.getElementById('skillSelect');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 16 / 10, 0.1, 60);

const set = claySet(scene, { backdrop: '#e6d7c4', floor: '#8c6d52', light: 'golden', sweep: true, size: 24 });
renderer.toneMappingExposure = set.exposure;

// Orbit camera state
let camAngle = 0;
let camPitch = 0.72;
let camDist = 11.8;
function updateCamera() {
    const x = Math.sin(camAngle) * Math.cos(camPitch) * camDist;
    const y = Math.sin(camPitch) * camDist + 0.6;
    const z = Math.cos(camAngle) * Math.cos(camPitch) * camDist;
    camera.position.set(x, y, z);
    camera.lookAt(0, 0.35, 0);
}
updateCamera();

// Procedural clay & squishy Web Audio SFX
let soundOn = true;
let audioCtx = null;
function playTone(freqStart, freqEnd, dur = 0.14, type = 'triangle', vol = 0.18) {
    if (!soundOn) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + dur);
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g).connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
}
function sfxPickup() { playTone(210, 340, 0.1, 'sine', 0.16); }
function sfxThud() { playTone(165, 78, 0.14, 'triangle', 0.22); }
function sfxSquishCapture() {
    playTone(320, 72, 0.22, 'sawtooth', 0.16);
    setTimeout(() => playTone(140, 260, 0.11, 'sine', 0.12), 70);
}
function sfxCheck() {
    playTone(440, 415, 0.12, 'triangle', 0.16);
    setTimeout(() => playTone(392, 349, 0.18, 'triangle', 0.18), 110);
}

// Board frame + 64 hand-molded clay tiles
const TILE = 0.92;
const BOARD_OFFSET = 3.5 * TILE;
const boardGroup = new THREE.Group();
scene.add(boardGroup);

const frame = new THREE.Mesh(
    new THREE.BoxGeometry(TILE * 8.6, 0.34, TILE * 8.6),
    clay('#5e412c', { detail: 0.9, prints: 0.65, boil: 0.004 })
);
frame.position.y = 0.17;
frame.receiveShadow = true;
frame.castShadow = true;
boardGroup.add(frame);

const squareMeshes = new Map();
const legalMarkers = [];
const lightTileMat = clay('#e8dbc2', { detail: 0.75, prints: 0.45, boil: 0.003 });
const darkTileMat = clay('#7d5a42', { detail: 0.85, prints: 0.5, boil: 0.003, offset: 3.1 });
const selectTileMat = clay('#f2c85b', { detail: 0.7, prints: 0.4, boil: 0.006 });

const FILES = 'abcdefgh';
function squareToWorld(sq) {
    const file = FILES.indexOf(sq[0]);
    const rank = parseInt(sq[1], 10) - 1;
    return new THREE.Vector3(file * TILE - BOARD_OFFSET, 0.38, (7 - rank) * TILE - BOARD_OFFSET);
}

for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
        const sq = FILES[f] + (r + 1);
        const isLight = (r + f) % 2 === 1;
        const tile = new THREE.Mesh(
            new THREE.BoxGeometry(TILE * 0.96, 0.08, TILE * 0.96),
            isLight ? lightTileMat : darkTileMat
        );
        const pos = squareToWorld(sq);
        tile.position.set(pos.x, 0.34, pos.z);
        tile.receiveShadow = true;
        tile.userData = { square: sq, isLight };
        boardGroup.add(tile);
        squareMeshes.set(sq, tile);
    }
}

// Sculpted plasticine chess piece factory (cream stoneware vs terracotta espresso)
const whiteClay = clay('#f2e6d0', { detail: 0.95, prints: 0.7, boil: 0.008, shine: 0.2 });
const blackClay = clay('#4a2d24', { detail: 0.95, prints: 0.7, boil: 0.008, shine: 0.25, offset: 5.5 });
const accentGold = clay('#e2a648', { detail: 0.8, prints: 0.5, boil: 0.007 });

function buildClayPiece(type, color) {
    const g = new THREE.Group();
    const mat = color === 'w' ? whiteClay : blackClay;

    if (type === 'p') {
        const body = lathe([[0, 0], [0.27, 0.04], [0.22, 0.14], [0.14, 0.42], [0.19, 0.54], [0.12, 0.68], [0, 0.72]], mat, { segs: 16 });
        body.castShadow = true;
        g.add(body);
    } else if (type === 'r') {
        const body = lathe([[0, 0], [0.3, 0.05], [0.24, 0.18], [0.2, 0.65], [0.26, 0.72], [0.26, 0.88], [0.16, 0.88], [0, 0.82]], mat, { segs: 16 });
        body.castShadow = true;
        g.add(body);
        for (let i = 0; i < 4; i++) {
            const ang = (i * Math.PI) / 2;
            const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), mat);
            merlon.position.set(Math.cos(ang) * 0.18, 0.91, Math.sin(ang) * 0.18);
            merlon.castShadow = true;
            g.add(merlon);
        }
    } else if (type === 'n') {
        const base = lathe([[0, 0], [0.3, 0.05], [0.24, 0.18], [0.19, 0.46], [0, 0.5]], mat, { segs: 14 });
        base.castShadow = true;
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.44, 14), mat);
        neck.position.set(0, 0.58, 0.04);
        neck.rotation.x = 0.28;
        neck.castShadow = true;
        const snout = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 12), mat);
        snout.scale.set(0.85, 0.78, 1.35);
        snout.position.set(0, 0.78, -0.14);
        snout.castShadow = true;
        const earL = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 8), mat);
        earL.position.set(-0.08, 0.96, 0.02);
        const earR = earL.clone();
        earR.position.x = 0.08;
        const eL = eye(0.045);
        const eR = eye(0.045);
        eL.position.set(-0.12, 0.82, -0.16);
        eR.position.set(0.12, 0.82, -0.16);
        g.add(base, neck, snout, earL, earR, eL, eR);
        if (color === 'b') g.rotation.y = Math.PI;
    } else if (type === 'b') {
        const body = lathe([[0, 0], [0.29, 0.05], [0.22, 0.18], [0.14, 0.58], [0.22, 0.74], [0.14, 0.96], [0, 1.05]], mat, { segs: 16 });
        body.castShadow = true;
        const finial = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), accentGold);
        finial.position.y = 1.07;
        g.add(body, finial);
    } else if (type === 'q') {
        const body = lathe([[0, 0], [0.32, 0.05], [0.24, 0.2], [0.15, 0.68], [0.26, 0.92], [0.22, 1.08], [0, 1.12]], mat, { segs: 18 });
        body.castShadow = true;
        const crown = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.045, 8, 18), accentGold);
        crown.rotation.x = Math.PI / 2;
        crown.position.y = 1.06;
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), accentGold);
        orb.position.y = 1.18;
        g.add(body, crown, orb);
    } else if (type === 'k') {
        const body = lathe([[0, 0], [0.34, 0.05], [0.26, 0.22], [0.17, 0.74], [0.28, 0.98], [0.24, 1.16], [0, 1.2]], mat, { segs: 18 });
        body.castShadow = true;
        const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.08), accentGold);
        crossV.position.y = 1.32;
        const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.08), accentGold);
        crossH.position.y = 1.34;
        g.add(body, crossV, crossH);
    }
    return g;
}

// Game & animation state
const chess = new Chess();
const pieceMeshes = new Map(); // sq -> { group, type, color }
const animations = []; // { kind: 'hop'|'squish', group, from, to, t, dur, onDone }
const graveyard = [];
let selectedSq = null;
let aiThinking = false;
let stockfishUrl = null;

function clearLegalMarkers() {
    while (legalMarkers.length) {
        const m = legalMarkers.pop();
        boardGroup.remove(m);
    }
    for (const [sq, tile] of squareMeshes.entries()) {
        tile.material = tile.userData.isLight ? lightTileMat : darkTileMat;
    }
}

function showLegalMoves(sq) {
    clearLegalMarkers();
    const tile = squareMeshes.get(sq);
    if (tile) tile.material = selectTileMat;
    const moves = chess.moves({ square: sq, verbose: true });
    for (const mv of moves) {
        const pos = squareToWorld(mv.to);
        const ring = new THREE.Mesh(
            new THREE.TorusGeometry(mv.captured ? 0.36 : 0.16, 0.045, 8, 20),
            clay(mv.captured ? '#e05848' : '#7ac768', { detail: 0.6 })
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.set(pos.x, 0.4, pos.z);
        ring.userData = { square: mv.to };
        boardGroup.add(ring);
        legalMarkers.push(ring);
    }
}

function syncBoardInstant() {
    for (const p of pieceMeshes.values()) boardGroup.remove(p.group);
    pieceMeshes.clear();
    while (graveyard.length) boardGroup.remove(graveyard.pop());
    animations.length = 0;

    const board = chess.board();
    for (let r = 0; r < 8; r++) {
        for (let f = 0; f < 8; f++) {
            const cell = board[r][f];
            if (!cell) continue;
            const sq = FILES[f] + (8 - r);
            const group = buildClayPiece(cell.type, cell.color);
            const pos = squareToWorld(sq);
            group.position.copy(pos);
            group.userData = { square: sq };
            boardGroup.add(group);
            pieceMeshes.set(sq, { group, type: cell.type, color: cell.color });
        }
    }
    updateStatus();
}

function animateMove(mv) {
    const moving = pieceMeshes.get(mv.from);
    if (!moving) {
        syncBoardInstant();
        return;
    }
    pieceMeshes.delete(mv.from);

    // Capture pancake-squish!
    const capSq = mv.flags.includes('e') ? mv.to[0] + mv.from[1] : mv.to;
    const victim = pieceMeshes.get(capSq);
    if (victim) {
        pieceMeshes.delete(capSq);
        sfxSquishCapture();
        const side = victim.color === 'w' ? -1 : 1;
        const idx = graveyard.length;
        const gravePos = new THREE.Vector3(side * (BOARD_OFFSET + 1.05 + (idx % 2) * 0.6), 0.16, -2.8 + (idx % 8) * 0.72);
        graveyard.push(victim.group);
        animations.push({
            kind: 'squish',
            group: victim.group,
            from: victim.group.position.clone(),
            to: gravePos,
            t: 0,
            dur: 0.48,
        });
    } else {
        sfxThud();
    }

    // Promotion rebuilds the piece as a clay Queen
    if (mv.promotion) {
        boardGroup.remove(moving.group);
        moving.group = buildClayPiece(mv.promotion, moving.color);
        moving.type = mv.promotion;
        moving.group.position.copy(squareToWorld(mv.from));
        boardGroup.add(moving.group);
    }

    moving.group.userData = { square: mv.to };
    pieceMeshes.set(mv.to, moving);
    animations.push({
        kind: 'hop',
        group: moving.group,
        from: moving.group.position.clone(),
        to: squareToWorld(mv.to),
        t: 0,
        dur: 0.34,
    });

    // Castling: hop the rook too!
    if (mv.flags.includes('k') || mv.flags.includes('q')) {
        const rank = mv.from[1];
        const rFrom = mv.flags.includes('k') ? `h${rank}` : `a${rank}`;
        const rTo = mv.flags.includes('k') ? `f${rank}` : `d${rank}`;
        const rook = pieceMeshes.get(rFrom);
        if (rook) {
            pieceMeshes.delete(rFrom);
            rook.group.userData = { square: rTo };
            pieceMeshes.set(rTo, rook);
            animations.push({
                kind: 'hop',
                group: rook.group,
                from: rook.group.position.clone(),
                to: squareToWorld(rTo),
                t: 0,
                dur: 0.38,
            });
        }
    }
    if (chess.inCheck()) sfxCheck();
    updateStatus();
}

function updateStatus() {
    if (chess.isCheckmate()) {
        const winner = chess.turn() === 'w' ? 'Black (Clay Stockfish)' : 'White (You)';
        statusEl.textContent = `CHECKMATE! ${winner} wins!`;
        subEl.textContent = 'The defeated clay King has been flattened. Click New Game to play again.';
    } else if (chess.isDraw()) {
        statusEl.textContent = 'Draw! (Stalemate / Repetition / Insufficient Material)';
        subEl.textContent = 'Click New Game to play again.';
    } else if (aiThinking) {
        statusEl.textContent = 'Black is molding a reply...';
        subEl.textContent = stockfishUrl ? 'Stockfish 17.1 thinking...' : 'Local clay AI thinking...';
    } else {
        const side = chess.turn() === 'w' ? 'White' : 'Black';
        statusEl.textContent = `${side} to move${chess.inCheck() ? ' - CHECK!' : ''}`;
        subEl.textContent = 'Click a piece then a green/red clay ring. Drag empty space to orbit.';
    }
}

// Stockfish detection + fallback alpha-beta AI
async function probeStockfish() {
    const candidates = [];
    if (window.apiConfig && window.apiConfig.stockfishUrl) candidates.push(window.apiConfig.stockfishUrl);
    candidates.push('http://127.0.0.1:11211');
    for (const url of candidates) {
        try {
            const r = await fetch(`${url}/api/status`, { signal: AbortSignal.timeout(1800) });
            if (r.ok) {
                stockfishUrl = url;
                engineBadge.textContent = 'Stockfish 17.1 LIVE';
                engineBadge.className = 'badge';
                return;
            }
        } catch { /* try next */ }
    }
    engineBadge.textContent = 'Built-in Clay AI';
    engineBadge.className = 'badge fallback';
}

const VALS = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
function evalBoard(c) {
    let score = 0;
    for (const row of c.board()) {
        for (const cell of row) {
            if (!cell) continue;
            const v = VALS[cell.type] || 0;
            score += cell.color === 'b' ? v : -v;
        }
    }
    return score;
}
function pickFallbackMove() {
    const moves = chess.moves({ verbose: true });
    if (!moves.length) return null;
    let best = moves[0];
    let bestScore = -Infinity;
    for (const m of moves) {
        chess.move(m);
        let worstReply = Infinity;
        const replies = chess.moves({ verbose: true });
        if (!replies.length) {
            worstReply = chess.isCheckmate() ? 99999 : 0;
        } else {
            for (const r of replies.slice(0, 18)) {
                chess.move(r);
                worstReply = Math.min(worstReply, evalBoard(chess));
                chess.undo();
            }
        }
        chess.undo();
        const jitter = Math.random() * 14;
        if (worstReply + jitter > bestScore) {
            bestScore = worstReply + jitter;
            best = m;
        }
    }
    return best;
}

async function triggerAI() {
    if (chess.isGameOver() || chess.turn() !== 'b') return;
    aiThinking = true;
    updateStatus();
    let moveObj = null;

    if (stockfishUrl) {
        try {
            const skill = parseInt(skillSelect.value, 10) || 6;
            const r = await fetch(`${stockfishUrl}/api/move`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ fen: chess.fen(), skill, movetime: 650 }),
                signal: AbortSignal.timeout(6000),
            });
            if (r.ok) {
                const data = await r.json();
                const uci = data.move || data.bestmove;
                if (uci && uci.length >= 4) {
                    moveObj = chess.move({
                        from: uci.slice(0, 2),
                        to: uci.slice(2, 4),
                        promotion: uci[4] || 'q',
                    });
                }
            }
        } catch { /* fallback below */ }
    }

    if (!moveObj) {
        const picked = pickFallbackMove();
        if (picked) moveObj = chess.move(picked);
    }

    aiThinking = false;
    if (moveObj) animateMove(moveObj);
    else updateStatus();
}

// Mouse picking + camera orbit
const raycaster = new THREE.Raycaster();
let dragging = false;
let dragMoved = false;
let lastX = 0;
let lastY = 0;

canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    dragMoved = false;
    lastX = e.clientX;
    lastY = e.clientY;
});
window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    if (Math.hypot(dx, dy) > 4) dragMoved = true;
    if (dragMoved) {
        camAngle -= dx * 0.008;
        camPitch = Math.max(0.32, Math.min(1.38, camPitch + dy * 0.006));
        updateCamera();
    }
    lastX = e.clientX;
    lastY = e.clientY;
});
window.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    if (dragMoved || aiThinking || chess.isGameOver() || chess.turn() !== 'w') return;

    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(ndc, camera);

    const targets = [...squareMeshes.values(), ...legalMarkers];
    for (const p of pieceMeshes.values()) targets.push(p.group);
    const hits = raycaster.intersectObjects(targets, true);
    if (!hits.length) {
        selectedSq = null;
        clearLegalMarkers();
        return;
    }

    let obj = hits[0].object;
    while (obj && !obj.userData?.square) obj = obj.parent;
    const sq = obj?.userData?.square;
    if (!sq) return;

    if (selectedSq) {
        try {
            const mv = chess.move({ from: selectedSq, to: sq, promotion: 'q' });
            if (mv) {
                selectedSq = null;
                clearLegalMarkers();
                animateMove(mv);
                setTimeout(triggerAI, 420);
                return;
            }
        } catch { /* not a legal destination */ }
    }

    const piece = chess.get(sq);
    if (piece && piece.color === 'w') {
        selectedSq = sq;
        sfxPickup();
        showLegalMarkers(sq);
    } else {
        selectedSq = null;
        clearLegalMarkers();
    }
});

canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    camDist = Math.max(7.5, Math.min(18, camDist + e.deltaY * 0.008));
    updateCamera();
}, { passive: false });

document.getElementById('btnFlip').addEventListener('click', () => {
    camAngle += Math.PI;
    updateCamera();
});
document.getElementById('btnSound').addEventListener('click', (e) => {
    soundOn = !soundOn;
    e.target.textContent = `Sound: ${soundOn ? 'ON' : 'OFF'}`;
});
document.getElementById('btnUndo').addEventListener('click', () => {
    if (aiThinking) return;
    chess.undo();
    chess.undo();
    selectedSq = null;
    clearLegalMarkers();
    syncBoardInstant();
});
document.getElementById('btnNew').addEventListener('click', () => {
    if (aiThinking) return;
    chess.reset();
    selectedSq = null;
    clearLegalMarkers();
    syncBoardInstant();
});

function resize() {
    const w = canvas.clientWidth || 960;
    const h = canvas.clientHeight || 600;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

// Main 12fps clay boil + smooth animation loop
const clock = new Clock({ fps: 12 });
let lastTs = performance.now();
function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;

    // Update active hop & pancake-squish animations
    for (let i = animations.length - 1; i >= 0; i--) {
        const a = animations[i];
        a.t += dt;
        const u = Math.min(1, a.t / a.dur);
        if (a.kind === 'hop') {
            a.group.position.lerpVectors(a.from, a.to, u);
            const arc = Math.sin(u * Math.PI) * 1.1;
            a.group.position.y = a.from.y + arc;
            a.group.scale.setScalar(1.0);
            const sq = u < 0.85 ? 1.0 + (arc - 0.3) * 0.22 : 1.0 - Math.sin(((u - 0.85) / 0.15) * Math.PI) * 0.24;
            squash(a.group, sq);
        } else if (a.kind === 'squish') {
            a.group.scale.setScalar(1.0);
            if (u < 0.38) {
                squash(a.group, 1.0 - (u / 0.38) * 0.82);
            } else {
                squash(a.group, 0.18);
                a.group.position.lerpVectors(a.from, a.to, (u - 0.38) / 0.62);
            }
        }
        if (u >= 1) {
            if (a.kind === 'hop') {
                a.group.position.copy(a.to);
                a.group.scale.setScalar(1.0);
            }
            animations.splice(i, 1);
        }
    }

    // Selected piece playful hover + King shiver in check / flatten in checkmate
    for (const [sq, p] of pieceMeshes.entries()) {
        if (animations.some((a) => a.group === p.group)) continue;
        if (sq === selectedSq) {
            p.group.position.y = 0.56 + Math.sin(now * 0.009) * 0.08;
            p.group.scale.setScalar(1.0);
            squash(p.group, 1.08 + Math.sin(now * 0.012) * 0.06);
        } else if (p.type === 'k' && p.color === chess.turn() && chess.isCheckmate()) {
            p.group.rotation.z = Math.PI * 0.45;
            p.group.scale.setScalar(1.0);
            squash(p.group, 0.38);
        } else if (p.type === 'k' && p.color === chess.turn() && chess.inCheck()) {
            const base = squareToWorld(sq);
            p.group.position.x = base.x + Math.sin(now * 0.045) * 0.04;
            p.group.position.y = base.y;
        } else {
            const base = squareToWorld(sq);
            p.group.position.copy(base);
            p.group.rotation.z = 0;
            p.group.scale.setScalar(1.0);
        }
    }

    if (clock.tick(dt)) {
        boil(clock.frame);
    }
    renderer.render(scene, camera);
}

resize();
syncBoardInstant();
probeStockfish();
requestAnimationFrame(loop);
