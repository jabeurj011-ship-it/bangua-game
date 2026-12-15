import { SensorManager } from "./sensors.js";
import { sfx } from "./audio.js";
import { GeoNavigation } from "./geo-nav.js";
import { MissionManager } from "./mission-manager.js";
import { ProgressStore } from "./progress-store.js";
import { CinematicDirector } from "./cinematic-director.js";
import { getMobilePerformanceProfile } from "./mobile-performance.js";

const videoEl = document.getElementById("camera-video");
const canvasEl = document.getElementById("game-canvas");
const cinematicCanvas = document.getElementById("cinematic-canvas");
const worldModeSelect = document.getElementById("world-mode");
const missionCitySelect = document.getElementById("mission-city");
const campaignMissionSelect = document.getElementById("campaign-mission");
const campaignMissionField = document.getElementById("campaign-mission-field");
const campaignProgressEl = document.getElementById("campaign-progress");
const skipCinematicBtn = document.getElementById("skip-cinematic-btn");
let cinematicScene = null;
let worldMode = "gps";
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
const mapLayerBtn = document.getElementById("map-layer-btn");
const mapTitleEl = document.getElementById("map-title");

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
const missionManager = new MissionManager();
const progressStore = new ProgressStore();
const mobileProfile = getMobilePerformanceProfile();
let activeCampaign = false;
let activeMission = null;
let missionElapsed = 0;
let campaignLaunchApproved = false;
let cinematicLaunchPending = false;
let introPlaying = false;
const cinematicDirector = new CinematicDirector({
  onCue: (cue) => {
    if (overlayTitle) overlayTitle.textContent = cue.title || "BANGUA — إحاطة المهمة";
    if (overlayDesc) overlayDesc.textContent = cue.text || "";
  },
  onFinish: () => {
    const shouldLaunch = cinematicLaunchPending;
    introPlaying = false;
    cinematicLaunchPending = false;
    overlayEl?.classList.remove("cinematic-briefing");
    skipCinematicBtn?.classList.add("hidden");
    if (shouldLaunch) {
      campaignLaunchApproved = true;
      startBtn?.click();
    }
  }
});

function refreshCampaignProgress() {
  const progress = progressStore.load();
  if (campaignProgressEl) {
    campaignProgressEl.textContent = `تقدّم الحملة: ${progress.completed.length} / 3 مهمات`;
  }
}
refreshCampaignProgress();

worldModeSelect?.addEventListener("change", () => {
  const campaign = worldModeSelect.value === "campaign";
  if (campaignMissionField) campaignMissionField.classList.toggle("hidden", !campaign);
  const cityLabel = document.querySelector('label[for="mission-city"]');
  if (missionCitySelect) missionCitySelect.classList.toggle("hidden", campaign || worldModeSelect.value === "gps");
  cityLabel?.classList.toggle("hidden", campaign || worldModeSelect.value === "gps");
  if (startBtn) startBtn.textContent = campaign ? "بدء الطلعة التدريبية" : "بدء الطيران والقتال";
});
worldModeSelect?.dispatchEvent(new Event("change"));

let width = 0, height = 0, running = false;
let health = 100, score = 0, wave = 1, missiles = 6;
let speedKmh = 600;
let altitudeM = 1500;
let gunHeat = 0, gunOverheated = false;
let barrelAngle = 0, muzzleFlashTimer = 0;

// موقع التصويب المباشر بالإصبع على الشاشة
let aimScreenX = null;
let aimScreenY = null;

// "map" = مشاهد خريطة الأقمار الصناعية الحية كخلفية، "camera" = كاميرا AR
let viewMode = "cinematic";
let cockpitVisible = true;
let currentWeapon = "gun", isFiring = false;
let lastShotTime = 0, lastSpawnTime = 0;
let groundScroll = 0;

let targets = [], particles = [], bullets = [], activeMissiles = [];

