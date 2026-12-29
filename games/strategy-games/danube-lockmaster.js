// Danube Lockmaster - Twin-chamber hydraulic river lock dispatch simulation

const canvas = document.getElementById('riverCanvas');
const ctx = canvas.getContext('2d');

const LOCK_X0 = 330;
const LOCK_X1 = 650;
const GOAL_TRANSITS = 12;
const MAX_MISSED = 3;

let chambers = null;
let boats = [];
let transited = 0;
let missed = 0;
let elapsed = 0;
let nextSpawn = 2.0;
let paused = false;
let gameOver = false;
let lastTs = 0;
let nextBoatId = 1;

function resetShift() {
    chambers = [
        { id: 0, y: 110, level: 0, targetLevel: 0, upperOpen: false, lowerOpen: true, boatId: null },
        { id: 1, y: 250, level: 100, targetLevel: 100, upperOpen: true, lowerOpen: false, boatId: null },
    ];
    boats = [];
    transited = 0;
    missed = 0;
    elapsed = 0;
    nextSpawn = 0.5;
    paused = false;
    gameOver = false;
    nextBoatId = 1;
    spawnBoat(0, 'east'); // Downstream from Wachau (left -> right)
    spawnBoat(1, 'west'); // Upstream from Vienna (right -> left)
    updateControls();
}

function spawnBoat(lane, dir) {
    // dir 'east': arrives on high-water west side (x < LOCK_X0), wants to go right
    // dir 'west': arrives on low-water east side (x > LOCK_X1), wants to go left
    const isFerry = Math.random() < 0.45;
    boats.push({
        id: nextBoatId++,
        lane,
        dir,
        x: dir === 'east' ? 40 : canvas.width - 40,
        state: 'approaching', // 'approaching' | 'waiting' | 'entering' | 'in_lock' | 'exiting' | 'done'
        patience: isFerry ? 32 : 46,
        maxPatience: isFerry ? 32 : 46,
        label: isFerry ? 'Ferry' : 'Barge',
        color: isFerry ? '#f0c05a' : '#d96b43',
    });
}

function toggleGate(cid, which) {
    if (gameOver) return;
    const ch = chambers[cid];
    if (which === 'upper') {
        if (ch.upperOpen) {
            ch.upperOpen = false;
        } else if (ch.level >= 99 && !ch.lowerOpen) {
            ch.upperOpen = true;
        }
    } else {
        if (ch.lowerOpen) {
            ch.lowerOpen = false;
        } else if (ch.level <= 1 && !ch.upperOpen) {
            ch.lowerOpen = true;
        }
    }
    updateControls();
}

function toggleValve(cid) {
    if (gameOver) return;
    const ch = chambers[cid];
    if (ch.upperOpen || ch.lowerOpen) return; // Must close both gates before filling/draining
    ch.targetLevel = ch.targetLevel < 50 ? 100 : 0;
    updateControls();
}

function updateControls() {
    for (let i = 0; i < 2; i++) {
        const ch = chambers[i];
        const status = ch.level >= 99 ? 'High (100%)' : ch.level <= 1 ? 'Low (0%)' : `Pumping (${Math.round(ch.level)}%)`;
        document.getElementById(`c${i}Meta`).textContent = `Level: ${status}`;

        const uBtn = document.getElementById(`c${i}UpperGate`);
        const lBtn = document.getElementById(`c${i}LowerGate`);
        const vBtn = document.getElementById(`c${i}Valve`);

        uBtn.textContent = ch.upperOpen ? 'Close Upper Gate' : 'Open Upper Gate';
        uBtn.disabled = !ch.upperOpen && (ch.level < 99 || ch.lowerOpen);

        lBtn.textContent = ch.lowerOpen ? 'Close Lower Gate' : 'Open Lower Gate';
        lBtn.disabled = !ch.lowerOpen && (ch.level > 1 || ch.upperOpen);

        vBtn.textContent = ch.targetLevel < 50 ? 'Fill to High' : 'Drain to Low';
        vBtn.disabled = ch.upperOpen || ch.lowerOpen;
    }

    document.getElementById('scoreText').textContent =
        `Transited: ${transited} / ${GOAL_TRANSITS} | Missed: ${missed} / ${MAX_MISSED} | Shift: ${Math.floor(elapsed)}s`;

    const statusEl = document.getElementById('statusText');
    if (transited >= GOAL_TRANSITS) {
        statusEl.textContent = `SHIFT COMPLETE! You safely locked ${GOAL_TRANSITS} Danube vessels in ${Math.floor(elapsed)}s!`;
    } else if (missed >= MAX_MISSED) {
        statusEl.textContent = 'SHIFT FAILED - too many vessels missed their Wachau schedule. Click New Shift to retry.';
    } else {
        statusEl.textContent = 'Close both gates to fill/drain a chamber; open the matching gate to let waiting vessels enter or exit.';
    }
}

