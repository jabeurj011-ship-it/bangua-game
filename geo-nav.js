export const MOROCCO_TARGET = {
  name: "المغرب (الدار البيضاء)",
  lat: 33.5731,
  lng: -7.5898
};

export class GeoNavigation {
  constructor(target = MOROCCO_TARGET) {
    this.target = target;
    this.lat = null;
    this.lng = null;
    this.heading = 0;
    this.accuracy = null;
    this.hasFix = false;
    this.watchId = null;
  }

  startWatch(onUpdate) {
    if (!navigator.geolocation) return;
    this.watchId = navigator.geolocation.watchPosition(
      (pos) => {
        this.lat = pos.coords.latitude;
        this.lng = pos.coords.longitude;
        this.accuracy = pos.coords.accuracy;
        if (typeof pos.coords.heading === "number" && !Number.isNaN(pos.coords.heading)) {
          this.heading = pos.coords.heading;
        }
        this.hasFix = true;
        if (typeof onUpdate === "function") onUpdate(this.getStatus());
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
    );
  }

  stopWatch() {
    if (this.watchId !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
  }

  distanceToMoroccoKm() {
    if (!this.hasFix || this.lat === null || this.lng === null) return null;
    const R = 6371;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(this.target.lat - this.lat);
    const dLng = toRad(this.target.lng - this.lng);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(this.lat)) * Math.cos(toRad(this.target.lat)) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  etaToMorocco(speedKmh) {
    const distKm = this.distanceToMoroccoKm();
    if (distKm === null) return "--:--";
    if (!speedKmh || speedKmh <= 0) return "0 كم/س";
    const totalMinutes = Math.round((distKm / speedKmh) * 60);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return h > 0 ? `${h}س ${m}د` : `${m}د`;
  }

  getStatus(speedKmh = 0) {
    const distKm = this.distanceToMoroccoKm();
    return {
      hasFix: this.hasFix,
      lat: this.lat,
      lng: this.lng,
      heading: this.heading,
      accuracy: this.accuracy,
      distanceKm: distKm !== null ? Math.round(distKm) : null,
      etaText: this.etaToMorocco(speedKmh),
      targetName: this.target.name
    };
  }
}
