// إدارة الكاميرا وحساسات الاتجاه (الجيروسكوب والبوصلة) مع وضع بديل باللمس عند الاختبار على الحاسوب
export class SensorManager {
  constructor() {
    this.yaw = 0;   // الاتجاه الأفقي 0 - 360 درجة
    this.pitch = 0; // زاوية الارتفاع (-90 للأسفل إلى +90 للأعلى)
    this.hasGyro = false;
    this.touchStartX = 0;
    this.touchStartY = 0;
  }

  async startCamera(videoEl) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("المتصفح لا يدعم تشغيل الكاميرا.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { exact: "environment" } },
      audio: false
    }).catch(() =>
      navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false })
    );
    videoEl.srcObject = stream;
    await videoEl.play();
  }

  async initOrientation() {
    // طلب الإذن لأجهزة iOS 13+
    if (typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function') {
      const response = await DeviceOrientationEvent.requestPermission();
      if (response !== 'granted') {
        throw new Error("تم رفض إذن حساسات الحركة.");
      }
    }

    window.addEventListener('deviceorientation', (e) => {
      if (e.alpha !== null && e.beta !== null) {
        this.hasGyro = true;
        // alpha: دوران حول المحور الرأسي (0 - 360)
        this.yaw = (360 - e.alpha) % 360;
        // beta: إمالة الهاتف للأمام/الخلف (عند حمل الهاتف عمودياً يكون ~90 درجة)
        const adjustedPitch = e.beta - 90;
        this.pitch = Math.max(-75, Math.min(85, adjustedPitch));
      }
    }, true);

    // دعم السحب بالإصبع أو الفأرة كخيار احتياطي إذا كان الجهاز بلا جيروسكوب
    window.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      this.touchStartX = e.clientX;
      this.touchStartY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (this.hasGyro || !this.touchStartX) return;
      const dx = e.clientX - this.touchStartX;
      const dy = e.clientY - this.touchStartY;
      this.touchStartX = e.clientX;
      this.touchStartY = e.clientY;

      this.yaw = (this.yaw - dx * 0.35 + 360) % 360;
      this.pitch = Math.max(-75, Math.min(85, this.pitch + dy * 0.35));
    });

    window.addEventListener('pointerup', () => {
      this.touchStartX = 0;
      this.touchStartY = 0;
    });
  }
}
