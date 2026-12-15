import { SensorManager } from './sensors.js';
import { sfx } from './audio.js';

const videoEl = document.getElementById('cameraFeed');
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const radarCanvas = document.getElementById('radarCanvas');
const radarCtx = radarCanvas.getContext('2d');

const startScreen = document.getElementById('startScreen');
const gameOverScreen = document.getElementById('gameOverScreen');
const hud = document.getElementById('hud');
const statusMsg = document.getElementById('statusMsg');

const healthFill = document.getElementById('healthFill');
const healthText = document.getElementById('healthText');
const scoreText = document.getElementById('scoreText');
const waveText = document.getElementById('waveText');
const missileCountEl = document.getElementById('missileCount');
const crosshair = document.getElementById('crosshair');
const targetHint = document.getElementById('targetHint');

const sensors = new SensorManager();

// حالة اللعبة
const state = {
  running: false,
  health: 100,
  score: 0,
  wave: 1,
  weapon: 'vulcan',
  missiles: 5,
  drones: [],
  explosions: [],
  tracers: [],
  lastSpawn: 0,
  radarSweep: 0
};

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

// حساب فرق الزاوية الدائرية (-180 إلى +180)
function angleDiff(target, current) {
  let diff = (target - current + 540) % 360 - 180;
  return diff;
}

function spawnDrone() {
  const isHeavy = state.wave >= 2 && Math.random() < 0.3;
  state.drones.push({
    id: Math.random(),
    yaw: Math.random() * 360,               // في أي اتجاه حول الغرفة (0 - 360)
    pitch: -10 + Math.random() * 65,        // من مستوى النظر وحتى السقف (+55 درجة)
    distance: 100,                          // يبدأ من 100 متر افتراضي ويقترب
    speed: (4.5 + state.wave * 0.9) * (isHeavy ? 0.75 : 1),
    hp: isHeavy ? 3 : 1,
    maxHp: isHeavy ? 3 : 1,
    type: isHeavy ? 'HEAVY-UAV' : 'RECON-DRONE',
    wobblePhase: Math.random() * Math.PI * 2
  });
}

function resetGame() {
  state.health = 100;
  state.score = 0;
  state.wave = 1;
  state.weapon = 'vulcan';
  state.missiles = 5;
  state.drones = [];
  state.explosions = [];
  state.tracers = [];
  state.running = true;
  updateHUD();
  for (let i = 0; i < 3; i++) spawnDrone();
}

function updateHUD() {
  healthText.textContent = `${Math.max(0, Math.round(state.health))}%`;
  healthFill.style.width = `${Math.max(0, state.health)}%`;
  healthFill.style.background = state.health > 40 ? '#2ec4b6' : '#ff3b30';
  scoreText.textContent = state.score;
  waveText.textContent = `الموجة: ${state.wave}`;
  missileCountEl.textContent = `الصواريخ: ${state.missiles}`;
}

// تحويل إحداثيات الطائرة الزاوية إلى موقع X, Y على شاشة الهاتف
function projectDrone(drone) {
  const fovX = 65; // مجال الرؤية الأفقي للكاميرا بالدرجات
  const fovY = 85; // مجال الرؤية الرأسي
  const dYaw = angleDiff(drone.yaw, sensors.yaw);
  const dPitch = drone.pitch - sensors.pitch;

  if (Math.abs(dYaw) > fovX || Math.abs(dPitch) > fovY) {
    return null; // خارج إطار الكاميرا الحالي
  }

  const x = canvas.width / 2 + (dYaw / (fovX / 2)) * (canvas.width / 2);
  const y = canvas.height / 2 - (dPitch / (fovY / 2)) * (canvas.height / 2);
  const scale = Math.max(0.35, (115 - drone.distance) / 45);
  return { x, y, scale };
}

