import { SensorManager } from "./sensors.js";
import { sfx } from "./audio.js";
import { GeoNavigation } from "./geo-nav.js";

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
const speedEl = document.getElementById("speed-val");
const throttleSlider = document.getElementById("throttle-slider");
const bgModeBtn = document.getElementById("bg-mode-btn");
const moroccoDistEl = document.getElementById("morocco-dist");
const moroccoEtaEl = document.getElementById("morocco-eta");
const gpsCoordsEl = document.getElementById("gps-coords");
const reticleEl = document.getElementById("reticle");
const damageFlashEl = document.getElementById("damage-flash");

const gunBtn = document.getElementById("gun-btn");
const missileBtn = document.getElementById("missile-btn");
const fireBtn = document.getElementById("fire-btn");

const sensors = new SensorManager();
const geoNav = new GeoNavigation();

let width = 0, height = 0, running = false;
let health = 100, score = 0, wave = 1, missiles = 5;
let speedKmh = 400;
let spaceMode = true;
let currentWeapon = "gun", isFiring = false;
let lastShotTime = 0, lastSpawnTime = 0;
let drones = [], particles = [], tracers = [];
let fighterTrail = [];
const stars = Array.from({ length: 75 }, () => ({
  x: Math.random(), y: Math.random(), r: 0.7 + Math.random() * 1.8, a: 0.3 + Math.random() * 0.7
}));

function hideOverlay() {
  if (overlayEl) { overlayEl.classList.add("hidden"); overlayEl.style.display = "none"; }
}
function showOverlay() {
  if (overlayEl) { overlayEl.classList.remove("hidden"); overlayEl.style.display = "flex"; }
}
function resize() {
  if (!canvasEl) return;
  width = canvasEl.width = window.innerWidth;
  height = canvasEl.height = window.innerHeight;
}
window.addEventListener("resize", resize);
resize();

async function startCamera() {
  if (!videoEl || !navigator.mediaDevices?.getUserMedia) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    videoEl.srcObject = stream;
  } catch (_) {}
}

function updateGeoHud() {
  const st = geoNav.getStatus(speedKmh);
  if (moroccoDistEl) moroccoDistEl.textContent = st.distanceKm !== null ? `${st.distanceKm} كم` : "-- كم";
  if (moroccoEtaEl) moroccoEtaEl.textContent = st.etaText;
  if (gpsCoordsEl) {
    gpsCoordsEl.textContent = st.hasFix
      ? `GPS: ${st.lat.toFixed(3)}, ${st.lng.toFixed(3)}`
      : "GPS: بانتظار الموقع...";
  }
}

function angleDiff(a, b) { return ((a - b + 540) % 360) - 180; }

function spawnDrone() {
  drones.push({
    yaw: Math.random() * 360,
    pitch: -10 + Math.random() * 50,
    distance: 4.2 + Math.random() * 1.2,
    hp: 25 + (wave - 1) * 10,
    maxHp: 25 + (wave - 1) * 10,
    speed: 4 + wave * 0.9,
    wobblePhase: Math.random() * Math.PI * 2
  });
}

function projectToScreen(drone) {
  const dYaw = angleDiff(drone.yaw, sensors.yaw);
  const dPitch = drone.pitch - sensors.pitch;
  if (Math.abs(dYaw) > 48 || Math.abs(dPitch) > 42) return null;
  const scale = Math.max(0.55, Math.min(1.5, 4.2 / drone.distance));
  return {
    x: width * 0.5 + (dYaw / 32.5) * (width * 0.5),
    y: height * 0.5 - (dPitch / 25) * (height * 0.5),
    radius: 26 * scale
  };
}

function createExplosion(x, y, color = "#ff9f0a") {
  try { sfx.playExplosion(); } catch (_) {}
  for (let i = 0; i < 16; i++) {
    const angle = (Math.PI * 2 * i) / 16;
    const sp = 2 + Math.random() * 4;
    particles.push({ x, y, vx: Math.cos(angle) * sp, vy: Math.sin(angle) * sp, life: 1, color });
  }
}

function triggerDamage() {
  health = Math.max(0, health - 10);
  try { sfx.playHitAlert(); } catch (_) {}
  try { if (navigator.vibrate) navigator.vibrate([90, 40, 90]); } catch (_) {}
  if (damageFlashEl) {
    damageFlashEl.classList.add("active");
    setTimeout(() => damageFlashEl.classList.remove("active"), 160);
  }
  if (health <= 0) gameOver();
}

