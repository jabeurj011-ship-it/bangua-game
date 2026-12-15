import { SensorManager } from "./sensors.js";
import { sfx } from "./audio.js";

const videoEl = document.getElementById("camera-video");
const canvasEl = document.getElementById("game-canvas");
const ctx = canvasEl ? canvasEl.getContext("2d") : null;

const radarCanvas = document.getElementById("radar-canvas");
const radarCtx = radarCanvas ? radarCanvas.getContext("2d") : null;

const overlayEl = document.getElementById("overlay");
const startBtn = document.getElementById("start-btn");
const overlayTitle = document.getElementById("overlay-title");
const overlayDesc = document.getElementById("overlay-desc");

const healthBarEl = document.getElementById("health-bar");
const healthTextEl = document.getElementById("health-text");
const scoreEl = document.getElementById("score-val");
const waveEl = document.getElementById("wave-val");
const missilesEl = document.getElementById("missiles-val");
const reticleEl = document.getElementById("reticle");
const damageFlashEl = document.getElementById("damage-flash");

const gunBtn = document.getElementById("gun-btn");
const missileBtn = document.getElementById("missile-btn");
const fireBtn = document.getElementById("fire-btn");

const sensors = new SensorManager();

let width = 0;
let height = 0;
let running = false;
let health = 100;
let score = 0;
let wave = 1;
let missiles = 5;
let currentWeapon = "gun";
let isFiring = false;
let lastShotTime = 0;
let lastSpawnTime = 0;
let drones = [];
let particles = [];
let tracers = [];

function hideOverlay() {
  if (overlayEl) {
    overlayEl.classList.add("hidden");
    overlayEl.style.display = "none";
  }
}

function showOverlay() {
  if (overlayEl) {
    overlayEl.classList.remove("hidden");
    overlayEl.style.display = "flex";
  }
}

function resize() {
  if (!canvasEl) return;
  width = canvasEl.width = window.innerWidth;
  height = canvasEl.height = window.innerHeight;
}
window.addEventListener("resize", resize);
resize();

async function startCamera() {
  if (!videoEl || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });
    videoEl.srcObject = stream;
  } catch (_) {}
}

function angleDiff(a, b) {
  return ((a - b + 540) % 360) - 180;
}

function spawnDrone() {
  const yaw = Math.random() * 360;
  const pitch = -10 + Math.random() * 52;
  const distance = 3.8 + Math.random() * 1.4;
  const baseSpeed = 5 + wave * 1.1;

  drones.push({
    yaw,
    pitch,
    distance,
    hp: 25 + (wave - 1) * 10,
    maxHp: 25 + (wave - 1) * 10,
    speed: baseSpeed + Math.random() * 3,
    wobblePhase: Math.random() * Math.PI * 2
  });
}

function projectToScreen(drone) {
  const fovH = 65;
  const fovV = 50;

  const dYaw = angleDiff(drone.yaw, sensors.yaw);
  const dPitch = drone.pitch - sensors.pitch;

  if (Math.abs(dYaw) > fovH * 0.75 || Math.abs(dPitch) > fovV * 0.85) {
    return null;
  }

  const scale = Math.max(0.55, Math.min(1.5, 4.2 / drone.distance));
  const x = width * 0.5 + (dYaw / (fovH * 0.5)) * (width * 0.5);
  const y = height * 0.5 - (dPitch / (fovV * 0.5)) * (height * 0.5);
  const radius = 28 * scale;

  return { x, y, radius };
}

function createExplosion(x, y, color = "#ff9f0a") {
  try { sfx.playExplosion(); } catch (_) {}
  for (let i = 0; i < 18; i++) {
    const angle = (Math.PI * 2 * i) / 18 + Math.random() * 0.3;
    const speed = 2 + Math.random() * 5;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 1,
      color
    });
  }
}

function triggerDamage() {
  health = Math.max(0, health - 10);
  try { sfx.playHitAlert(); } catch (_) {}
  try { if (navigator.vibrate) navigator.vibrate([100, 50, 100]); } catch (_) {}

  if (damageFlashEl) {
    damageFlashEl.classList.add("active");
    setTimeout(() => damageFlashEl.classList.remove("active"), 180);
  }

  if (health <= 0) {
    gameOver();
  }
}

