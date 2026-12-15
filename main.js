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

const cockpitOverlay = document.getElementById("cockpit-overlay");
const cockpitBtn = document.getElementById("cockpit-btn");
const viewModeBtn = document.getElementById("view-mode-btn");
const miniMapWrapper = document.getElementById("mini-map-wrapper");
const toggleMapSizeBtn = document.getElementById("toggle-map-size");

const healthBarEl = document.getElementById("health-bar");
const healthTextEl = document.getElementById("health-text");
const heatBarEl = document.getElementById("heat-bar");
const heatTextEl = document.getElementById("heat-text");
const scoreEl = document.getElementById("score-val");
const waveEl = document.getElementById("wave-val");
const missilesEl = document.getElementById("missiles-val");
const speedEl = document.getElementById("speed-val");
const altEl = document.getElementById("alt-val");
const altMarkerEl = document.getElementById("alt-marker");

const throttleSlider = document.getElementById("throttle-slider");
const altitudeSlider = document.getElementById("altitude-slider");
const sliderSpeedLbl = document.getElementById("slider-speed-lbl");
const sliderAltLbl = document.getElementById("slider-alt-lbl");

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
let health = 100, score = 0, wave = 1, missiles = 6;
let speedKmh = 550;       // 0 .. 1000 km/h
let altitudeM = 1200;     // 15m (قريب جداً من الأرض) .. 12000m (المدار العلوي)
let gunHeat = 0;          // 0 .. 100%
let gunOverheated = false;
let barrelAngle = 0;
let muzzleFlashTimer = 0;

// أوضاع المشهد: "earth" (مشاهد حية للأرض + الفضاء) أو "camera" (كاميرا الواقع المعزز)
let viewMode = "earth";
let cockpitVisible = true;
let currentWeapon = "gun", isFiring = false;
let lastShotTime = 0, lastSpawnTime = 0;
let groundScroll = 0;

let targets = [], particles = [], bullets = [], activeMissiles = [];
const stars = Array.from({ length: 95 }, () => ({
  x: (Math.random() - 0.5) * 2,
  y: (Math.random() - 0.5) * 2,
  z: Math.random()
}));

const VEHICLE_TYPES = [
  { id: "fighter", label: "مقاتلة F-16", hp: 40, speed: 7.5, score: 150, scale: 1.0 },
  { id: "heli", label: "مروحية Apache", hp: 30, speed: 4.5, score: 120, scale: 0.95 },
  { id: "bomber", label: "قاذفة ثقيلة", hp: 75, speed: 3.8, score: 250, scale: 1.35 }
];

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

function angleDiff(a, b) { return ((a - b + 540) % 360) - 180; }

function spawnVehicle() {
  const tpl = VEHICLE_TYPES[Math.floor(Math.random() * VEHICLE_TYPES.length)];
  const hpScaled = tpl.hp + (wave - 1) * 12;
  targets.push({
    type: tpl.id,
    label: tpl.label,
    yaw: Math.random() * 360,
    pitch: -8 + Math.random() * 44,
    distance: 4.5 + Math.random() * 1.4,
    hp: hpScaled,
    maxHp: hpScaled,
    speed: tpl.speed + wave * 0.7,
    scoreVal: tpl.score,
    baseScale: tpl.scale,
    phase: Math.random() * Math.PI * 2
  });
}

function projectToScreen(obj) {
  const speedFovBoost = (speedKmh / 1000) * 14;
  const fovH = 65 + speedFovBoost;
  const fovV = 50 + speedFovBoost * 0.75;

  const dYaw = angleDiff(obj.yaw, sensors.yaw);
  const dPitch = obj.pitch - sensors.pitch;
  if (Math.abs(dYaw) > fovH * 0.75 || Math.abs(dPitch) > fovV * 0.85) return null;

  const scale = Math.max(0.55, Math.min(1.65, (4.4 / obj.distance) * obj.baseScale));
  return {
    x: width * 0.5 + (dYaw / (fovH * 0.5)) * (width * 0.5),
    y: height * 0.48 - (dPitch / (fovV * 0.5)) * (height * 0.5),
    radius: 30 * scale,
    scale
  };
}