function fireWeapon() {
  if (!running) return;
  const now = performance.now();
  if (currentWeapon === "gun") {
    if (now - lastShotTime < 140) return;
    lastShotTime = now;
    try { sfx.playGunshot(); } catch (_) {}
    tracers.push({ x1: width * 0.5, y1: height * 0.88, x2: width * 0.5, y2: height * 0.5, life: 1 });
    for (let i = drones.length - 1; i >= 0; i--) {
      const proj = projectToScreen(drones[i]);
      if (!proj) continue;
      if (Math.hypot(proj.x - width * 0.5, proj.y - height * 0.5) <= proj.radius + 30) {
        drones[i].hp -= 20;
        if (drones[i].hp <= 0) {
          createExplosion(proj.x, proj.y, "#ff6b35");
          drones.splice(i, 1);
          score += 100;
          if (score % 600 === 0) { wave += 1; missiles = Math.min(8, missiles + 2); health = Math.min(100, health + 15); }
        }
        break;
      }
    }
  } else if (missiles > 0 && now - lastShotTime >= 450) {
    lastShotTime = now;
    missiles -= 1;
    try { sfx.playMissileLaunch(); } catch (_) {}
    let lockedIndex = -1, bestDist = 30;
    drones.forEach((d, idx) => {
      const dist = Math.hypot(angleDiff(d.yaw, sensors.yaw), d.pitch - sensors.pitch);
      if (dist < bestDist) { bestDist = dist; lockedIndex = idx; }
    });
    if (lockedIndex !== -1) {
      const proj = projectToScreen(drones[lockedIndex]);
      createExplosion(proj ? proj.x : width * 0.5, proj ? proj.y : height * 0.5, "#39ff88");
      drones.splice(lockedIndex, 1);
      score += 150;
    }
  }
  updateHud();
}

function updateHud() {
  if (healthBarEl) healthBarEl.style.width = `${health}%`;
  if (healthTextEl) healthTextEl.textContent = `${Math.round(health)}%`;
  if (scoreEl) scoreEl.textContent = score;
  if (waveEl) waveEl.textContent = wave;
  if (missilesEl) missilesEl.textContent = missiles;
  if (speedEl) speedEl.textContent = speedKmh;
  updateGeoHud();
}

function updateGame(dt) {
  if (isFiring && currentWeapon === "gun") fireWeapon();
  if (performance.now() - lastSpawnTime > Math.max(1300, 2600 - wave * 150) && drones.length < 5 + wave) {
    lastSpawnTime = performance.now();
    spawnDrone();
  }

  const speedFactor = speedKmh / 1000;
  const fx = width * 0.5 + Math.sin((sensors.yaw * Math.PI) / 180) * (width * 0.25);
  const fy = height * 0.72 - speedFactor * (height * 0.22) + Math.cos(performance.now() * 0.004) * 8;
  fighterTrail.push({ x: fx, y: fy });
  if (fighterTrail.length > 36) fighterTrail.shift();

  let hasLock = false;
  for (let i = drones.length - 1; i >= 0; i--) {
    const d = drones[i];
    d.wobblePhase += dt * 3;
    d.distance -= d.speed * 0.022 * dt;
    d.yaw = sensors.normalizeAngle(d.yaw + Math.sin(d.wobblePhase) * 6 * dt);
    if (Math.hypot(angleDiff(d.yaw, sensors.yaw), d.pitch - sensors.pitch) < 18) hasLock = true;
    if (d.distance <= 0.45) { drones.splice(i, 1); triggerDamage(); updateHud(); }
  }
  if (reticleEl) reticleEl.classList.toggle("locked", hasLock);

  particles.forEach((p) => { p.x += p.vx; p.y += p.vy; p.life -= dt * 2.4; });
  particles = particles.filter((p) => p.life > 0);
  tracers.forEach((t) => { t.life -= dt * 7; });
  tracers = tracers.filter((t) => t.life > 0);
}