function drawDrone(d, proj) {
  const { x, y, scale } = proj;
  const size = 34 * scale;

  ctx.save();
  ctx.translate(x, y);

  // مربع تحديد الهدف العسكري
  ctx.strokeStyle = d.hp > 1 ? '#ff9f1c' : '#ff3b30';
  ctx.lineWidth = 2;
  ctx.strokeRect(-size, -size * 0.7, size * 2, size * 1.4);

  // جسم الطائرة المسيّرة
  ctx.fillStyle = '#1b262c';
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 0.65, size * 0.25, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#7cff9b';
  ctx.stroke();

  // أذرع والمراوح
  ctx.strokeStyle = '#ced4da';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-size * 0.9, -size * 0.2);
  ctx.lineTo(size * 0.9, -size * 0.2);
  ctx.stroke();

  // مراوح دوارة
  const rotorW = Math.sin(performance.now() * 0.04) * size * 0.45;
  ctx.strokeStyle = '#7cff9b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-size * 0.9 - rotorW, -size * 0.32);
  ctx.lineTo(-size * 0.9 + rotorW, -size * 0.32);
  ctx.moveTo(size * 0.9 - rotorW, -size * 0.32);
  ctx.lineTo(size * 0.9 + rotorW, -size * 0.32);
  ctx.stroke();

  // عين الكاميرا الحمراء للطائرة
  ctx.fillStyle = '#ff2a2a';
  ctx.beginPath();
  ctx.arc(0, 2, size * 0.14, 0, Math.PI * 2);
  ctx.fill();

  // بيانات المسافة والنوع
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${d.type} [${Math.round(d.distance)}m]`, 0, -size * 0.85);

  ctx.restore();
}

function drawRadar() {
  const w = radarCanvas.width;
  const h = radarCanvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const r = w / 2 - 4;

  radarCtx.clearRect(0, 0, w, h);

  // دوائر المسافة
  radarCtx.strokeStyle = 'rgba(124, 255, 155, 0.3)';
  radarCtx.lineWidth = 1;
  [0.33, 0.66, 1].forEach(ratio => {
    radarCtx.beginPath();
    radarCtx.arc(cx, cy, r * ratio, 0, Math.PI * 2);
    radarCtx.stroke();
  });

  // مخروط رؤية اللاعب للأمام
  radarCtx.fillStyle = 'rgba(124, 255, 155, 0.16)';
  radarCtx.beginPath();
  radarCtx.moveTo(cx, cy);
  radarCtx.arc(cx, cy, r, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5);
  radarCtx.closePath();
  radarCtx.fill();

  // شعاع المسح الدوار
  state.radarSweep = (state.radarSweep + 0.06) % (Math.PI * 2);
  radarCtx.strokeStyle = 'rgba(124, 255, 155, 0.8)';
  radarCtx.beginPath();
  radarCtx.moveTo(cx, cy);
  radarCtx.lineTo(cx + Math.cos(state.radarSweep) * r, cy + Math.sin(state.radarSweep) * r);
  radarCtx.stroke();

  // نقاط الأعداء بالنسبة لاتجاه نظر اللاعب
  state.drones.forEach(d => {
    const relAngle = (angleDiff(d.yaw, sensors.yaw) - 90) * (Math.PI / 180);
    const distRatio = Math.min(1, d.distance / 100);
    const dx = cx + Math.cos(relAngle) * (r * distRatio);
    const dy = cy + Math.sin(relAngle) * (r * distRatio);

    radarCtx.fillStyle = d.pitch > 25 ? '#48cae4' : '#ff3b30'; // أزرق للأهداف المرتفعة جداً
    radarCtx.beginPath();
    radarCtx.arc(dx, dy, 3.5, 0, Math.PI * 2);
    radarCtx.fill();
  });
}

function fireWeapon() {
  if (!state.running) return;

  const isMissile = state.weapon === 'missile';
  if (isMissile) {
    if (state.missiles <= 0) {
      selectWeapon('vulcan');
      return;
    }
    state.missiles--;
    sfx.playMissile();
    updateHUD();
  } else {
    sfx.playVulcan();
  }

  // خط أثر الطلقة نحو منتصف الشاشة
  state.tracers.push({
    x: canvas.width / 2,
    y: canvas.height / 2,
    color: isMissile ? '#ffd166' : '#7cff9b',
    life: 1.0
  });

  // فحص الإصابة مع الأهداف القريبة من علامة التصويب
  const hitRadius = isMissile ? 95 : 52;
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;

  for (let i = state.drones.length - 1; i >= 0; i--) {
    const d = state.drones[i];
    const proj = projectDrone(d);
    if (!proj) continue;

    const dist = Math.hypot(proj.x - cx, proj.y - cy);
    if (dist <= hitRadius) {
      d.hp -= isMissile ? 3 : 1;
      if (navigator.vibrate) navigator.vibrate(isMissile ? 90 : 30);

      if (d.hp <= 0) {
        state.explosions.push({ x: proj.x, y: proj.y, radius: 10, alpha: 1 });
        sfx.playExplosion();
        state.drones.splice(i, 1);
        state.score += 1;

        // ترقية الموجة ومنح صاروخ إضافي كل 5 أهداف
        if (state.score % 5 === 0) {
          state.wave += 1;
          state.missiles = Math.min(8, state.missiles + 2);
        }
        updateHUD();
      }
      if (!isMissile) break; // الرشاش يصيب هدفاً واحداً في كل طلقة
    }
  }
}

function update(dt, now) {
  if (!state.running) return;

  // توليد طائرات جديدة
  const spawnInterval = Math.max(1400, 3400 - state.wave * 250);
  if (now - state.lastSpawn > spawnInterval && state.drones.length < 4 + state.wave) {
    spawnDrone();
    state.lastSpawn = now;
  }

  let lockedAny = false;
  let nearestYawDiff = null;

  for (let i = state.drones.length - 1; i >= 0; i--) {
    const d = state.drones[i];
    d.distance -= d.speed * dt;
    d.wobblePhase += dt * 3;
    d.yaw = (d.yaw + Math.sin(d.wobblePhase) * 8 * dt + 360) % 360;

    const diff = angleDiff(d.yaw, sensors.yaw);
    if (nearestYawDiff === null || Math.abs(diff) < Math.abs(nearestYawDiff)) {
      nearestYawDiff = diff;
    }

    const proj = projectDrone(d);
    if (proj) {
      const distToCenter = Math.hypot(proj.x - canvas.width / 2, proj.y - canvas.height / 2);
      if (distToCenter < 55) lockedAny = true;
    }

    // وصول الطائرة إلى اللاعب
    if (d.distance <= 8) {
      state.drones.splice(i, 1);
      state.health -= 20;
      sfx.playDamage();
      if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
      updateHUD();

      if (state.health <= 0) {
        endGame();
        return;
      }
    }
  }

  crosshair.classList.toggle('locked', lockedAny);

  // توجيه اللاعب نحو أقرب تهديد
  if (nearestYawDiff !== null) {
    if (Math.abs(nearestYawDiff) < 18) {
      targetHint.textContent = "🎯 الهدف في مرمى النيران — أطلق!";
    } else if (nearestYawDiff > 0) {
      targetHint.textContent = "➡️ التف يميناً لرصد التهديد";
    } else {
      targetHint.textContent = "⬅️ التف يساراً لرصد التهديد";
    }
  }
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // رسم الطائرات المرئية
  state.drones.forEach(d => {
    const proj = projectDrone(d);
    if (proj) drawDrone(d, proj);
  });

  // رسم خطوط الليزر/الرصاص
  for (let i = state.tracers.length - 1; i >= 0; i--) {
    const t = state.tracers[i];
    ctx.strokeStyle = t.color;
    ctx.globalAlpha = t.life;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(canvas.width * 0.2, canvas.height);
    ctx.lineTo(t.x, t.y);
    ctx.moveTo(canvas.width * 0.8, canvas.height);
    ctx.lineTo(t.x, t.y);
    ctx.stroke();
    ctx.globalAlpha = 1;
    t.life -= 0.14;
    if (t.life <= 0) state.tracers.splice(i, 1);
  }

  // رسم الانفجارات
  for (let i = state.explosions.length - 1; i >= 0; i--) {
    const ex = state.explosions[i];
    ctx.strokeStyle = `rgba(255, 165, 0, ${ex.alpha})`;
    ctx.fillStyle = `rgba(255, 69, 0, ${ex.alpha * 0.5})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, ex.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ex.radius += 4;
    ex.alpha -= 0.05;
    if (ex.alpha <= 0) state.explosions.splice(i, 1);
  }

  drawRadar();
}