function createExplosion(x, y, big = false) {
  try { sfx.playExplosion(); } catch (_) {}
  const count = big ? 28 : 16;
  const colors = ["#ff9f0a", "#ff3b30", "#fde047", "#38bdf8"];
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.25;
    const sp = (big ? 2.5 : 1.8) + Math.random() * 5.2;
    particles.push({
      x, y,
      vx: Math.cos(angle) * sp,
      vy: Math.sin(angle) * sp,
      life: 1,
      size: big ? 5 : 3.5,
      color: colors[i % colors.length]
    });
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
    if (gunOverheated || now - lastShotTime < 95) return;
    lastShotTime = now;
    gunHeat = Math.min(100, gunHeat + 4.2);
    if (gunHeat >= 100) gunOverheated = true;

    barrelAngle += 0.9;
    muzzleFlashTimer = 0.055;
    try { sfx.playVulcanShot(); } catch (_) {}

    const cx = width * 0.5 + (Math.random() - 0.5) * 14;
    const cy = height * 0.48 + (Math.random() - 0.5) * 14;

    // طلقتان متوازيتان من سبطانات الرشاش
    bullets.push({ x: width * 0.46, y: height * 0.82, tx: cx - 6, ty: cy, progress: 0 });
    bullets.push({ x: width * 0.54, y: height * 0.82, tx: cx + 6, ty: cy, progress: 0 });

    for (let i = targets.length - 1; i >= 0; i--) {
      const proj = projectToScreen(targets[i]);
      if (!proj) continue;
      if (Math.hypot(proj.x - cx, proj.y - cy) <= proj.radius + 32) {
        targets[i].hp -= 14;
        if (targets[i].hp <= 0) {
          createExplosion(proj.x, proj.y, true);
          score += targets[i].scoreVal;
          targets.splice(i, 1);
          if (score % 600 < 150) {
            wave += 1;
            missiles = Math.min(10, missiles + 2);
            health = Math.min(100, health + 12);
          }
        }
        break;
      }
    }
  } else if (currentWeapon === "missile") {
    if (missiles <= 0 || now - lastShotTime < 480) return;
    lastShotTime = now;
    missiles -= 1;
    try { sfx.playMissileLaunch(); } catch (_) {}
    try { if (navigator.vibrate) navigator.vibrate(65); } catch (_) {}

    let lockedTarget = null;
    let bestDist = 34;
    for (const t of targets) {
      const dist = Math.hypot(angleDiff(t.yaw, sensors.yaw), t.pitch - sensors.pitch);
      if (dist < bestDist) {
        bestDist = dist;
        lockedTarget = t;
      }
    }

    activeMissiles.push({
      x: width * 0.5,
      y: height * 0.84,
      target: lockedTarget,
      life: 1.6,
      smoke: []
    });
  }

  updateHud();
}

function updateHud() {
  if (healthBarEl) healthBarEl.style.width = `${health}%`;
  if (healthTextEl) healthTextEl.textContent = `${Math.round(health)}%`;
  if (heatBarEl) heatBarEl.style.width = `${Math.round(gunHeat)}%`;
  if (heatTextEl) heatTextEl.textContent = gunOverheated ? "سخونة!" : `${Math.round(gunHeat)}%`;
  if (scoreEl) scoreEl.textContent = score;
  if (waveEl) waveEl.textContent = wave;
  if (missilesEl) missilesEl.textContent = missiles;
  if (speedEl) speedEl.textContent = speedKmh;
  if (altEl) altEl.textContent = altitudeM;
  if (altMarkerEl) altMarkerEl.textContent = `${altitudeM}m`;

  const st = geoNav.getStatus(speedKmh);
  if (moroccoDistEl) moroccoDistEl.textContent = `${st.distanceKm} كم`;
  if (moroccoEtaEl) moroccoEtaEl.textContent = st.etaText;
  if (gpsCoordsEl) {
    gpsCoordsEl.textContent = `${st.hasRealFix ? "GPS" : "SIM"}: ${st.lat.toFixed(3)}, ${st.lng.toFixed(3)}`;
  }
}

