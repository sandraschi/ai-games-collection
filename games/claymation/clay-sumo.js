// Clay Sumo - 12fps stop-motion clay critter sumo wrestling arena
import * as THREE from 'three';
import { clay, claySet, critter, Clock, boil, squash } from 'claymation';

const RING_R = 4.2;
const canvas = document.getElementById('sumoCanvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 45);
camera.position.set(0, 8.2, 9.4);
camera.lookAt(0, 0.2, 0);

const set = claySet(scene, { backdrop: '#e6d8c3', floor: '#a88c6c', light: 'studio', sweep: true, size: 18 });
renderer.toneMappingExposure = set.exposure;

// Circular clay dohyo mat + rope border
const matMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(RING_R, RING_R + 0.18, 0.3, 40),
    clay('#d9c29c', { detail: 1.0, prints: 0.65, boil: 0.005 })
);
matMesh.position.y = 0.15;
matMesh.receiveShadow = true;
scene.add(matMesh);

const ropeMesh = new THREE.Mesh(
    new THREE.TorusGeometry(RING_R - 0.12, 0.11, 10, 48),
    clay('#c84438', { detail: 1.1, prints: 0.6, boil: 0.006 })
);
ropeMesh.rotation.x = Math.PI / 2;
ropeMesh.position.y = 0.31;
scene.add(ropeMesh);

const clock = new Clock({ fps: 12 });
const keys = new Set();
window.addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (e.code === 'Space') e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

const ARCHETYPES = {
    heavy:    { ears: 'round', tail: 'stub',  coat: '#5c4b40', scale: 1.28, mass: 1.45, accel: 11.5, dash: 7.5 },
    balanced: { ears: 'cat',   tail: 'thin',  coat: '#d9534f', scale: 1.08, mass: 1.05, accel: 14.5, dash: 9.5 },
    nimble:   { ears: 'fox',   tail: 'brush', coat: '#e88b35', scale: 0.94, mass: 0.85, accel: 18.0, dash: 11.5 },
};

let player = null;
let rival = null;
let score = { you: 0, ai: 0 };
let roundOver = false;
let matchOver = false;

function buildFighter(cfg, isAI) {
    const c = critter({
        pose: 'stand',
        ears: cfg.ears,
        tail: cfg.tail,
        colors: { coat: cfg.coat, belly: '#f4ead8', points: '#2c221e', nose: '#1a1614' },
        seed: isAI ? 42 : 11,
        detail: 0.1,
    });
    c.group.scale.setScalar(cfg.scale);
    scene.add(c.group);
    return {
        obj: c.group,
        baseScale: cfg.scale,
        x: isAI ? 1.8 : -1.8,
        z: 0,
        vx: 0,
        vz: 0,
        y: 0.3,
        vy: 0,
        mass: cfg.mass,
        accel: cfg.accel,
        dashPow: cfg.dash,
        radius: 0.65 * cfg.scale,
        dashCd: 0,
        squashAmt: 1.0,
        falling: false,
    };
}

function resetRound() {
    if (player) scene.remove(player.obj);
    if (rival) scene.remove(rival.obj);
    const arch = ARCHETYPES[document.getElementById('fighterSelect').value] || ARCHETYPES.balanced;
    player = buildFighter(arch, false);
    rival = buildFighter({ ears: 'round', tail: 'stub', coat: '#3b73b8', scale: 1.12, mass: 1.1, accel: 13.0, dash: 8.8 }, true);
    roundOver = false;
    updateHud();
}

function resetMatch() {
    score = { you: 0, ai: 0 };
    matchOver = false;
    resetRound();
}

function updateHud(msg) {
    const dashReady = player && player.dashCd <= 0 ? 'READY' : `${player ? player.dashCd.toFixed(1) : '0'}s`;
    document.getElementById('scoreText').textContent = `You ${score.you} - ${score.ai} Clay Rival | Dash: ${dashReady}`;
    if (msg) document.getElementById('statusText').textContent = msg;
}