const AIRCRAFT_TYPES = [
  { id: "f16", label: "مقاتلة F-16", hp: 40, speed: 7.5, score: 150, scale: 1.0 },
  { id: "su57", label: "مقاتلة شبحية Su-57", hp: 55, speed: 8.8, score: 200, scale: 1.1 },
  { id: "bomber", label: "قاذفة B-2", hp: 80, speed: 4.2, score: 260, scale: 1.38 }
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
  if (aimScreenX === null || aimScreenY === null) {
    aimScreenX = width * 0.5;
    aimScreenY = height * 0.5;
    positionReticle(aimScreenX, aimScreenY);
  }
}
window.addEventListener("resize", resize);
resize();

function positionReticle(x, y) {
  aimScreenX = Math.max(24, Math.min(width - 24, x));
  aimScreenY = Math.max(60, Math.min(height - 70, y));
  if (reticleEl) {
    reticleEl.style.left = `${aimScreenX}px`;
    reticleEl.style.top = `${aimScreenY}px`;
    reticleEl.style.transform = "translate(-50%, -50%)";
  }
}

/* جعل الخريطة الحية تملأ الخلفية عند اختيار وضع "خريطة حية" أو تبقى في النافذة المصغرة */
function applyViewMode() {
  if (!miniMapWrapper || !viewModeBtn || !videoEl) return;
  if (viewMode === "map") {
    cinematicCanvas?.classList.add("hidden");
    videoEl.classList.add("hidden");
    miniMapWrapper.classList.remove("map-mini", "map-expanded");
    Object.assign(miniMapWrapper.style,{top:"0px",left:"0px",width:"100vw",height:"100vh",borderRadius:"0px",zIndex:"1",pointerEvents:"none"});
    viewModeBtn.textContent = "المشهد: خريطة الأقمار";
  } else if (viewMode === "camera") {
    cinematicCanvas?.classList.add("hidden");
    miniMapWrapper.style.zIndex = "7"; miniMapWrapper.style.pointerEvents = "auto";
    miniMapWrapper.style.borderRadius = "10px"; miniMapWrapper.classList.add("map-mini");
    miniMapWrapper.style.top = "118px"; miniMapWrapper.style.left = "10px";
    miniMapWrapper.style.width = ""; miniMapWrapper.style.height = "";
    videoEl.classList.remove("hidden"); viewModeBtn.textContent = "المشهد: كاميرا AR";
  } else {
    videoEl.classList.add("hidden"); cinematicCanvas?.classList.remove("hidden");
    miniMapWrapper.style.zIndex = "7"; miniMapWrapper.style.pointerEvents = "auto";
    miniMapWrapper.style.borderRadius = "10px"; miniMapWrapper.classList.add("map-mini");
    miniMapWrapper.style.top = "118px"; miniMapWrapper.style.left = "10px";
    miniMapWrapper.style.width = ""; miniMapWrapper.style.height = "";
    viewModeBtn.textContent = "المشهد: سينمائي 3D";
  }
  viewModeBtn.classList.toggle("active", viewMode === "cinematic");
  geoNav.invalidateMapSize();
}

async function startCamera() {
  if (!videoEl || !navigator.mediaDevices?.getUserMedia) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    videoEl.srcObject = stream;
  } catch (_) {}
}

function angleDiff(a, b) { return ((a - b + 540) % 360) - 180; }

function spawnAircraft() {
  const tpl = AIRCRAFT_TYPES[Math.floor(Math.random() * AIRCRAFT_TYPES.length)];
  const hpScaled = tpl.hp + (wave - 1) * 12;
  targets.push({
    type: tpl.id,
    label: tpl.label,
    yaw: Math.random() * 360,
    pitch: -8 + Math.random() * 44,
    distance: 4.2 + Math.random() * 1.4,
    hp: hpScaled,
    maxHp: hpScaled,
    speed: tpl.speed + wave * 0.7,
    scoreVal: tpl.score,
    baseScale: tpl.scale,
    phase: Math.random() * Math.PI * 2
  });
}

