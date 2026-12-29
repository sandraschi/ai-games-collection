// Stop-Motion Director - 6-keyframe claymation studio with onion-skinning, 12fps playback, and brief scoring
import * as THREE from 'three';
import { clay, claySet, critter, Clock, boil, squash } from 'claymation';

const BRIEFS = [
    {
        name: '1. The Big Leap',
        desc: 'Start on the left (X <= -1.5), leap high over the central log (Y >= 1.2 mid-reel), and land on the right (X >= 1.5) with a squash!',
        score(frames) {
            let pts = 0;
            const notes = [];
            if (frames[0].x <= -1.4) { pts += 25; notes.push('+25 clean left start'); }
            const peakY = Math.max(...frames.map(f => f.y));
            if (peakY >= 1.1) { pts += 30; notes.push(`+30 high arc (Y=${peakY.toFixed(1)})`); }
            if (frames[5].x >= 1.4 && frames[5].y <= 0.2) { pts += 25; notes.push('+25 landed on right'); }
            const hasSquash = frames.some(f => f.sq <= 0.85) || frames.some(f => f.sq >= 1.18);
            if (hasSquash) { pts += 20; notes.push('+20 expressive squash & stretch!'); }
            return { pts, notes };
        },
    },
    {
        name: '2. Pirouette & Bow',
        desc: 'Spin your clay critter at least 180 degrees across the reel and finish with a polite head-tilt bow!',
        score(frames) {
            let pts = 0;
            const notes = [];
            const minR = Math.min(...frames.map(f => f.rot));
            const maxR = Math.max(...frames.map(f => f.rot));
            if (maxR - minR >= 160) { pts += 50; notes.push(`+50 full spin (${maxR - minR} deg)`); }
            else if (maxR - minR >= 80) { pts += 25; notes.push('+25 partial turn'); }
            if (Math.abs(frames[5].head) >= 20) { pts += 30; notes.push('+30 charming final bow'); }
            if (frames.some(f => f.sq !== 1.0)) { pts += 20; notes.push('+20 lively squash'); }
            return { pts, notes };
        },
    },
    {
        name: '3. Trampoline Bounce',
        desc: 'Create two distinct bounces (up, down-squash, up again) in 6 keyframes!',
        score(frames) {
            let pts = 0;
            const notes = [];
            const highs = frames.filter(f => f.y >= 0.9).length;
            const lows = frames.filter(f => f.y <= 0.2 && f.sq <= 0.85).length;
            if (highs >= 2) { pts += 45; notes.push(`+45 ${highs} airborne frames`); }
            if (lows >= 1) { pts += 35; notes.push('+35 juicy contact squash'); }
            if (frames.some(f => f.sq >= 1.15)) { pts += 20; notes.push('+20 mid-air stretch'); }
            return { pts, notes };
        },
    },
];

const canvas = document.getElementById('stageCanvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
camera.position.set(0, 2.3, 8.8);
camera.lookAt(0, 0.9, 0);

const set = claySet(scene, { backdrop: '#eadfce', floor: '#c9b69a', light: 'golden', sweep: true, size: 14 });
renderer.toneMappingExposure = set.exposure;

// Central clay log prop
const logMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.32, 1.5, 18),
    clay('#6d4c37', { detail: 1.2, prints: 0.7, boil: 0.006 })
);
logMesh.rotation.x = Math.PI / 2;
logMesh.position.set(0, 0.28, 0);
logMesh.castShadow = true;
logMesh.receiveShadow = true;
scene.add(logMesh);

// Hero claymation critter (sculpted fox!)
const hero = critter({
    pose: 'stand',
    ears: 'fox',
    tail: 'brush',
    colors: { coat: '#d96b38', belly: '#f4e8d4', points: '#3b2b23', nose: '#1f1a18' },
    seed: 7,
    detail: 0.09,
});
hero.group.scale.setScalar(1.35);
scene.add(hero.group);

// Onion-skin ghost showing previous keyframe
const ghostMat = new THREE.MeshBasicMaterial({ color: '#f0be59', transparent: true, opacity: 0.25, wireframe: true });
const ghostMarker = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), ghostMat);
scene.add(ghostMarker);

let briefIdx = 0;
let currentFrame = 0;
let playing = false;
let playTime = 0;
const clock = new Clock({ fps: 12 });

function makeDefaultReel() {
    return Array.from({ length: 6 }, (_, i) => ({
        x: -2.0 + i * 0.8,
        y: 0,
        rot: 0,
        sq: 1.0,
        head: 0,
    }));
}
let frames = makeDefaultReel();