function stepPhysics(dt) {
    if (roundOver || matchOver) return;

    // Player input
    let ix = 0, iz = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) iz -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) iz += 1;
    const ilen = Math.hypot(ix, iz);
    if (ilen > 0) {
        player.vx += (ix / ilen) * player.accel * dt;
        player.vz += (iz / ilen) * player.accel * dt;
    }
    if (keys.has('Space') && player.dashCd <= 0 && !player.falling) {
        const dx = ilen > 0 ? ix / ilen : (rival.x - player.x) / Math.max(0.1, Math.hypot(rival.x - player.x, rival.z - player.z));
        const dz = ilen > 0 ? iz / ilen : (rival.z - player.z) / Math.max(0.1, Math.hypot(rival.x - player.x, rival.z - player.z));
        player.vx += dx * player.dashPow;
        player.vz += dz * player.dashPow;
        player.dashCd = 1.6;
        player.squashAmt = 0.72;
    }

    // Rival AI: steer toward player while staying inside the ring
    const toPx = player.x - rival.x;
    const toPz = player.z - rival.z;
    const pDist = Math.max(0.01, Math.hypot(toPx, toPz));
    const rDist = Math.hypot(rival.x, rival.z);
    let ax = toPx / pDist;
    let az = toPz / pDist;
    if (rDist > RING_R * 0.72) {
        ax = ax * 0.3 - (rival.x / rDist) * 0.9;
        az = az * 0.3 - (rival.z / rDist) * 0.9;
    }
    const alen = Math.max(0.01, Math.hypot(ax, az));
    rival.vx += (ax / alen) * rival.accel * dt;
    rival.vz += (az / alen) * rival.accel * dt;
    if (pDist < 2.2 && rival.dashCd <= 0 && rDist < RING_R * 0.78) {
        rival.vx += (toPx / pDist) * rival.dashPow * 0.85;
        rival.vz += (toPz / pDist) * rival.dashPow * 0.85;
        rival.dashCd = 2.4;
        rival.squashAmt = 0.74;
    }

    // Integrate + damping
    for (const f of [player, rival]) {
        f.dashCd = Math.max(0, f.dashCd - dt);
        f.squashAmt += (1.0 - f.squashAmt) * Math.min(1, dt * 8);
        f.x += f.vx * dt;
        f.z += f.vz * dt;
        f.vx *= Math.pow(0.16, dt);
        f.vz *= Math.pow(0.16, dt);
        if (Math.hypot(f.x, f.z) > RING_R) {
            f.falling = true;
            f.vy -= 18 * dt;
            f.y += f.vy * dt;
        }
    }

    // Elastic clay body collision
    const dx = rival.x - player.x;
    const dz = rival.z - player.z;
    const dist = Math.hypot(dx, dz);
    const minDist = player.radius + rival.radius;
    if (dist > 0.001 && dist < minDist && !player.falling && !rival.falling) {
        const nx = dx / dist, nz = dz / dist;
        const overlap = minDist - dist;
        player.x -= nx * overlap * 0.5;
        player.z -= nz * overlap * 0.5;
        rival.x += nx * overlap * 0.5;
        rival.z += nz * overlap * 0.5;

        const rvx = rival.vx - player.vx;
        const rvz = rival.vz - player.vz;
        const velAlong = rvx * nx + rvz * nz;
        if (velAlong < 0) {
            const restitution = 1.15;
            const j = -(1 + restitution) * velAlong / (1 / player.mass + 1 / rival.mass);
            player.vx -= (j / player.mass) * nx;
            player.vz -= (j / player.mass) * nz;
            rival.vx += (j / rival.mass) * nx;
            rival.vz += (j / rival.mass) * nz;
            player.squashAmt = 0.7;
            rival.squashAmt = 0.7;
        }
    }

    // Ring-out check
    if (player.y < -1.8 || rival.y < -1.8) {
        roundOver = true;
        if (rival.y < -1.8) {
            score.you += 1;
            updateHud(score.you >= 2 ? 'VICTORY! You are the Clay Sumo Yokozuna!' : 'Ring out! You win the round!');
        } else {
            score.ai += 1;
            updateHud(score.ai >= 2 ? 'DEFEAT! Clay Rival takes the match!' : 'You tumbled off the clay mat!');
        }
        if (score.you >= 2 || score.ai >= 2) {
            matchOver = true;
        } else {
            setTimeout(resetRound, 1400);
        }
    } else {
        updateHud();
    }
}

function syncVisuals() {
    for (const f of [player, rival]) {
        if (!f) continue;
        f.obj.position.set(f.x, f.y, f.z);
        if (Math.hypot(f.vx, f.vz) > 0.25) {
            f.obj.rotation.y = Math.atan2(-f.vz, f.vx);
        }
        f.obj.scale.setScalar(f.baseScale);
        squash(f.obj, f.squashAmt);
    }
}

function resize() {
    const w = canvas.clientWidth || 900;
    const h = canvas.clientHeight || 540;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

document.getElementById('restartBtn').addEventListener('click', resetMatch);
document.getElementById('fighterSelect').addEventListener('change', resetMatch);

let lastTs = performance.now();
function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;
    stepPhysics(dt);
    if (clock.tick(dt)) {
        boil(clock.frame);
        syncVisuals();
    }
    renderer.render(scene, camera);
}

resetMatch();
requestAnimationFrame(animate);