function updateGame(dt) {
  // تبريد الرشاش تدريجياً
  if (!isFiring || currentWeapon !== "gun" || gunOverheated) {
    gunHeat = Math.max(0, gunHeat - dt * 26);
    if (gunOverheated && gunHeat <= 25) gunOverheated = false;
  }
  if (muzzleFlashTimer > 0) muzzleFlashTimer = Math.max(0, muzzleFlashTimer - dt);

  if (isFiring && currentWeapon === "gun") fireWeapon();

  // تحديث الموقع الحقيقي على الخريطة نحو المغرب حسب السرعة
  geoNav.advanceFlight(speedKmh, dt);
  sfx.updateEngineSpeed(speedKmh);

  // تمرير التضاريس الأرضية بسرعة تتناسب طردياً مع السرعة وعكسياً مع الارتفاع!
  const proximityBoost = Math.max(0.25, 2200 / Math.max(120, altitudeM));
  groundScroll += (speedKmh / 1000) * dt * 420 * proximityBoost;

  // توليد المركبات المعادية
  if (performance.now() - lastSpawnTime > Math.max(1300, 2700 - wave * 150) && targets.length < 5 + wave) {
    lastSpawnTime = performance.now();
    spawnVehicle();
  }

  let hasLock = false;
  for (let i = targets.length - 1; i >= 0; i--) {
    const t = targets[i];
    t.phase += dt * 3.5;
    t.distance -= t.speed * 0.02 * dt;
    t.yaw = sensors.normalizeAngle(t.yaw + Math.sin(t.phase) * 7 * dt);

    if (Math.hypot(angleDiff(t.yaw, sensors.yaw), t.pitch - sensors.pitch) < 19) {
      hasLock = true;
    }
    if (t.distance <= 0.45) {
      targets.splice(i, 1);
      triggerDamage();
    }
  }
  if (reticleEl) reticleEl.classList.toggle("locked", hasLock);

  // تحديث طلقات الرشاش
  for (let i = bullets.length - 1; i >= 0; i--) {
    bullets[i].progress += dt * 11;
    if (bullets[i].progress >= 1) bullets.splice(i, 1);
  }

  // تحديث الصواريخ الموجهة
  for (let i = activeMissiles.length - 1; i >= 0; i--) {
    const m = activeMissiles[i];
    m.life -= dt;
    let tx = width * 0.5;
    let ty = height * 0.35;

    if (m.target && targets.includes(m.target)) {
      const proj = projectToScreen(m.target);
      if (proj) {
        tx = proj.x;
        ty = proj.y;
      }
    }

    m.x += (tx - m.x) * Math.min(1, dt * 7.5);
    m.y += (ty - m.y) * Math.min(1, dt * 7.5);
    m.smoke.push({ x: m.x, y: m.y, life: 1 });
    if (m.smoke.length > 18) m.smoke.shift();

    if (m.target && targets.includes(m.target) && Math.hypot(tx - m.x, ty - m.y) < 26) {
      createExplosion(tx, ty, true);
      score += m.target.scoreVal;
      const idx = targets.indexOf(m.target);
      if (idx !== -1) targets.splice(idx, 1);
      activeMissiles.splice(i, 1);
      continue;
    }

    if (m.life <= 0) {
      createExplosion(m.x, m.y, false);
      activeMissiles.splice(i, 1);
    }
  }

  particles.forEach((p) => { p.x += p.vx; p.y += p.vy; p.life -= dt * 2.2; });
  particles = particles.filter((p) => p.life > 0);

  updateHud();
}