let lastTime = performance.now();
function loop(now) {
  const dt = (now - lastTime) / 1000;
  lastTime = now;
  update(dt, now);
  render();
  requestAnimationFrame(loop);
}

function endGame() {
  state.running = false;
  hud.classList.add('hidden');
  document.getElementById('finalScore').textContent = state.score;
  document.getElementById('finalWave').textContent = state.wave;
  gameOverScreen.classList.remove('hidden');
}

function selectWeapon(type) {
  state.weapon = type;
  document.getElementById('btnVulcan').classList.toggle('active', type === 'vulcan');
  document.getElementById('btnMissile').classList.toggle('active', type === 'missile');
}

document.getElementById('btnVulcan').addEventListener('click', () => selectWeapon('vulcan'));
document.getElementById('btnMissile').addEventListener('click', () => selectWeapon('missile'));
document.getElementById('fireBtn').addEventListener('click', fireWeapon);

document.getElementById('startBtn').addEventListener('click', async () => {
  statusMsg.textContent = "جاري تهيئة الكاميرا والرادار...";
  try {
    sfx.init();
    await sensors.initOrientation();
    await sensors.startCamera(videoEl);
    startScreen.classList.add('hidden');
    hud.classList.remove('hidden');
    resetGame();
    requestAnimationFrame(loop);
  } catch (err) {
    statusMsg.textContent = `تنبيه: ${err.message} (تأكد من فتح اللعبة عبر رابط HTTPS ومنح صلاحية الكاميرا).`;
  }
});

document.getElementById('restartBtn').addEventListener('click', () => {
  gameOverScreen.classList.add('hidden');
  hud.classList.remove('hidden');
  resetGame();
});