function fireWeapon() {
  if (!running) return;
  const now = performance.now();

  if (currentWeapon === "gun") {
    if (now - lastShotTime < 140) return;
    lastShotTime = now;
    try { sfx.playGunshot(); } catch (_) {}

    const cx = width * 0.5;
    const cy = height * 0.5;
    tracers.push({ x1: width * 0.5, y1: height * 0.92, x2: cx, y2: cy, life: 1 });

    let hitAny = false;
    for (let i = drones.length - 1; i >= 0; i--) {
      const proj = projectToScreen(drones[i]);
      if (!proj) continue;
      const dist = Math.hypot(proj.x - cx, proj.y - cy);
      if (dist <= proj.radius + 32) {
        drones[i].hp -= 20;
        hitAny = true;
        if (drones[i].hp <= 0) {
          createExplosion(proj.x, proj.y, "#ff6b35");
          drones.splice(i, 1);
          score += 100;
          checkWaveProgress();
        }
        break;
      }
    }
    try { if (hitAny && navigator.vibrate) navigator.vibrate(25); } catch (_) {}
  } else if (currentWeapon === "missile") {
    if (missiles <= 0 || now - lastShotTime < 450) return;
    lastShotTime = now;
    missiles -= 1;
    try { sfx.playMissileLaunch(); } catch (_) {}
    try { if (navigator.vibrate) navigator.vibrate(60); } catch (_) {}

    let lockedIndex = -1;
    let bestAngularDist = 30;

    drones.forEach((d, idx) => {
      const angDist = Math.hypot(angleDiff(d.yaw, sensors.yaw), d.pitch - sensors.pitch);
      if (angDist < bestAngularDist) {
        bestAngularDist = angDist;
        lockedIndex = idx;
      }
    });

    if (lockedIndex !== -1) {
      const target = drones[lockedIndex];
      const proj = projectToScreen(target);
      createExplosion(proj ? proj.x : width * 0.5, proj ? proj.y : height * 0.5, "#39ff88");
      drones.splice(lockedIndex, 1);
      score += 150;
      checkWaveProgress();
    } else {
      tracers.push({ x1: width * 0.5, y1: height * 0.92, x2: width * 0.5, y2: height * 0.25, life: 1 });
    }
  }

  updateHud();
}

function checkWaveProgress() {
  if (score > 0 && score % 600 === 0) {
    wave += 1;
    missiles = Math.min(8, missiles + 2);
    health = Math.min(100, health + 15);
  }
}

function updateHud() {
  if (healthBarEl) healthBarEl.style.width = `${health}%`;
  if (healthTextEl) healthTextEl.textContent = `${Math.round(health)}%`;
  if (scoreEl) scoreEl.textContent = score;
  if (waveEl) waveEl.textContent = wave;
  if (missilesEl) missilesEl.textContent = missiles;
}

function updateGame(dt) {
  if (isFiring && currentWeapon === "gun") {
    fireWeapon();
  }

  const spawnInterval = Math.max(1200, 2600 - wave * 150);
  if (performance.now() - lastSpawnTime > spawnInterval && drones.length < 5 + wave) {
    lastSpawnTime = performance.now();
    spawnDrone();
  }

  let hasLock = false;

  for (let i = drones.length - 1; i >= 0; i--) {
    const d = drones[i];
    d.wobblePhase += dt * 3;
    d.distance -= d.speed * 0.025 * dt;
    d.yaw = sensors.normalizeAngle(d.yaw + Math.sin(d.wobblePhase) * 6 * dt);

    const angDist = Math.hypot(angleDiff(d.yaw, sensors.yaw), d.pitch - sensors.pitch);
    if (angDist < 18) {
      hasLock = true;
    }

    if (d.distance <= 0.45) {
      drones.splice(i, 1);
      triggerDamage();
      updateHud();
    }
  }

  if (reticleEl) {
    reticleEl.classList.toggle("locked", hasLock);
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.life -= dt * 2.4;
    if (p.life <= 0) particles.splice(i, 1);
  }

  for (let i = tracers.length - 1; i >= 0; i--) {
    tracers[i].life -= dt * 7;
    if (tracers[i].life <= 0) tracers.splice(i, 1);
  }
}