function step(dt) {
    if (paused || gameOver) return;
    elapsed += dt;

    // Pump water in chambers
    for (const ch of chambers) {
        if (Math.abs(ch.level - ch.targetLevel) > 0.5) {
            const dir = ch.targetLevel > ch.level ? 1 : -1;
            ch.level = Math.max(0, Math.min(100, ch.level + dir * 28 * dt));
        } else {
            ch.level = ch.targetLevel;
        }
    }

    // Spawn new vessels periodically
    nextSpawn -= dt;
    if (nextSpawn <= 0 && boats.length < 6) {
        const lane = Math.random() < 0.5 ? 0 : 1;
        const dir = Math.random() < 0.5 ? 'east' : 'west';
        const crowded = boats.some(b => b.lane === lane && b.dir === dir && (b.state === 'approaching' || b.state === 'waiting'));
        if (!crowded) {
            spawnBoat(lane, dir);
            nextSpawn = Math.max(5.5, 11 - transited * 0.4);
        } else {
            nextSpawn = 2.0;
        }
    }

    // Update boats
    for (const b of boats) {
        const ch = chambers[b.lane];
        const speed = 75;
        if (b.state === 'approaching') {
            const stopX = b.dir === 'east' ? LOCK_X0 - 65 : LOCK_X1 + 65;
            if (b.dir === 'east') {
                b.x = Math.min(stopX, b.x + speed * dt);
                if (b.x >= stopX) b.state = 'waiting';
            } else {
                b.x = Math.max(stopX, b.x - speed * dt);
                if (b.x <= stopX) b.state = 'waiting';
            }
        } else if (b.state === 'waiting') {
            b.patience -= dt;
            if (b.patience <= 0) {
                missed += 1;
                b.state = 'done';
                if (missed >= MAX_MISSED) gameOver = true;
                continue;
            }
            const gateOpen = b.dir === 'east' ? ch.upperOpen : ch.lowerOpen;
            if (gateOpen && ch.boatId === null) {
                ch.boatId = b.id;
                b.state = 'entering';
            }
        } else if (b.state === 'entering') {
            const centerX = (LOCK_X0 + LOCK_X1) / 2;
            if (b.dir === 'east') {
                b.x = Math.min(centerX, b.x + speed * dt);
                if (b.x >= centerX) b.state = 'in_lock';
            } else {
                b.x = Math.max(centerX, b.x - speed * dt);
                if (b.x <= centerX) b.state = 'in_lock';
            }
        } else if (b.state === 'in_lock') {
            b.patience -= dt * 0.5;
            const exitGateOpen = b.dir === 'east' ? ch.lowerOpen : ch.upperOpen;
            if (exitGateOpen) {
                b.state = 'exiting';
                ch.boatId = null;
            }
        } else if (b.state === 'exiting') {
            if (b.dir === 'east') {
                b.x += speed * 1.2 * dt;
                if (b.x > canvas.width + 40) {
                    b.state = 'done';
                    transited += 1;
                    if (transited >= GOAL_TRANSITS) gameOver = true;
                }
            } else {
                b.x -= speed * 1.2 * dt;
                if (b.x < -40) {
                    b.state = 'done';
                    transited += 1;
                    if (transited >= GOAL_TRANSITS) gameOver = true;
                }
            }
        }
    }
    boats = boats.filter(b => b.state !== 'done');
    updateControls();
}