function projectToScreen(obj) {
  const dYaw = angleDiff(obj.yaw, sensors.yaw);
  const dPitch = obj.pitch - sensors.pitch;
  if (Math.abs(dYaw) > 48 || Math.abs(dPitch) > 42) return null;
  const scale = Math.max(0.6, Math.min(1.65, (4.3 / obj.distance) * obj.baseScale));
  return {
    x: width * 0.5 + (dYaw / 32.5) * (width * 0.5),
    y: height * 0.48 - (dPitch / 25) * (height * 0.5),
    radius: 32 * scale,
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
  const ax = aimScreenX ?? width * 0.5;
  const ay = aimScreenY ?? height * 0.5;

  if (currentWeapon === "gun") {
    if (gunOverheated || now - lastShotTime < 95) return;
    lastShotTime = now;
    gunHeat = Math.min(100, gunHeat + 4.2);
    if (gunHeat >= 100) gunOverheated = true;

    barrelAngle += 0.9;
    muzzleFlashTimer = 0.055;
    try { sfx.playVulcanShot(); } catch (_) {}

    const tx = ax + (Math.random() - 0.5) * 12;
    const ty = ay + (Math.random() - 0.5) * 12;

    bullets.push({ x: width * 0.34, y: height * 0.85, tx: tx - 5, ty, progress: 0 });
    bullets.push({ x: width * 0.66, y: height * 0.85, tx: tx + 5, ty, progress: 0 });

    for (let i = targets.length - 1; i >= 0; i--) {
      const proj = projectToScreen(targets[i]);
      if (!proj) continue;
      if (Math.hypot(proj.x - tx, proj.y - ty) <= proj.radius + 36) {
        targets[i].hp -= 15;
        if (targets[i].hp <= 0) {
          createExplosion(proj.x, proj.y, true);
          score += targets[i].scoreVal;
          targets.splice(i, 1);
          if (score % 600 < 200) {
            wave += 1;
            missiles = Math.min(10, missiles + 2);
            health = Math.min(100, health + 12);
          }
        }
        break;
      }
    }
  } else if (currentWeapon === "missile") {
    if (missiles <= 0 || now - lastShotTime < 460) return;
    lastShotTime = now;
    missiles -= 1;
    try { sfx.playMissileLaunch(); } catch (_) {}
    try { if (navigator.vibrate) navigator.vibrate(65); } catch (_) {}

    let lockedTarget = null;
    let bestDist = 85;
    for (const t of targets) {
      const proj = projectToScreen(t);
      if (!proj) continue;
      const dist = Math.hypot(proj.x - ax, proj.y - ay);
      if (dist < bestDist) {
        bestDist = dist;
        lockedTarget = t;
      }
    }

    activeMissiles.push({
      x: width * 0.5,
      y: height * 0.84,
      target: lockedTarget,
      destX: ax,
      destY: ay,
      life: 1.5,
      smoke: []
    });
  }

  updateHud();
}

function updateMissionObjective() {
  const panel = document.getElementById("mission-objective");
  if (!panel || !activeCampaign || !activeMission) { panel?.classList.add("hidden"); return; }
  panel.classList.remove("hidden");
  const escort = activeMission.type === "escort";
  const goal = escort ? 75 : (activeMission.type === "recon" ? 600 : 300);
  const current = escort ? missionElapsed : score;
  const ratio = Math.max(0, Math.min(1, current / goal));
  const title = escort ? "حافظ على المرافقة حتى اكتمال العبور" : (activeMission.type === "recon" ? "اجمع بيانات الاستطلاع — 600 نقطة" : "أكمل التدريب — 300 نقطة");
  const fmt = (seconds) => String(Math.floor(seconds / 60)).padStart(2,"0") + ":" + String(Math.floor(seconds % 60)).padStart(2,"0");
  const timer = document.getElementById("objective-timer");
  const label = document.getElementById("objective-title");
  const progress = document.getElementById("objective-progress");
  const fill = document.getElementById("objective-fill");
  if (timer) timer.textContent = escort ? fmt(Math.max(0, goal - missionElapsed)) : fmt(missionElapsed);
  if (label) label.textContent = title;
  if (progress) progress.textContent = escort ? Math.floor(current) + " / " + goal + " ثانية" : Math.min(score, goal) + " / " + goal;
  if (fill) fill.style.width = (ratio * 100) + "%";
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

  updateMissionObjective();
  const st = geoNav.getStatus(speedKmh);
  if (worldMode === "campaign") {
    if (moroccoDistEl) moroccoDistEl.textContent = "منطقة تدريب خيالية";
    if (moroccoEtaEl) moroccoEtaEl.textContent = "GPS غير مطلوب";
    if (gpsCoordsEl) gpsCoordsEl.textContent = "CAMPAIGN MODE — OFFLINE READY";
  } else {
    if (moroccoDistEl) moroccoDistEl.textContent = worldMode === "mission" ? `${st.distanceKm} كم` : "موقعك الحالي";
    if (moroccoEtaEl) moroccoEtaEl.textContent = worldMode === "mission" ? st.etaText : (st.hasRealFix ? "GPS مباشر" : "بانتظار GPS");
    if (gpsCoordsEl) {
      const source = worldMode === "mission" ? "MISSION" : (st.hasRealFix ? "GPS LIVE" : "GPS WAIT");
      gpsCoordsEl.textContent = `${source}: ${st.lat.toFixed(5)}, ${st.lng.toFixed(5)}`;
    }
  }
}

function updateGame(dt) {
  if (!isFiring || currentWeapon !== "gun" || gunOverheated) {
    gunHeat = Math.max(0, gunHeat - dt * 26);
    if (gunOverheated && gunHeat <= 25) gunOverheated = false;
  }
  if (muzzleFlashTimer > 0) muzzleFlashTimer = Math.max(0, muzzleFlashTimer - dt);
  if (isFiring && currentWeapon === "gun") fireWeapon();

  if (worldMode === "mission") geoNav.advanceFlight(speedKmh, dt);
  if (activeCampaign) missionElapsed += dt;
  sfx.updateEngineSpeed(speedKmh);

  const proximityBoost = Math.max(0.25, 2200 / Math.max(120, altitudeM));
  groundScroll += (speedKmh / 1000) * dt * 420 * proximityBoost;

  if (performance.now() - lastSpawnTime > Math.max(1300, 2600 - wave * 150) && targets.length < 5 + wave) {
    lastSpawnTime = performance.now();
    spawnAircraft();
  }

  const ax = aimScreenX ?? width * 0.5;
  const ay = aimScreenY ?? height * 0.5;
  let hasLock = false;

  for (let i = targets.length - 1; i >= 0; i--) {
    const t = targets[i];
    t.phase += dt * 3.5;
    t.distance -= t.speed * 0.02 * dt;
    t.yaw = sensors.normalizeAngle(t.yaw + Math.sin(t.phase) * 7 * dt);

    const proj = projectToScreen(t);
    if (proj && Math.hypot(proj.x - ax, proj.y - ay) < proj.radius + 26) {
      hasLock = true;
    }

    if (t.distance <= 0.45) {
      targets.splice(i, 1);
      triggerDamage();
    }
  }
  if (reticleEl) reticleEl.classList.toggle("locked", hasLock);

  for (let i = bullets.length - 1; i >= 0; i--) {
    bullets[i].progress += dt * 11;
    if (bullets[i].progress >= 1) bullets.splice(i, 1);
  }

  for (let i = activeMissiles.length - 1; i >= 0; i--) {
    const m = activeMissiles[i];
    m.life -= dt;
    let tx = m.destX;
    let ty = m.destY;

    if (m.target && targets.includes(m.target)) {
      const proj = projectToScreen(m.target);
      if (proj) { tx = proj.x; ty = proj.y; }
    }

    m.x += (tx - m.x) * Math.min(1, dt * 8.5);
    m.y += (ty - m.y) * Math.min(1, dt * 8.5);
    m.smoke.push({ x: m.x, y: m.y, life: 1 });
    if (m.smoke.length > 18) m.smoke.shift();

    if (m.target && targets.includes(m.target) && Math.hypot(tx - m.x, ty - m.y) < 28) {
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
  if (activeCampaign && activeMission) {
    const objectiveComplete = activeMission.type === "escort" ? missionElapsed >= 75 : (activeMission.type === "recon" ? score >= 600 : score >= 300);
    if (objectiveComplete) completeCampaignMission();
  }
}

/* خطوط سرعة جوية شفافة فوق صور الأقمار الصناعية لإعطاء إحساس الحركة دون حجب الخريطة */
function drawSpeedSlipstream() {
  const speedRatio = speedKmh / 1000;
  if (speedRatio <= 0.05) return;

  const linesCount = Math.floor(8 + speedRatio * 20);
  ctx.strokeStyle = `rgba(224, 242, 254, ${0.08 + speedRatio * 0.22})`;
  ctx.lineWidth = 1.2 + speedRatio * 1.4;

  for (let i = 0; i < linesCount; i++) {
    const seed = (i * 97.3 + groundScroll * 2.4) % (width + height);
    const x = (seed * 1.37) % width;
    const y = ((seed * 0.73 + groundScroll * 1.8) % height + height) % height;
    const len = 18 + speedRatio * 68;

    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (x - width * 0.5) * 0.08, y + len);
    ctx.stroke();
  }
}

/* رسم طائرات حربية حقيقية بتفاصيل الأجنحة والمحركات والذيل */
function drawRealFighterJet(t, proj) {
  ctx.save();
  ctx.translate(proj.x, proj.y);
  const r = proj.radius;

  if (t.type === "f16") {
    // لهب العادم الخلفي
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.moveTo(-r * 0.14, r * 0.65);
    ctx.lineTo(r * 0.14, r * 0.65);
    ctx.lineTo(0, r * 1.15);
    ctx.closePath();
    ctx.fill();

    // الأجنحة الرئيسية والذيل المائل
    ctx.fillStyle = "#475569";
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.95);
    ctx.lineTo(r * 0.2, -r * 0.15);
    ctx.lineTo(r * 1.22, r * 0.32);
    ctx.lineTo(r * 0.26, r * 0.45);
    ctx.lineTo(r * 0.55, r * 0.82);
    ctx.lineTo(0, r * 0.62);
    ctx.lineTo(-r * 0.55, r * 0.82);
    ctx.lineTo(-r * 0.26, r * 0.45);
    ctx.lineTo(-r * 1.22, r * 0.32);
    ctx.lineTo(-r * 0.2, -r * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // قمرة القيادة الزجاجية
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.28, r * 0.11, r * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (t.type === "su57") {
    // مقاتلة شبحية بأجنحة مدمجة ومحركين
    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = "#39ff88";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.0);
    ctx.lineTo(r * 0.32, -r * 0.2);
    ctx.lineTo(r * 1.3, r * 0.25);
    ctx.lineTo(r * 0.72, r * 0.75);
    ctx.lineTo(r * 0.18, r * 0.58);
    ctx.lineTo(0, r * 0.78);
    ctx.lineTo(-r * 0.18, r * 0.58);
    ctx.lineTo(-r * 0.72, r * 0.75);
    ctx.lineTo(-r * 1.3, r * 0.25);
    ctx.lineTo(-r * 0.32, -r * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // لهب المحركين
    ctx.fillStyle = "#fb923c";
    ctx.beginPath();
    ctx.arc(-r * 0.2, r * 0.72, r * 0.1, 0, Math.PI * 2);
    ctx.arc(r * 0.2, r * 0.72, r * 0.1, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // قاذفة قنابل مجنحة كبيرة
    ctx.fillStyle = "#111827";
    ctx.strokeStyle = "#f87171";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.45);
    ctx.lineTo(r * 1.55, r * 0.2);
    ctx.lineTo(r * 1.35, r * 0.45);
    ctx.lineTo(r * 0.22, r * 0.35);
    ctx.lineTo(0, r * 0.65);
    ctx.lineTo(-r * 0.22, r * 0.35);
    ctx.lineTo(-r * 1.35, r * 0.45);
    ctx.lineTo(-r * 1.55, r * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // شريط صحة الطائرة واسمها
  const hpRatio = Math.max(0, t.hp / t.maxHp);
  ctx.fillStyle = "rgba(0,0,0,0.72)";
  ctx.fillRect(-28, -r - 18, 56, 5);
  ctx.fillStyle = "#ef4444";
  ctx.fillRect(-28, -r - 18, 56 * hpRatio, 5);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 10px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(t.label, 0, -r - 23);

  ctx.restore();
}

function drawVulcanCannons() {
  const positions = [width * 0.34, width * 0.66];
  for (const gx of positions) {
    const gy = height * 0.86;
    ctx.save();
    ctx.translate(gx, gy);

    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 2;
    ctx.fillRect(-14, -10, 28, 42);
    ctx.strokeRect(-14, -10, 28, 42);

    const offset = Math.sin(barrelAngle) * 4;
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(-7 + offset * 0.4, -34, 4, 26);
    ctx.fillRect(3 - offset * 0.4, -34, 4, 26);

    if (muzzleFlashTimer > 0) {
      ctx.fillStyle = "rgba(253, 224, 71, 0.92)";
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

  if (speedKmh > 650) {
    const shake = ((speedKmh - 650) / 350) * 2.8;
    ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  }

  ctx.clearRect(0, 0, width, height);
  drawSpeedSlipstream();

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

  for (const t of targets) {
    const proj = projectToScreen(t);
    if (proj) drawRealFighterJet(t, proj);
  }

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
  if ((running || introPlaying) && viewMode === "cinematic" && cinematicScene) {
    cinematicScene.update({speed:speedKmh, heading:geoNav.heading, pitch:sensors.pitch, cinematic:true});
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

function completeCampaignMission() {
  const outcome = missionManager.complete({
    score,
    rating: score >= 600 ? "A" : score >= 450 ? "B" : "C"
  });
  if (!outcome) return;
  activeCampaign = false;
  activeMission = null;
  document.getElementById("mission-objective")?.classList.add("hidden");
  running = false;
  isFiring = false;
  geoNav.stopWatch();
  progressStore.recordCompletion(outcome);
  refreshCampaignProgress();
  if (overlayTitle) overlayTitle.textContent = "اكتملت المهمة بنجاح";
  if (overlayDesc) overlayDesc.textContent = `أحسنت! ${missionManager.getMission(outcome.missionId)?.title || "المهمة"} | النقاط: ${score} | التقييم: ${outcome.rating}`;
  if (campaignMissionSelect && outcome.nextMissionId) {
    campaignMissionSelect.value = outcome.nextMissionId;
    if (startBtn) startBtn.textContent = "متابعة الحملة";
  } else if (startBtn) {
    startBtn.textContent = "إعادة التدريب";
  }
  showOverlay();
}

function gameOver() {
  running = false;
  isFiring = false;
  geoNav.stopWatch();
  if (overlayTitle) overlayTitle.textContent = "تم اختراق المحيط الجوي";
  if (overlayDesc) overlayDesc.textContent = `النقاط: ${score} | الموجة: ${wave} | الارتفاع: ${altitudeM}م`;
  if (startBtn) startBtn.textContent = "إعادة التحليق والقتال";
  showOverlay();
}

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
  viewMode = viewMode === "cinematic" ? "map" : (viewMode === "map" ? "camera" : "cinematic");
  applyViewMode();
  if (viewMode === "camera") startCamera();
});

mapLayerBtn?.addEventListener("click", () => {
  const sat = geoNav.toggleLayer();
  if (mapTitleEl) mapTitleEl.textContent = sat ? "خريطة الأقمار الصناعية" : "خريطة تكتيكية";
});

toggleMapSizeBtn?.addEventListener("click", () => {
  if (viewMode === "map") {
    viewMode = "camera";
    applyViewMode();
  }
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
  if (worldModeSelect?.value === "campaign" && !campaignLaunchApproved) {
    const selectedId = campaignMissionSelect?.value || "training-sortie";
    const mission = missionManager.start(selectedId);
    if (!mission) return;
    activeMission = mission;
    missionElapsed = 0;
    if (overlayTitle) overlayTitle.textContent = "إحاطة المهمة";
    if (overlayDesc) overlayDesc.textContent = mission.briefing;
    startBtn?.classList.add("hidden");
    skipCinematicBtn?.classList.remove("hidden");
    cinematicLaunchPending = true;
    introPlaying = true;
    overlayEl?.classList.add("cinematic-briefing");
    viewMode = "cinematic";
    try {
      if (!cinematicScene && cinematicCanvas) {
        const { CinematicScene } = await import("./cinematic-scene.js");
        cinematicScene = new CinematicScene(cinematicCanvas);
        cinematicScene.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobileProfile.pixelRatioCap));
      }
    } catch (error) {
      console.warn("Cinematic intro fallback", error);
      viewMode = "map";
    }
    applyViewMode();
    if (viewMode === "cinematic" && cinematicScene) {
      cinematicScene.update({ speed: 0, heading: 0, pitch: 0, cinematic: true });
    }
    cinematicDirector.play([
      { title: "BANGUA — غرفة القيادة", text: "تم استلام ملف المهمة. افحص العدادات واستعد للإقلاع.", duration: 1800 },
      { title: mission.title, text: mission.objective, duration: 2200 },
      { title: "بدء الطلعة", text: "تحكّم بالسرعة والارتفاع، وحرّك إصبعك لتوجيه مؤشر التصويب.", duration: 1800 }
    ]);
    return;
  }

  campaignLaunchApproved = false;
  startBtn?.classList.remove("hidden");
  skipCinematicBtn?.classList.add("hidden");
  activeCampaign = worldModeSelect?.value === "campaign";
  if (!activeCampaign) activeMission = null;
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

  worldMode = worldModeSelect?.value || "gps";
  if (worldMode === "campaign") {
    geoNav.stopWatch();
    geoNav.followRealGps = false;
  } else if (worldMode === "mission" && missionCitySelect?.value) {
    const [lat,lng,name] = missionCitySelect.value.split(",");
    geoNav.setMission(lat,lng,name);
  } else {
    geoNav.followRealGps = true;
  }
  hideOverlay();
  running = true;
  lastSpawnTime = performance.now();
  spawnAircraft();

  if (worldMode === "campaign") {
    miniMapWrapper?.classList.add("hidden");
  } else {
    miniMapWrapper?.classList.remove("hidden");
    geoNav.initMap("tactical-map");
  }
  if (!cinematicScene && cinematicCanvas) {
    try {
      const { CinematicScene } = await import("./cinematic-scene.js");
      cinematicScene = new CinematicScene(cinematicCanvas);
      cinematicScene.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobileProfile.pixelRatioCap));
    } catch (err) {
      console.warn("3D scene unavailable; using 2D fallback", err);
      viewMode = "map";
    }
  }
  applyViewMode();
  if (worldMode === "gps") geoNav.startWatch(() => updateHud());
  updateHud();

  try {
    if (worldMode === "campaign") {
      sensors.initTouchOnly((x, y) => positionReticle(x, y));
    } else {
      await sensors.init((x, y) => positionReticle(x, y));
      await startCamera();
    }
  } catch (_) {}
  try {
    sfx.ensureContext();
    sfx.startEngineHum();
    sfx.updateEngineSpeed(speedKmh);
  } catch (_) {}
});

skipCinematicBtn?.addEventListener("click", () => cinematicDirector.skip());

if ("serviceWorker" in navigator && location.protocol !== "file:") { navigator.serviceWorker.register("./service-worker.js").catch(() => {}); }
