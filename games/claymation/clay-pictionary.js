// Clay Pictionary - 60-second 3D clay coil/blob sculpting with local Ollama vision judge
import * as THREE from 'three';
import { clay, claySet, Clock, boil, eye } from 'claymation';

const PROMPTS = [
    'Grumpy Octopus', 'Rubber Duck', 'Tiny Volcano', 'Wiener Melange Coffee Cup',
    'Sleepy Dachshund', 'Friendly UFO', 'Cactus in a Pot', 'Smiling Snowman',
    'Wizard Frog', 'Bumblebee', 'Snail on a Leaf', 'Pirate Ghost',
];
const PALETTE = ['#d9534f', '#f09336', '#edd356', '#4aa86c', '#4588d6', '#9b64c7', '#f4ebe0', '#38302b'];

const canvas = document.getElementById('stageCanvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 40);
camera.position.set(0, 2.2, 8.2);
camera.lookAt(0, 1.5, 0);

const set = claySet(scene, { backdrop: '#efe6d8', floor: '#d9c9b2', light: 'golden', sweep: true, size: 12 });
renderer.toneMappingExposure = set.exposure;

const sculptGroup = new THREE.Group();
scene.add(sculptGroup);

const workPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const raycaster = new THREE.Raycaster();
const clock = new Clock({ fps: 12 });

let activeTool = 'coil';
let activeColor = PALETTE[0];
let thickness = 0.24;
let drawing = false;
let currentStroke = null; // { group, lastPt }
let history = [];
let currentPrompt = PROMPTS[0];
let promptHidden = false;
let timeLeft = 60;
let timerId = null;

function resize() {
    const w = canvas.clientWidth || 700;
    const h = canvas.clientHeight || 520;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

function getWorldHit(e) {
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(ndc, camera);
    const pt = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(workPlane, pt)) return null;
    if (pt.y < 0.1) pt.y = 0.1;
    return pt;
}

function addClaySegment(group, a, b, r, mat) {
    const dist = a.distanceTo(b);
    if (dist < 0.02) return;
    const geom = new THREE.CapsuleGeometry(r, dist, 6, 12);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    const dir = new THREE.Vector3().subVectors(b, a).normalize();
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
}

function makeTopHat(pt, scale) {
    const g = new THREE.Group();
    const mat = clay('#2d2724', { detail: 1.0, prints: 0.6, boil: 0.008 });
    const band = clay('#d9534f', { detail: 0.8, prints: 0.5, boil: 0.008 });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(scale * 1.4, scale * 1.45, scale * 0.2, 20), mat);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(scale * 0.85, scale * 0.9, scale * 1.2, 20), mat);
    const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(scale * 0.92, scale * 0.92, scale * 0.24, 20), band);
    crown.position.y = scale * 0.6;
    ribbon.position.y = scale * 0.22;
    [brim, crown, ribbon].forEach(m => { m.castShadow = true; g.add(m); });
    g.position.copy(pt);
    return g;
}

canvas.addEventListener('pointerdown', (e) => {
    const pt = getWorldHit(e);
    if (!pt) return;
    if (activeTool === 'coil') {
        drawing = true;
        const g = new THREE.Group();
        const mat = clay(activeColor, { detail: 1.1, prints: 0.75, boil: 0.01, offset: Math.random() * 10 });
        const dot = new THREE.Mesh(new THREE.SphereGeometry(thickness, 14, 12), mat);
        dot.position.copy(pt);
        dot.castShadow = true;
        g.add(dot);
        sculptGroup.add(g);
        history.push(g);
        currentStroke = { group: g, lastPt: pt.clone(), mat };
    } else if (activeTool === 'blob') {
        const mat = clay(activeColor, { detail: 1.1, prints: 0.75, boil: 0.01, offset: Math.random() * 10 });
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(thickness * 1.8, 22, 18), mat);
        mesh.position.copy(pt);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        sculptGroup.add(mesh);
        history.push(mesh);
    } else if (activeTool === 'eye') {
        const eObj = eye(thickness * 0.9);
        eObj.position.set(pt.x, pt.y, 0.42);
        sculptGroup.add(eObj);
        history.push(eObj);
    } else if (activeTool === 'hat') {
        const hat = makeTopHat(pt, thickness * 1.6);
        sculptGroup.add(hat);
        history.push(hat);
    }
});