function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // West high-water reservoir (left) and East low-water river (right)
    ctx.fillStyle = '#2b7ab8';
    ctx.fillRect(0, 0, LOCK_X0, canvas.height);
    ctx.fillStyle = '#184a75';
    ctx.fillRect(LOCK_X1, 0, canvas.width - LOCK_X1, canvas.height);

    // Concrete dam masonry
    ctx.fillStyle = '#475663';
    ctx.fillRect(LOCK_X0 - 12, 0, LOCK_X1 - LOCK_X0 + 24, canvas.height);

    // Labels
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = 'bold 13px Segoe UI, sans-serif';
    ctx.fillText('WEST - HIGH WATER (WACHAU)', 16, 24);
    ctx.fillText('EAST - LOW WATER (VIENNA)', LOCK_X1 + 20, 24);

    // Chambers
    for (const ch of chambers) {
        const yTop = ch.y - 46;
        const h = 92;
        const t = ch.level / 100;
        const r = Math.round(24 + t * (43 - 24));
        const g = Math.round(74 + t * (122 - 74));
        const b = Math.round(117 + t * (184 - 117));
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(LOCK_X0, yTop, LOCK_X1 - LOCK_X0, h);

        // Water level indicator bar inside chamber
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(LOCK_X0 + 10, yTop + h - 8, (LOCK_X1 - LOCK_X0 - 20) * t, 4);

        // Upper gate (left) & Lower gate (right)
        ctx.strokeStyle = ch.upperOpen ? '#38c47a' : '#e0524c';
        ctx.lineWidth = ch.upperOpen ? 3 : 8;
        ctx.beginPath();
        if (ch.upperOpen) {
            ctx.moveTo(LOCK_X0, yTop); ctx.lineTo(LOCK_X0 - 18, yTop + 18);
            ctx.moveTo(LOCK_X0, yTop + h); ctx.lineTo(LOCK_X0 - 18, yTop + h - 18);
        } else {
            ctx.moveTo(LOCK_X0, yTop); ctx.lineTo(LOCK_X0, yTop + h);
        }
        ctx.stroke();

        ctx.strokeStyle = ch.lowerOpen ? '#38c47a' : '#e0524c';
        ctx.lineWidth = ch.lowerOpen ? 3 : 8;
        ctx.beginPath();
        if (ch.lowerOpen) {
            ctx.moveTo(LOCK_X1, yTop); ctx.lineTo(LOCK_X1 + 18, yTop + 18);
            ctx.moveTo(LOCK_X1, yTop + h); ctx.lineTo(LOCK_X1 + 18, yTop + h - 18);
        } else {
            ctx.moveTo(LOCK_X1, yTop); ctx.lineTo(LOCK_X1, yTop + h);
        }
        ctx.stroke();
    }

    // Boats
    for (const b of boats) {
        const y = chambers[b.lane].y;
        ctx.save();
        ctx.translate(b.x, y);
        if (b.dir === 'west') ctx.scale(-1, 1);

        // Hull
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.moveTo(-34, -14);
        ctx.lineTo(22, -14);
        ctx.lineTo(36, 0);
        ctx.lineTo(22, 14);
        ctx.lineTo(-34, 14);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#1b1b1b';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Cabin
        ctx.fillStyle = '#f4f7fa';
        ctx.fillRect(-20, -8, 22, 16);
        ctx.restore();

        // Patience bar above waiting/in-lock vessels
        if (b.state === 'waiting' || b.state === 'in_lock') {
            const pct = Math.max(0, b.patience / b.maxPatience);
            ctx.fillStyle = '#111';
            ctx.fillRect(b.x - 26, y - 28, 52, 6);
            ctx.fillStyle = pct > 0.4 ? '#38c47a' : '#e0524c';
            ctx.fillRect(b.x - 26, y - 28, 52 * pct, 6);
        }
    }
}

function loop(ts) {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.1, (ts - lastTs) / 1000);
    lastTs = ts;
    step(dt);
    render();
    requestAnimationFrame(loop);
}

for (let i = 0; i < 2; i++) {
    document.getElementById(`c${i}UpperGate`).addEventListener('click', () => toggleGate(i, 'upper'));
    document.getElementById(`c${i}LowerGate`).addEventListener('click', () => toggleGate(i, 'lower'));
    document.getElementById(`c${i}Valve`).addEventListener('click', () => toggleValve(i));
}
document.getElementById('pauseBtn').addEventListener('click', (e) => {
    paused = !paused;
    e.target.textContent = paused ? 'Resume' : 'Pause';
});
document.getElementById('resetBtn').addEventListener('click', resetShift);

resetShift();
requestAnimationFrame(loop);
