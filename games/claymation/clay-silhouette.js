// Clay Silhouette Match - 3D stop-motion clay sculpting against target shadows
import * as THREE from 'three';
import { clay, claySet, Clock, boil, eye } from 'claymation';

const PALETTE = ['#d9534f', '#e89b3c', '#e6cf5c', '#4fa86c', '#4c8cd6', '#9b67c9', '#f2e8dc', '#5c4a3e'];

// Target silhouettes defined in normalized stage coords (x in [-2.4..2.4], y in [0..3.4])
const TARGETS = [
    {
        name: '1. Cozy Mushroom',
        draw(ctx, toX, toY, toR) {
            ctx.beginPath();
            ctx.ellipse(toX(0), toY(1.95), toR(1.35), toR(0.85), 0, Math.PI, 0);
            ctx.closePath();
            ctx.fill();
            ctx.fillRect(toX(-0.48), toY(1.95), toR(0.96), toR(1.45));
        },
    },
    {
        name: '2. Clay Snowman',
        draw(ctx, toX, toY, toR) {
            ctx.beginPath(); ctx.arc(toX(0), toY(0.95), toR(0.92), 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(toX(0), toY(2.05), toR(0.68), 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(toX(0), toY(2.85), toR(0.46), 0, Math.PI * 2); ctx.fill();
        },
    },
    {
        name: '3. Sitting Cat',
        draw(ctx, toX, toY, toR) {
            ctx.beginPath(); ctx.ellipse(toX(0), toY(1.1), toR(0.85), toR(0.95), 0, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(toX(0), toY(2.35), toR(0.62), 0, Math.PI * 2); ctx.fill();
            // Ears
            ctx.beginPath(); ctx.moveTo(toX(-0.55), toY(2.65)); ctx.lineTo(toX(-0.32), toY(3.22)); ctx.lineTo(toX(-0.08), toY(2.82)); ctx.fill();
            ctx.beginPath(); ctx.moveTo(toX(0.55), toY(2.65)); ctx.lineTo(toX(0.32), toY(3.22)); ctx.lineTo(toX(0.08), toY(2.82)); ctx.fill();
            // Tail
            ctx.beginPath(); ctx.ellipse(toX(1.12), toY(0.9), toR(0.55), toR(0.24), -0.4, 0, Math.PI * 2); ctx.fill();
        },
    },
    {
        name: '4. Clay Rocket',
        draw(ctx, toX, toY, toR) {
            ctx.beginPath(); ctx.ellipse(toX(0), toY(1.7), toR(0.58), toR(1.25), 0, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.moveTo(toX(-0.58), toY(0.9)); ctx.lineTo(toX(-1.15), toY(0.35)); ctx.lineTo(toX(-0.45), toY(0.45)); ctx.fill();
            ctx.beginPath(); ctx.moveTo(toX(0.58), toY(0.9)); ctx.lineTo(toX(1.15), toY(0.35)); ctx.lineTo(toX(0.45), toY(0.45)); ctx.fill();
        },
    },
    {
        name: '5. Teapot',
        draw(ctx, toX, toY, toR) {
            ctx.beginPath(); ctx.ellipse(toX(0), toY(1.35), toR(1.05), toR(0.88), 0, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(toX(0), toY(2.3), toR(0.28), 0, Math.PI * 2); ctx.fill();
            // Spout & handle
            ctx.beginPath(); ctx.ellipse(toX(1.25), toY(1.6), toR(0.48), toR(0.2), -0.5, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(toX(-1.15), toY(1.4), toR(0.42), 0, Math.PI * 2); ctx.fill();
        },
    },
];

const stageCanvas = document.getElementById('stageCanvas');
const shadowCanvas = document.getElementById('shadowCanvas');
const sctx = shadowCanvas.getContext('2d');

const renderer = new THREE.WebGLRenderer({ canvas: stageCanvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 40);
camera.position.set(0, 2.0, 8.6);
camera.lookAt(0, 1.55, 0);

const set = claySet(scene, { backdrop: '#ebe2d3', floor: '#d6c6b0', light: 'studio', sweep: true, size: 12 });
renderer.toneMappingExposure = set.exposure;

// Sculpture root group (spins when Spin 12fps is enabled)
const sculptGroup = new THREE.Group();
scene.add(sculptGroup);

// Click plane at z = 0
const workPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const raycaster = new THREE.Raycaster();

let targetIdx = 0;
let activeShape = 'ball';
let activeColor = PALETTE[0];
let activeSize = 0.55;
let spinEnabled = false;
let blobs = []; // { mesh, shape, x, y, size }
const clock = new Clock({ fps: 12 });

function resize() {
    const w = stageCanvas.clientWidth || 700;
    const h = stageCanvas.clientHeight || 520;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

function createClayBlob(shape, x, y, size, color) {
    if (shape === 'eye') {
        const g = eye(size * 0.45);
        g.position.set(x, y, 0.45);
        return g;
    }
    let geom;
    if (shape === 'ball') {
        geom = new THREE.SphereGeometry(size, 28, 22);
    } else if (shape === 'oval') {
        geom = new THREE.SphereGeometry(size, 28, 22);
        geom.scale(0.75, 1.35, 0.85);
    } else if (shape === 'wide') {
        geom = new THREE.SphereGeometry(size, 28, 22);
        geom.scale(1.4, 0.72, 0.85);
    } else if (shape === 'cone') {
        geom = new THREE.ConeGeometry(size * 0.75, size * 1.55, 24);
    } else {
        geom = new THREE.CylinderGeometry(size * 0.65, size * 0.72, size * 1.4, 24);
    }
    const mat = clay(color, { detail: 1.1, prints: 0.75, boil: 0.01, shine: 0.22, offset: Math.random() * 10 });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(x, y, (Math.random() - 0.5) * 0.08);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
}

// Compute live silhouette IoU overlap on an offscreen 240x170 bitmap
function evaluateSilhouette() {
    const W = shadowCanvas.width;
    const H = shadowCanvas.height;
    const toX = (wx) => W / 2 + wx * 46;
    const toY = (wy) => H - 12 - wy * 46;
    const toR = (wr) => wr * 46;

    const cTarget = document.createElement('canvas');
    cTarget.width = W; cTarget.height = H;
    const tctx = cTarget.getContext('2d');
    tctx.fillStyle = '#fff';
    TARGETS[targetIdx].draw(tctx, toX, toY, toR);

    const cUser = document.createElement('canvas');
    cUser.width = W; cUser.height = H;
    const uctx = cUser.getContext('2d');
    uctx.fillStyle = '#fff';
    for (const b of blobs) {
        if (b.shape === 'eye') continue;
        uctx.beginPath();
        if (b.shape === 'ball') {
            uctx.arc(toX(b.x), toY(b.y), toR(b.size), 0, Math.PI * 2);
        } else if (b.shape === 'oval') {
            uctx.ellipse(toX(b.x), toY(b.y), toR(b.size * 0.75), toR(b.size * 1.35), 0, 0, Math.PI * 2);
        } else if (b.shape === 'wide') {
            uctx.ellipse(toX(b.x), toY(b.y), toR(b.size * 1.4), toR(b.size * 0.72), 0, 0, Math.PI * 2);
        } else if (b.shape === 'cone') {
            uctx.moveTo(toX(b.x), toY(b.y + b.size * 0.78));
            uctx.lineTo(toX(b.x - b.size * 0.75), toY(b.y - b.size * 0.78));
            uctx.lineTo(toX(b.x + b.size * 0.75), toY(b.y - b.size * 0.78));
            uctx.closePath();
        } else {
            uctx.rect(toX(b.x - b.size * 0.68), toY(b.y + b.size * 0.7), toR(b.size * 1.36), toR(b.size * 1.4));
        }
        uctx.fill();
    }

    const tData = tctx.getImageData(0, 0, W, H).data;
    const uData = uctx.getImageData(0, 0, W, H).data;
    let inter = 0, union = 0;

    sctx.fillStyle = '#171310';
    sctx.fillRect(0, 0, W, H);
    const out = sctx.createImageData(W, H);
    for (let i = 0; i < tData.length; i += 4) {
        const tOn = tData[i] > 128;
        const uOn = uData[i] > 128;
        if (tOn && uOn) {
            inter++; union++;
            out.data[i] = 92; out.data[i + 1] = 220; out.data[i + 2] = 138; out.data[i + 3] = 255; // overlap green
        } else if (tOn) {
            union++;
            out.data[i] = 240; out.data[i + 1] = 190; out.data[i + 2] = 89; out.data[i + 3] = 135; // missing gold
        } else if (uOn) {
            union++;
            out.data[i] = 225; out.data[i + 1] = 86; out.data[i + 2] = 80; out.data[i + 3] = 190; // excess red
        } else {
            out.data[i] = 23; out.data[i + 1] = 19; out.data[i + 2] = 16; out.data[i + 3] = 255;
        }
    }
    sctx.putImageData(out, 0, 0);

    const pct = union > 0 ? Math.round((inter / union) * 100) : 0;
    const medal = pct >= 84 ? 'GOLD!' : pct >= 72 ? 'SILVER!' : pct >= 55 ? 'BRONZE!' : 'Keep sculpting';
    document.getElementById('scoreMeter').textContent = `Match: ${pct}% - ${medal}`;
}

stageCanvas.addEventListener('click', (e) => {
    const rect = stageCanvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(ndc, camera);
    const hit = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(workPlane, hit)) return;
    if (hit.y < 0.08) hit.y = 0.08;

    const mesh = createClayBlob(activeShape, hit.x, hit.y, activeSize, activeColor);
    sculptGroup.add(mesh);
    blobs.push({ mesh, shape: activeShape, x: hit.x, y: hit.y, size: activeSize });
    evaluateSilhouette();
});

// UI wiring
const targetSel = document.getElementById('targetSelect');
TARGETS.forEach((t, i) => {
    const opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = t.name;
    targetSel.appendChild(opt);
});
targetSel.addEventListener('change', (e) => {
    targetIdx = parseInt(e.target.value, 10);
    evaluateSilhouette();
});

const shapeMap = { shapeBall: 'ball', shapeOval: 'oval', shapeWide: 'wide', shapeCone: 'cone', shapeCap: 'cap', shapeEye: 'eye' };
for (const [id, val] of Object.entries(shapeMap)) {
    document.getElementById(id).addEventListener('click', () => {
        activeShape = val;
        Object.keys(shapeMap).forEach(k => document.getElementById(k).classList.toggle('active', k === id));
    });
}

document.getElementById('sizeSlider').addEventListener('input', (e) => {
    activeSize = parseFloat(e.target.value);
    document.getElementById('sizeLabel').textContent = activeSize.toFixed(2);
});

const colorRow = document.getElementById('colorRow');
PALETTE.forEach((hex, idx) => {
    const sw = document.createElement('div');
    sw.className = 'swatch' + (idx === 0 ? ' active' : '');
    sw.style.background = hex;
    sw.addEventListener('click', () => {
        activeColor = hex;
        colorRow.querySelectorAll('.swatch').forEach(el => el.classList.remove('active'));
        sw.classList.add('active');
    });
    colorRow.appendChild(sw);
});

document.getElementById('spinBtn').addEventListener('click', (e) => {
    spinEnabled = !spinEnabled;
    if (!spinEnabled) sculptGroup.rotation.y = 0;
    e.target.textContent = `Spin 12fps: ${spinEnabled ? 'ON' : 'OFF'}`;
});

document.getElementById('undoBtn').addEventListener('click', () => {
    const last = blobs.pop();
    if (last) {
        sculptGroup.remove(last.mesh);
        evaluateSilhouette();
    }
});

document.getElementById('clearBtn').addEventListener('click', () => {
    while (blobs.length) sculptGroup.remove(blobs.pop().mesh);
    evaluateSilhouette();
});

let lastTs = performance.now();
function animate(now) {
    requestAnimationFrame(animate);
    const dt = (now - lastTs) / 1000;
    lastTs = now;
    if (clock.tick(dt)) {
        boil(clock.frame);
        if (spinEnabled) sculptGroup.rotation.y += 0.14;
    }
    renderer.render(scene, camera);
}

evaluateSilhouette();
requestAnimationFrame(animate);