canvas.addEventListener('pointermove', (e) => {
    if (!drawing || !currentStroke) return;
    const pt = getWorldHit(e);
    if (!pt) return;
    if (pt.distanceTo(currentStroke.lastPt) >= thickness * 0.45) {
        addClaySegment(currentStroke.group, currentStroke.lastPt, pt, thickness, currentStroke.mat);
        currentStroke.lastPt.copy(pt);
    }
});

window.addEventListener('pointerup', () => {
    drawing = false;
    currentStroke = null;
});

function updatePromptUI() {
    document.getElementById('promptText').textContent = promptHidden
        ? 'Prompt: [HIDDEN for friend to guess!]'
        : `Prompt: ${currentPrompt}`;
}

function startRound() {
    currentPrompt = PROMPTS[Math.floor(Math.random() * PROMPTS.length)];
    promptHidden = false;
    timeLeft = 60;
    while (history.length) sculptGroup.remove(history.pop());
    updatePromptUI();
    document.getElementById('timerText').textContent = `Time: ${timeLeft}s`;
    document.getElementById('judgeBox').textContent = 'Sculpt fast! When ready, click Judge with Local AI.';
    if (timerId) clearInterval(timerId);
    timerId = setInterval(() => {
        timeLeft = Math.max(0, timeLeft - 1);
        document.getElementById('timerText').textContent = timeLeft > 0 ? `Time: ${timeLeft}s` : 'TIME UP!';
        if (timeLeft === 0) clearInterval(timerId);
    }, 1000);
}

async function judgeWithLocalAI() {
    const box = document.getElementById('judgeBox');
    box.textContent = 'Capturing clay frame and asking local Ollama vision model...';
    renderer.render(scene, camera);
    const dataUrl = canvas.toDataURL('image/png');
    const b64 = dataUrl.split(',')[1];

    try {
        // Check available local Ollama models for a vision-capable model
        const tagsResp = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(3000) });
        if (!tagsResp.ok) throw new Error('Ollama not reachable on 11434');
        const tags = await tagsResp.json();
        const names = (tags.models || []).map(m => m.name);
        const visionModel = names.find(n => /gemma3|gemma4|llava|minicpm|qwen2\.5vl|vision/i.test(n)) || names[0];
        if (!visionModel) throw new Error('No Ollama models installed');

        const chatResp = await fetch('http://127.0.0.1:11434/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: visionModel,
                stream: false,
                messages: [{
                    role: 'user',
                    content: `This is a 3D claymation sculpture made in a 60-second Pictionary game. Guess what object or creature it is in 1 short sentence, then rate its charm from 1 to 10!`,
                    images: [b64],
                }],
            }),
            signal: AbortSignal.timeout(25000),
        });
        const res = await chatResp.json();
        const reply = (res.message && res.message.content) || 'No reply';
        box.textContent = `[${visionModel}]: ${reply} (Secret prompt was: "${currentPrompt}")`;
    } catch (err) {
        box.textContent = `Local Ollama vision offline (${err.message}). Pass-and-Play mode: ask a friend to guess your "${currentPrompt}"!`;
    }
}

const toolMap = { toolCoil: 'coil', toolBlob: 'blob', toolEye: 'eye', toolHat: 'hat' };
for (const [id, val] of Object.entries(toolMap)) {
    document.getElementById(id).addEventListener('click', () => {
        activeTool = val;
        Object.keys(toolMap).forEach(k => document.getElementById(k).classList.toggle('active', k === id));
    });
}

document.getElementById('thickSlider').addEventListener('input', (e) => {
    thickness = parseFloat(e.target.value);
    document.getElementById('thickLabel').textContent = thickness.toFixed(2);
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

document.getElementById('newPromptBtn').addEventListener('click', startRound);
document.getElementById('hidePromptBtn').addEventListener('click', () => {
    promptHidden = !promptHidden;
    updatePromptUI();
});
document.getElementById('judgeBtn').addEventListener('click', judgeWithLocalAI);
document.getElementById('undoBtn').addEventListener('click', () => {
    const last = history.pop();
    if (last) sculptGroup.remove(last);
});
document.getElementById('clearBtn').addEventListener('click', () => {
    while (history.length) sculptGroup.remove(history.pop());
});

let lastTs = performance.now();
function animate(now) {
    requestAnimationFrame(animate);
    const dt = (now - lastTs) / 1000;
    lastTs = now;
    if (clock.tick(dt)) {
        boil(clock.frame);
    }
    renderer.render(scene, camera);
}

startRound();
requestAnimationFrame(animate);