/* رسم مشاهد الأرض الحية من الأعلى + الفضاء مع الإحساس بالسرعة والارتفاع */
function drawLiveEarthAndSky() {
  if (viewMode !== "earth") return;

  // نسبة الارتفاع: 0 = قريب جداً من الأرض (15م)، 1 = الفضاء الخارجي (12000م)
  const altRatio = Math.min(1, Math.max(0, (altitudeM - 15) / 11985));
  const horizonY = height * (0.42 + (sensors.pitch / 120) * 0.35);

  // 1. السماء / الفضاء حسب الارتفاع
  const skyGrad = ctx.createLinearGradient(0, 0, 0, Math.max(10, horizonY));
  if (altRatio > 0.55) {
    skyGrad.addColorStop(0, "#02040a");
    skyGrad.addColorStop(1, "#0b2545");
  } else {
    skyGrad.addColorStop(0, "#081c3a");
    skyGrad.addColorStop(1, "#38bdf8");
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. خطوط النجوم والاندفاع (Warp Streaks) لإعطاء إحساس حقيقي بسرعة 1000 كم/س
  const speedRatio = speedKmh / 1000;
  const cx = width * 0.5;
  const cy = height * 0.45;
  for (const s of stars) {
    s.z -= dtSpeedStar(speedRatio);
    if (s.z <= 0.02) {
      s.z = 1;
      s.x = (Math.random() - 0.5) * 2;
      s.y = (Math.random() - 0.5) * 2;
    }
    const sx = cx + (s.x / s.z) * width * 0.45;
    const sy = cy + (s.y / s.z) * height * 0.45;
    const prevZ = Math.min(1, s.z + 0.03 + speedRatio * 0.14);
    const px = cx + (s.x / prevZ) * width * 0.45;
    const py = cy + (s.y / prevZ) * height * 0.45;

    ctx.strokeStyle = `rgba(224, 242, 254, ${0.25 + altRatio * 0.65})`;
    ctx.lineWidth = Math.max(1, (1 - s.z) * (1.2 + speedRatio * 2.2));
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(sx, sy);
    ctx.stroke();
  }

  // 3. الأرض الحية المتدرجة (تضاريس + شبكة ملاحة + طرق/أنهار)
  if (horizonY < height) {
    const earthGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    if (altRatio > 0.75) {
      // انحناء الأرض من الفضاء
      earthGrad.addColorStop(0, "#1d4ed8");
      earthGrad.addColorStop(0.25, "#0f766e");
      earthGrad.addColorStop(1, "#064e3b");
    } else {
      // مشهد أرضي قريب وحي (صحراء/سهول متوسطية خضراء وذهبية)
      earthGrad.addColorStop(0, "#0284c7");
      earthGrad.addColorStop(0.14, "#3f6212");
      earthGrad.addColorStop(0.55, "#4d7c0f");
      earthGrad.addColorStop(1, "#713f12");
    }
    ctx.fillStyle = earthGrad;
    ctx.fillRect(0, horizonY, width, height - horizonY);

    // خطوط المنظور الأرضية المتحركة بسرعة الطائرة
    const groundHeight = height - horizonY;
    const rows = 12;
    ctx.strokeStyle = altRatio < 0.35 ? "rgba(254, 240, 138, 0.28)" : "rgba(56, 189, 248, 0.22)";
    ctx.lineWidth = 1.2;

    for (let r = 0; r < rows; r++) {
      const t = ((r / rows) + (groundScroll % 100) / 100) % 1;
      const y = horizonY + Math.pow(t, 2.1) * groundHeight;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // خطوط طولية تتباعد نحو الأسفل لإبراز الاندفاع فوق الأرض
    const cols = 10;
    const yawShift = ((sensors.yaw % 36) / 36) * (width / cols);
    for (let c = -cols; c <= cols * 2; c++) {
      const topX = cx + (c - cols * 0.5) * 28 - yawShift * 0.3;
      const botX = cx + (c - cols * 0.5) * 145 - yawShift * 1.5;
      ctx.beginPath();
      ctx.moveTo(topX, horizonY);
      ctx.lineTo(botX, height);
      ctx.stroke();
    }

    // وهج الغلاف الجوي عند الأفق
    const glow = ctx.createLinearGradient(0, horizonY - 14, 0, horizonY + 18);
    glow.addColorStop(0, "rgba(56, 189, 248, 0)");
    glow.addColorStop(0.5, "rgba(125, 211, 252, 0.45)");
    glow.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, horizonY - 14, width, 32);
  }
}

function dtSpeedStar(speedRatio) {
  return 0.002 + speedRatio * 0.028;
}

/* رسم المركبات الحقيقية (مقاتلة نفاثة، مروحية هجومية، قاذفة ثقيلة) */
function drawRealVehicle(t, proj) {
  ctx.save();
  ctx.translate(proj.x, proj.y);
  const r = proj.radius;

  if (t.type === "fighter") {
    // لهب المحرك النفاث
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.arc(0, r * 0.25, r * 0.22, 0, Math.PI * 2);
    ctx.fill();

    // جسم المقاتلة وأجنحة الدلتا
    ctx.fillStyle = "#334155";
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.85);
    ctx.lineTo(r * 0.22, -r * 0.15);
    ctx.lineTo(r * 1.15, r * 0.35);
    ctx.lineTo(r * 0.28, r * 0.45);
    ctx.lineTo(r * 0.45, r * 0.8);
    ctx.lineTo(0, r * 0.55);
    ctx.lineTo(-r * 0.45, r * 0.8);
    ctx.lineTo(-r * 0.28, r * 0.45);
    ctx.lineTo(-r * 1.15, r * 0.35);
    ctx.lineTo(-r * 0.22, -r * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // قمرة المقاتلة المعادية
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.22, r * 0.1, r * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (t.type === "heli") {
    // جسم المروحية الهجومية
    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = "#39ff88";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.42, r * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // أجنحة التسليح الجانبية
    ctx.fillStyle = "#475569";
    ctx.fillRect(-r * 0.9, -r * 0.08, r * 1.8, r * 0.16);

    // المروحة العلوية الدوارة
    const bladeW = Math.cos(performance.now() * 0.03) * r * 1.35;
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-bladeW, -r * 0.2);
    ctx.lineTo(bladeW, -r * 0.2);
    ctx.stroke();
  } else {
    // قاذفة ثقيلة
    ctx.fillStyle = "#1f2937";
    ctx.strokeStyle = "#f87171";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.5);
    ctx.lineTo(r * 1.45, r * 0.2);
    ctx.lineTo(r * 1.35, r * 0.42);
    ctx.lineTo(r * 0.25, r * 0.35);
    ctx.lineTo(0, r * 0.65);
    ctx.lineTo(-r * 0.25, r * 0.35);
    ctx.lineTo(-r * 1.35, r * 0.42);
    ctx.lineTo(-r * 1.45, r * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // شريط صحة المركبة واسمها
  const hpRatio = Math.max(0, t.hp / t.maxHp);
  ctx.fillStyle = "rgba(0,0,0,0.7)";
  ctx.fillRect(-26, -r - 16, 52, 5);
  ctx.fillStyle = "#ef4444";
  ctx.fillRect(-26, -r - 16, 52 * hpRatio, 5);

  ctx.fillStyle = "#e2e8f0";
  ctx.font = "bold 10px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(t.label, 0, -r - 21);

  ctx.restore();
}

/* رسم مدفعي الرشاش الدوارين في أسفل الشاشة لإحساس الأسلحة الحقيقية */
function drawVulcanCannons() {
  const positions = [width * 0.34, width * 0.66];
  for (const gx of positions) {
    const gy = height * 0.86;
    ctx.save();
    ctx.translate(gx, gy);

    // قاعدة المدفع
    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 2;
    ctx.fillRect(-14, -10, 28, 42);
    ctx.strokeRect(-14, -10, 28, 42);

    // سبطانات دوارة
    const offset = Math.sin(barrelAngle) * 4;
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(-7 + offset * 0.4, -34, 4, 26);
    ctx.fillRect(3 - offset * 0.4, -34, 4, 26);

    // وميض الإطلاق الفوهي
    if (muzzleFlashTimer > 0) {
      ctx.fillStyle = "rgba(253, 224, 71, 0.9)";
      ctx.beginPath();
      ctx.arc(0, -40, 14 + Math.random() * 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawRadar() {
  if (!radarCanvas || !radarCtx) return;
  const size = radarCanvas.width, r = size / 2;
  radarCtx.clearRect(0, 0, size, size);
  radarCtx.strokeStyle = "rgba(57, 255, 136, 0.28)";
  radarCtx.lineWidth = 1;
  radarCtx.beginPath();
  radarCtx.arc(r, r, r * 0.45, 0, Math.PI * 2);
  radarCtx.arc(r, r, r * 0.86, 0, Math.PI * 2);
  radarCtx.moveTo(r, r);
  radarCtx.lineTo(r, 6);
  radarCtx.stroke();

  for (const t of targets) {
    const relYaw = (angleDiff(t.yaw, sensors.yaw) * Math.PI) / 180;
    const distNorm = Math.min(0.85, (t.distance / 5.5) * 0.85);
    radarCtx.fillStyle = "#ff3b30";
    radarCtx.beginPath();
    radarCtx.arc(r + Math.sin(relYaw) * r * distNorm, r - Math.cos(relYaw) * r * distNorm, 3.6, 0, Math.PI * 2);
    radarCtx.fill();
  }
}

function renderGame() {
  if (!ctx) return;
  ctx.save();

  // اهتزاز قمرة القيادة عند السرعات العالية (فوق 650 كم/س)
  if (speedKmh > 650) {
    const shake = ((speedKmh - 650) / 350) * 3.2;
    ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  }

  ctx.clearRect(0, 0, width, height);
  drawLiveEarthAndSky();

  // رسم الرصاصات الحارقة للرشاش
  for (const b of bullets) {
    const x1 = b.x + (b.tx - b.x) * b.progress;
    const y1 = b.y + (b.ty - b.y) * b.progress;
    const p2 = Math.min(1, b.progress + 0.24);
    const x2 = b.x + (b.tx - b.x) * p2;
    const y2 = b.y + (b.ty - b.y) * p2;

    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  // رسم الصواريخ الموجهة وذيل الدخان
  for (const m of activeMissiles) {
    for (let i = 1; i < m.smoke.length; i++) {
      ctx.strokeStyle = `rgba(226, 232, 240, ${(i / m.smoke.length) * 0.7})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(m.smoke[i - 1].x, m.smoke[i - 1].y);
      ctx.lineTo(m.smoke[i].x, m.smoke[i].y);
      ctx.stroke();
    }
    ctx.fillStyle = "#ff5252";
    ctx.beginPath();
    ctx.arc(m.x, m.y, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // رسم المركبات الحقيقية
  for (const t of targets) {
    const proj = projectToScreen(t);
    if (proj) drawRealVehicle(t, proj);
  }

  // الانفجارات
  for (const p of particles) {
    ctx.fillStyle = p.color;
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  drawVulcanCannons();
  ctx.restore();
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
  geoNav.stopWatch();
  if (overlayTitle) overlayTitle.textContent = "تم اختراق المحيط الجوي";
  if (overlayDesc) overlayDesc.textContent = `النقاط: ${score} | الموجة: ${wave} | الارتفاع: ${altitudeM}م`;
  if (startBtn) startBtn.textContent = "إعادة التحليق والعملية";
  showOverlay();
}

/* أحداث التحكم في السرعة والارتفاع والواجهة */
throttleSlider?.addEventListener("input", (e) => {
  speedKmh = Math.min(1000, Math.max(0, Number(e.target.value) || 0));
  if (sliderSpeedLbl) sliderSpeedLbl.textContent = speedKmh;
  updateHud();
});

altitudeSlider?.addEventListener("input", (e) => {
  altitudeM = Math.min(12000, Math.max(15, Number(e.target.value) || 15));
  if (sliderAltLbl) sliderAltLbl.textContent = altitudeM;
  updateHud();
});

cockpitBtn?.addEventListener("click", () => {
  cockpitVisible = !cockpitVisible;
  cockpitOverlay?.classList.toggle("cockpit-hidden", !cockpitVisible);
  cockpitBtn.classList.toggle("active", cockpitVisible);
  cockpitBtn.textContent = cockpitVisible ? "قمرة القيادة: ظاهرة" : "قمرة القيادة: مخفية";
});

viewModeBtn?.addEventListener("click", () => {
  viewMode = viewMode === "earth" ? "camera" : "earth";
  viewModeBtn.textContent = viewMode === "earth" ? "المشهد: الأرض الحية" : "المشهد: كاميرا AR";
  videoEl?.classList.toggle("hidden", viewMode === "earth");
});

toggleMapSizeBtn?.addEventListener("click", () => {
  const isExpanded = miniMapWrapper?.classList.toggle("map-expanded");
  miniMapWrapper?.classList.toggle("map-mini", !isExpanded);
  toggleMapSizeBtn.textContent = isExpanded ? "تصغير" : "تكبير";
  geoNav.invalidateMapSize();
});

gunBtn?.addEventListener("click", () => {
  currentWeapon = "gun";
  gunBtn.classList.add("active");
  missileBtn?.classList.remove("active");
});

missileBtn?.addEventListener("click", () => {
  currentWeapon = "missile";
  missileBtn.classList.add("active");
  gunBtn?.classList.remove("active");
});

fireBtn?.addEventListener("pointerdown", () => {
  isFiring = true;
  fireBtn.classList.add("firing");
  fireWeapon();
});

window.addEventListener("pointerup", () => {
  isFiring = false;
  fireBtn?.classList.remove("firing");
});

startBtn?.addEventListener("click", async () => {
  health = 100;
  score = 0;
  wave = 1;
  missiles = 6;
  gunHeat = 0;
  gunOverheated = false;
  targets = [];
  particles = [];
  bullets = [];
  activeMissiles = [];

  hideOverlay();
  running = true;
  lastSpawnTime = performance.now();
  spawnVehicle();

  geoNav.initMap("tactical-map");
  geoNav.startWatch(() => updateHud());
  updateHud();

  try { await sensors.init(); } catch (_) {}
  try { await startCamera(); } catch (_) {}
  try {
    sfx.ensureContext();
    sfx.startEngineHum();
    sfx.updateEngineSpeed(speedKmh);
  } catch (_) {}
});
