export const MOROCCO_TARGET = {
  name: "المغرب (الدار البيضاء)",
  lat: 33.5731,
  lng: -7.5898
};

export class GeoNavigation {
  constructor(target = MOROCCO_TARGET) {
    this.target = target;
    this.missionName = target.name;
    this.lat = 33.8815;
    this.lng = 10.0982;
    this.heading = 270;
    this.hasRealFix = false;
    this.watchId = null;
    this.map = null;
    this.satelliteLayer = null;
    this.streetLayer = null;
    this.isSatellite = true;
    this.planeMarker = null;
    this.routeLine = null;
    this.traveledPath = [];
    this.trailLine = null;
  }

  initMap(containerId) {
    if (typeof L === "undefined" || this.map) return;
    const el = document.getElementById(containerId);
    if (!el) return;

    this.map = L.map(containerId, {
      zoomControl: false,
      attributionControl: false
    }).setView([this.lat, this.lng], 7);

    // طبقة الأقمار الصناعية الحقيقية (Esri World Imagery) وطبقة الخرائط التكتيكية
    this.satelliteLayer = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 18 }
    );
    this.streetLayer = L.tileLayer(
      "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
      { subdomains: "abcd", maxZoom: 18 }
    );

    this.satelliteLayer.addTo(this.map);

    const planeIcon = L.divIcon({
      className: "fighter-map-icon",
      html: `<div style="width:16px;height:16px;background:#39ff88;border:2px solid #fff;border-radius:50%;box-shadow:0 0 10px #39ff88;"></div>`,
      iconSize: [16, 16],
      iconAnchor: [8, 8]
    });

    const targetIcon = L.divIcon({
      className: "target-map-icon",
      html: `<div style="width:14px;height:14px;background:#ff3b30;border:2px solid #fff;border-radius:50%;box-shadow:0 0 10px #ff3b30;"></div>`,
      iconSize: [14, 14],
      iconAnchor: [7, 7]
    });

    this.planeMarker = L.marker([this.lat, this.lng], { icon: planeIcon }).addTo(this.map);
    if (!this.followRealGps) {
      this.targetMarker = L.marker([this.target.lat, this.target.lng], { icon: targetIcon }).addTo(this.map);
      this.routeLine = L.polyline([[this.lat, this.lng], [this.target.lat, this.target.lng]], { color: "#38bdf8", weight: 2, dashArray: "6, 6", opacity: 0.85 }).addTo(this.map);
    }

    this.traveledPath = [[this.lat, this.lng]];
    this.trailLine = L.polyline(this.traveledPath, {
      color: "#39ff88",
      weight: 2.5,
      opacity: 0.95
    }).addTo(this.map);
  }

  toggleLayer() {
    if (!this.map || !this.satelliteLayer || !this.streetLayer) return this.isSatellite;
    if (this.isSatellite) {
      this.map.removeLayer(this.satelliteLayer);
      this.streetLayer.addTo(this.map);
      this.isSatellite = false;
    } else {
      this.map.removeLayer(this.streetLayer);
      this.satelliteLayer.addTo(this.map);
      this.isSatellite = true;
    }
    return this.isSatellite;
  }

  invalidateMapSize() {
    if (this.map) {
      setTimeout(() => this.map.invalidateSize(), 260);
    }
  }

  setMission(lat, lng, name) {
    this.target = { name, lat: Number(lat), lng: Number(lng) };
    this.missionName = name;
    this.lat = Number(lat) - 0.18; this.lng = Number(lng) - 0.18;
    this.followRealGps = false;
    this.hasRealFix = false;
    this.traveledPath = [[this.lat, this.lng]];
    if (this.map) {
      this.map.setView([this.lat, this.lng], 7);
      this.syncMap();
    }
  }

  startWatch(onUpdate) {
    this.followRealGps = true;
    if (!navigator.geolocation) return;
    this.watchId = navigator.geolocation.watchPosition(
      (pos) => {
        this.lat = pos.coords.latitude;
        this.lng = pos.coords.longitude;
        this.accuracyM = pos.coords.accuracy;
        if (!this.hasRealFix) this.traveledPath = [[this.lat, this.lng]];
        else {
          const last = this.traveledPath[this.traveledPath.length - 1];
          if (!last || Math.hypot(this.lat-last[0], this.lng-last[1]) > 0.00015) {
            this.traveledPath.push([this.lat, this.lng]);
            if (this.traveledPath.length > 250) this.traveledPath.shift();
          }
        }
        this.hasRealFix = true;
        if (typeof pos.coords.heading === "number" && !Number.isNaN(pos.coords.heading)) {
          this.heading = pos.coords.heading;
        }
        this.syncMap();
        if (typeof onUpdate === "function") onUpdate();
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
    );
  }

  stopWatch() {
    if (this.watchId !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
  }

  advanceFlight(speedKmh, dtSeconds) {
    // GPS mode follows the real device position; it never fabricates aircraft travel.
    if (this.followRealGps || !speedKmh || speedKmh <= 0) return;
    const distKm = this.distanceToMoroccoKm();
    if (distKm <= 1) return;

    const stepKm = (speedKmh / 3600) * dtSeconds;
    const fraction = Math.min(1, stepKm / distKm);

    this.lat += (this.target.lat - this.lat) * fraction;
    this.lng += (this.target.lng - this.lng) * fraction;

    const lastPt = this.traveledPath[this.traveledPath.length - 1];
    if (!lastPt || Math.hypot(this.lat - lastPt[0], this.lng - lastPt[1]) > 0.002) {
      this.traveledPath.push([this.lat, this.lng]);
      if (this.traveledPath.length > 250) this.traveledPath.shift();
    }
    this.syncMap();
  }

  syncMap() {
    if (!this.map || !this.planeMarker) return;
    this.planeMarker.setLatLng([this.lat, this.lng]);
    if (this.routeLine) {
      this.routeLine.setLatLngs([[this.lat, this.lng], [this.target.lat, this.target.lng]]);
    }
    if (this.trailLine) {
      this.trailLine.setLatLngs(this.traveledPath);
    }
    this.map.panTo([this.lat, this.lng], { animate: false });
  }

  distanceToMoroccoKm() {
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
    if (!speedKmh || speedKmh <= 0) return "متوقف";
    const totalMinutes = Math.round((distKm / speedKmh) * 60);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return h > 0 ? `${h}س ${m}د` : `${m}د`;
  }

  getStatus(speedKmh = 0) {
    return {
      hasRealFix: this.hasRealFix,
      lat: this.lat,
      lng: this.lng,
      distanceKm: Math.round(this.distanceToMoroccoKm()),
      etaText: this.etaToMorocco(speedKmh),
      destinationName: this.missionName || this.target.name
    };
  }
}