function drawDrone(d, proj) {
  if (!ctx) return;
  ctx.save();
  ctx.translate(proj.x, proj.y);

  ctx.fillStyle = "#1f2937";
  ctx.strokeStyle = "#39ff88";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, proj.radius * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const arm = proj.radius * 0.95;
  ctx.strokeStyle = "#ff5252";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-arm, -arm);
  ctx.lineTo(arm, arm);
  ctx.moveTo(arm, -arm);
  ctx.lineTo(-arm, arm);
  ctx.stroke();

  const hpRatio = Math.max(0, d.hp / d.maxHp);
  ctx.fillStyle = "rgba(0,0,0,0.65)";
  ctx.fillRect(-22, -proj.radius - 12, 44, 5);
  ctx.fillStyle = "#ff3b30";
  ctx.fillRect(-22, -proj.radius - 12, 44 * hpRatio, 5);

  ctx.restore();
}

function drawRadar() {
  if (!radarCanvas || !radarCtx) return;
  const size = radarCanvas.width;
  const r = size / 2;
  radarCtx.clearRect(0, 0, size, size);

  radarCtx.strokeStyle = "rgba(57, 255, 136, 0.25)";
  radarCtx.lineWidth = 1;
  radarCtx.beginPath();
  radarCtx.arc(r, r, r * 0.45, 0, Math.PI * 2);
  radarCtx.arc(r, r, r * 0.85, 0, Math.PI * 2);
  radarCtx.stroke();

  radarCtx.strokeStyle = "rgba(57, 255, 136, 0.7)";
  radarCtx.beginPath();
  radarCtx.moveTo(r, r);
  radarCtx.lineTo(r, 8);
  radarCtx.stroke();

  for (const d of drones) {
    const relYaw = ((angleDiff(d.yaw, sensors.yaw)) * Math.PI) / 180;
    const distNorm = Math.min(0.85, (d.distance / 5) * 0.85);
    const rx = r + Math.sin(relYaw) * (r * distNorm);
    const ry = r - Math.cos(relYaw) * (r * distNorm);

    radarCtx.fillStyle = "#ff3b30";
    radarCtx.beginPath();
    radarCtx.arc(rx, ry, 3.5, 0, Math.PI * 2);
    radarCtx.fill();
  }
}

function renderGame() {
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);

  for (const t of tracers) {
    ctx.strokeStyle = `rgba(255, 220, 80, ${t.life})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(t.x1, t.y1);
    ctx.lineTo(t.x2, t.y2);
    ctx.stroke();
  }

  for (const d of drones) {
    const proj = projectToScreen(d);
    if (proj) {
      drawDrone(d, proj);
    }
  }

  for (const p of particles) {
    ctx.fillStyle = p.color;
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  drawRadar();
}

let lastFrameTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  if (running) {
    updateGame(dt);
    renderGame();
  }

  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

function gameOver() {
  running = false;
  isFiring = false;
  if (overlayTitle) overlayTitle.textContent = "تم اختراق المحيط";
  if (overlayDesc) overlayDesc.textContent = `النقاط المحققة: ${score} | الموجة: ${wave}`;
  if (startBtn) startBtn.textContent = "إعادة العملية";
  showOverlay();
}

if (gunBtn) {
  gunBtn.addEventListener("click", () => {
    currentWeapon = "gun";
    gunBtn.classList.add("active");
    if (missileBtn) missileBtn.classList.remove("active");
  });
}

if (missileBtn) {
  missileBtn.addEventListener("click", () => {
    currentWeapon = "missile";
    missileBtn.classList.add("active");
    if (gunBtn) gunBtn.classList.remove("active");
  });
}

if (fireBtn) {
  fireBtn.addEventListener("pointerdown", () => {
    isFiring = true;
    fireBtn.classList.add("firing");
    fireWeapon();
  });
}

window.addEventListener("pointerup", () => {
  isFiring = false;
  if (fireBtn) fireBtn.classList.remove("firing");
});

if (startBtn) {
  startBtn.addEventListener("click", async () => {
    health = 100;
    score = 0;
    wave = 1;
    missiles = 5;
    drones = [];
    particles = [];
    tracers = [];
    currentWeapon = "gun";
    if (gunBtn) gunBtn.classList.add("active");
    if (missileBtn) missileBtn.classList.remove("active");
    updateHud();

    hideOverlay();
    running = true;
    lastSpawnTime = performance.now();
    spawnDrone();

    try { await sensors.init(); } catch (_) {}
    try { await startCamera(); } catch (_) {}
    try { sfx.ensureContext(); } catch (_) {}
  });
}