function resize() {
    const w = canvas.clientWidth || 700;
    const h = canvas.clientHeight || 460;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

function applyPose(pose) {
    hero.group.position.set(pose.x, pose.y + 0.05, 0);
    hero.group.rotation.y = THREE.MathUtils.degToRad(pose.rot);
    hero.group.scale.setScalar(1.35);
    squash(hero.group, pose.sq);
    hero.head.rotation.z = THREE.MathUtils.degToRad(pose.head);
}

function syncSlidersFromFrame() {
    const f = frames[currentFrame];
    document.getElementById('xSlider').value = f.x;
    document.getElementById('ySlider').value = f.y;
    document.getElementById('rotSlider').value = f.rot;
    document.getElementById('sqSlider').value = f.sq;
    document.getElementById('headSlider').value = f.head;

    document.getElementById('xVal').textContent = f.x.toFixed(1);
    document.getElementById('yVal').textContent = f.y.toFixed(1);
    document.getElementById('rotVal').textContent = String(f.rot);
    document.getElementById('sqVal').textContent = f.sq.toFixed(2);
    document.getElementById('headVal').textContent = String(f.head);

    document.getElementById('frameBadge').textContent = playing
        ? 'Playing 12fps Stop-Motion Reel...'
        : `Keyframe ${currentFrame + 1} / 6 (Onion Skin ON)`;

    applyPose(f);
    if (currentFrame > 0 && !playing) {
        const prev = frames[currentFrame - 1];
        ghostMarker.visible = true;
        ghostMarker.position.set(prev.x, prev.y + 0.55, 0);
    } else {
        ghostMarker.visible = false;
    }

    document.querySelectorAll('.frame-btn').forEach((btn, idx) => {
        btn.classList.toggle('active', idx === currentFrame);
    });
}

// Build 6-frame timeline buttons
const timelineEl = document.getElementById('timeline');
for (let i = 0; i < 6; i++) {
    const btn = document.createElement('button');
    btn.className = 'frame-btn';
    btn.textContent = `Frame ${i + 1}`;
    btn.addEventListener('click', () => {
        playing = false;
        document.getElementById('playBtn').textContent = 'Play 12fps Film';
        currentFrame = i;
        syncSlidersFromFrame();
    });
    timelineEl.appendChild(btn);
}

const bindSlider = (id, key, parseFn) => {
    document.getElementById(id).addEventListener('input', (e) => {
        if (playing) return;
        frames[currentFrame][key] = parseFn(e.target.value);
        syncSlidersFromFrame();
    });
};
bindSlider('xSlider', 'x', parseFloat);
bindSlider('ySlider', 'y', parseFloat);
bindSlider('rotSlider', 'rot', v => parseInt(v, 10));
bindSlider('sqSlider', 'sq', parseFloat);
bindSlider('headSlider', 'head', v => parseInt(v, 10));

const briefSel = document.getElementById('briefSelect');
BRIEFS.forEach((b, i) => {
    const opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = b.name;
    briefSel.appendChild(opt);
});
briefSel.addEventListener('change', (e) => {
    briefIdx = parseInt(e.target.value, 10);
    document.getElementById('briefText').textContent = `Brief: ${BRIEFS[briefIdx].desc}`;
});

document.getElementById('playBtn').addEventListener('click', (e) => {
    playing = !playing;
    playTime = 0;
    ghostMarker.visible = false;
    e.target.textContent = playing ? 'Stop Film' : 'Play 12fps Film';
    if (!playing) syncSlidersFromFrame();
});

document.getElementById('scoreBtn').addEventListener('click', () => {
    const res = BRIEFS[briefIdx].score(frames);
    const stars = res.pts >= 85 ? '3 STARS - AARDMAN GRADE!' : res.pts >= 55 ? '2 STARS - GREAT TAKE!' : '1 STAR - NEEDS MORE ARC/SQUASH';
    document.getElementById('scoreBox').innerHTML =
        `<strong>Score: ${res.pts}/100 (${stars})</strong><br>` +
        (res.notes.length ? res.notes.join('<br>') : 'Try moving, jumping, and squashing across the 6 keyframes!');
});

document.getElementById('resetBtn').addEventListener('click', () => {
    playing = false;
    document.getElementById('playBtn').textContent = 'Play 12fps Film';
    frames = makeDefaultReel();
    currentFrame = 0;
    syncSlidersFromFrame();
});

let lastTs = performance.now();
function animate(now) {
    requestAnimationFrame(animate);
    const dt = (now - lastTs) / 1000;
    lastTs = now;
    if (clock.tick(dt)) {
        boil(clock.frame);
        if (playing) {
            playTime += 1 / 12;
            const totalDur = 2.0; // 2-second loop across 6 keyframes
            const u = ((playTime % totalDur) / totalDur) * 5;
            const i0 = Math.min(4, Math.floor(u));
            const t = u - i0;
            const a = frames[i0], b = frames[i0 + 1];
            applyPose({
                x: a.x + (b.x - a.x) * t,
                y: a.y + (b.y - a.y) * t,
                rot: a.rot + (b.rot - a.rot) * t,
                sq: a.sq + (b.sq - a.sq) * t,
                head: a.head + (b.head - a.head) * t,
            });
        }
    }
    renderer.render(scene, camera);
}

document.getElementById('briefText').textContent = `Brief: ${BRIEFS[0].desc}`;
syncSlidersFromFrame();
requestAnimationFrame(animate);