function drawSpaceAndFighterPath() {
  if (!spaceMode) return;
  ctx.fillStyle = "#040711";
  ctx.fillRect(0, 0, width, height);

  const driftX = (sensors.yaw / 360) * width * 0.4;
  for (const s of stars) {
    const sx = ((s.x * width - driftX) % width + width) % width;
    const sy = s.y * height;
    ctx.fillStyle = `rgba(210, 235, 255, ${s.a})`;
    ctx.beginPath();
    ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
    ctx.fill();
  }

  if (fighterTrail.length > 1) {
    for (let i = 1; i < fighterTrail.length; i++) {
      const ratio = i / fighterTrail.length;
      ctx.strokeStyle = `rgba(56, 189, 248, ${ratio * 0.85})`;
      ctx.lineWidth = Math.max(1.5, ratio * 4);
      ctx.beginPath();
      ctx.moveTo(fighterTrail[i - 1].x, fighterTrail[i - 1].y);
      ctx.lineTo(fighterTrail[i].x, fighterTrail[i].y);
      ctx.stroke();
    }
  }

  const head = fighterTrail[fighterTrail.length - 1];
  if (head) {
    ctx.save();
    ctx.translate(head.x, head.y);
    ctx.rotate((angleDiff(sensors.yaw, 0) * Math.PI) / 180 * 0.25);
    ctx.fillStyle = "#39ff88";
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(11, 10);
    ctx.lineTo(0, 5);
    ctx.lineTo(-11, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawRadar() {
  if (!radarCanvas || !radarCtx) return;
  const size = radarCanvas.width, r = size / 2;
  radarCtx.clearRect(0, 0, size, size);
  radarCtx.strokeStyle = "rgba(57, 255, 136, 0.25)";
  radarCtx.beginPath();
  radarCtx.arc(r, r, r * 0.45, 0, Math.PI * 2);
  radarCtx.arc(r, r, r * 0.85, 0, Math.PI * 2);
  radarCtx.moveTo(r, r);
  radarCtx.lineTo(r, 8);
  radarCtx.stroke();

  for (const d of drones) {
    const relYaw = (angleDiff(d.yaw, sensors.yaw) * Math.PI) / 180;
    const distNorm = Math.min(0.85, (d.distance / 5) * 0.85);
    radarCtx.fillStyle = "#ff3b30";
    radarCtx.beginPath();
    radarCtx.arc(r + Math.sin(relYaw) * r * distNorm, r - Math.cos(relYaw) * r * distNorm, 3.5, 0, Math.PI * 2);
    radarCtx.fill();
  }
}

function renderGame() {
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  drawSpaceAndFighterPath();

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
    if (!proj) continue;
    ctx.save();
    ctx.translate(proj.x, proj.y);
    ctx.fillStyle = "#1f2937";
    ctx.strokeStyle = "#39ff88";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, proj.radius * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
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
  if (running) { updateGame(dt); renderGame(); }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

function gameOver() {
  running = false;
  isFiring = false;
  geoNav.stopWatch();
  if (overlayTitle) overlayTitle.textContent = "تم اختراق المحيط";
  if (overlayDesc) overlayDesc.textContent = `النقاط: ${score} | الموجة: ${wave}`;
  if (startBtn) startBtn.textContent = "إعادة العملية";
  showOverlay();
}

throttleSlider?.addEventListener("input", (e) => {
  speedKmh = Math.min(1000, Math.max(0, Number(e.target.value) || 0));
  updateHud();
});

bgModeBtn?.addEventListener("click", () => {
  spaceMode = !spaceMode;
  bgModeBtn.textContent = spaceMode ? "الوضع: الفضاء" : "الوضع: كاميرا";
  videoEl?.classList.toggle("hidden", spaceMode);
});

gunBtn?.addEventListener("click", () => { currentWeapon = "gun"; gunBtn.classList.add("active"); missileBtn?.classList.remove("active"); });
missileBtn?.addEventListener("click", () => { currentWeapon = "missile"; missileBtn.classList.add("active"); gunBtn?.classList.remove("active"); });
fireBtn?.addEventListener("pointerdown", () => { isFiring = true; fireBtn.classList.add("firing"); fireWeapon(); });
window.addEventListener("pointerup", () => { isFiring = false; fireBtn?.classList.remove("firing"); });

startBtn?.addEventListener("click", async () => {
  health = 100; score = 0; wave = 1; missiles = 5;
  drones = []; particles = []; tracers = []; fighterTrail = [];
  updateHud();
  hideOverlay();
  running = true;
  lastSpawnTime = performance.now();
  spawnDrone();
  geoNav.startWatch(() => updateGeoHud());
  try { await sensors.init(); } catch (_) {}
  try { await startCamera(); } catch (_) {}
  try { sfx.ensureContext(); } catch (_) {}
});
