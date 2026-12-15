export class SensorManager {
  constructor() {
    this.yaw = 0;       // الاتجاه الأفقي 0..360 درجة
    this.pitch = 0;     // الميل الرأسي للأعلى/للأسفل بالدرجات
    this.hasGyro = false;
    this.lastTouchX = null;
    this.lastTouchY = null;
    this.touchYawOffset = 0;
    this.touchPitchOffset = 0;
  }

  async init() {
    await this.requestOrientationPermission();
    this.bindDeviceOrientation();
    this.bindTouchFallback();
  }

  async requestOrientationPermission() {
    if (
      typeof DeviceOrientationEvent !== "undefined" &&
      typeof DeviceOrientationEvent.requestPermission === "function"
    ) {
      try {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res === "granted") {
          this.hasGyro = true;
        }
      } catch (_) {
        // المتابعة عبر البديل اللمسي
      }
    } else if ("DeviceOrientationEvent" in window) {
      this.hasGyro = true;
    }
  }

  bindDeviceOrientation() {
    window.addEventListener("deviceorientation", (event) => {
      if (event.alpha === null && event.beta === null) return;
      this.hasGyro = true;

      const rawYaw = event.webkitCompassHeading ?? event.alpha ?? 0;
      const rawPitch = (event.beta ?? 70) - 70;

      this.yaw = this.normalizeAngle(rawYaw + this.touchYawOffset);
      this.pitch = this.clamp(rawPitch + this.touchPitchOffset, -55, 65);
    }, true);
  }

  bindTouchFallback() {
    window.addEventListener("touchstart", (e) => {
      const target = e.target;
      if (target && (target.closest("#fire-btn") || target.closest(".weapon-btn"))) {
        return;
      }
      if (e.touches.length === 1) {
        this.lastTouchX = e.touches[0].clientX;
        this.lastTouchY = e.touches[0].clientY;
      }
    }, { passive: true });

    window.addEventListener("touchmove", (e) => {
      if (this.lastTouchX === null || this.lastTouchY === null || e.touches.length !== 1) {
        return;
      }
      const dx = e.touches[0].clientX - this.lastTouchX;
      const dy = e.touches[0].clientY - this.lastTouchY;
      this.lastTouchX = e.touches[0].clientX;
      this.lastTouchY = e.touches[0].clientY;

      this.touchYawOffset = this.normalizeAngle(this.touchYawOffset - dx * 0.28);
      this.touchPitchOffset = this.clamp(this.touchPitchOffset - dy * 0.2, -55, 65);

      if (!this.hasGyro) {
        this.yaw = this.touchYawOffset;
        this.pitch = this.touchPitchOffset;
      }
    }, { passive: true });

    window.addEventListener("touchend", () => {
      this.lastTouchX = null;
      this.lastTouchY = null;
    }, { passive: true });
  }

  normalizeAngle(deg) {
    return ((deg % 360) + 360) % 360;
  }

  clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }
}
