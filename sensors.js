export class SensorManager {
  constructor() {
    this.yaw = 0;
    this.pitch = 0;
    this.aimX = null; // إحداثي التصويب المباشر بالإصبع على الشاشة (0..1)
    this.aimY = null;
    this.hasGyro = false;
    this.onAimMove = null;
  }

  async init(onAimMove) {
    this.onAimMove = onAimMove || null;
    await this.requestOrientationPermission();
    this.bindDeviceOrientation();
    this.bindDirectTouchAim();
  }

  // Campaign mode starts with touch aiming and does not request motion permission.
  initTouchOnly(onAimMove) {
    this.onAimMove = onAimMove || null;
    this.bindDirectTouchAim();
  }

  async requestOrientationPermission() {
    if (
      typeof DeviceOrientationEvent !== "undefined" &&
      typeof DeviceOrientationEvent.requestPermission === "function"
    ) {
      try {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res === "granted") this.hasGyro = true;
      } catch (_) {}
    } else if ("DeviceOrientationEvent" in window) {
      this.hasGyro = true;
    }
  }

  bindDeviceOrientation() {
    window.addEventListener("deviceorientation", (event) => {
      if (this.aimX !== null && this.aimY !== null) return; // الأولوية لحركة الإصبع المباشرة عند لمس الشاشة
      if (event.alpha === null && event.beta === null) return;
      this.hasGyro = true;
      const rawYaw = event.webkitCompassHeading ?? event.alpha ?? 0;
      const rawPitch = (event.beta ?? 70) - 70;
      this.yaw = this.normalizeAngle(rawYaw);
      this.pitch = this.clamp(rawPitch, -55, 65);
    }, true);
  }

  /* حركة مباشرة وسريعة للتصويب بمجرد تحريك الإصبع في أي مكان على الشاشة */
  bindDirectTouchAim() {
    const updateFromPointer = (clientX, clientY) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      const nx = this.clamp(clientX / w, 0.06, 0.94);
      const ny = this.clamp(clientY / h, 0.12, 0.86);

      this.aimX = nx;
      this.aimY = ny;

      // ربط موقع الإصبع بزوايا التصويب (yaw / pitch) بدقة واستجابة فورية
      this.yaw = this.normalizeAngle((nx - 0.5) * 140);
      this.pitch = this.clamp((0.5 - ny) * 95, -55, 65);

      if (typeof this.onAimMove === "function") {
        this.onAimMove(clientX, clientY);
      }
    };

    window.addEventListener("pointerdown", (e) => {
      const t = e.target;
      if (t && (
        t.closest("#fire-btn") ||
        t.closest(".weapon-btn") ||
        t.closest(".slider-card") ||
        t.closest("#mini-map-wrapper") ||
        t.closest("#overlay")
      )) {
        return;
      }
      updateFromPointer(e.clientX, e.clientY);
    }, { passive: true });

    window.addEventListener("pointermove", (e) => {
      if (e.buttons === 0 && e.pointerType === "mouse") return;
      const t = e.target;
      if (t && (
        t.closest("#fire-btn") ||
        t.closest(".weapon-btn") ||
        t.closest(".slider-card") ||
        t.closest("#mini-map-wrapper")
      )) {
        return;
      }
      updateFromPointer(e.clientX, e.clientY);
    }, { passive: true });
  }

  normalizeAngle(deg) { return ((deg % 360) + 360) % 360; }
  clamp(val, min, max) { return Math.max(min, Math.min(max, val)); }
}
