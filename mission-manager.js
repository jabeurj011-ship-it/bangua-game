/**
 * Fictional campaign flow for Bangua.
 * Mission data is deliberately independent from GPS and real-world locations.
 */
export const CAMPAIGN = [
  {
    id: "training-sortie",
    title: "الطلعة التدريبية",
    briefing: "تدرّب على قيادة الطائرة والتعرّف إلى واجهة الملاحة في منطقة تدريب خيالية.",
    objective: "أكمل مسار التدريب واجمع نقاط التوجيه.",
    type: "training",
    next: "rescue-escort"
  },
  {
    id: "rescue-escort",
    title: "مرافقة الإنقاذ",
    briefing: "رافق طائرة إغاثة خيالية عبر ممر جوي آمن.",
    objective: "حافظ على سلامة المرافقة وأكمل الرحلة.",
    type: "escort",
    next: "recon-flight"
  },
  {
    id: "recon-flight",
    title: "الاستطلاع الجوي",
    briefing: "امسح نقاطاً افتراضية في خريطة تدريبية واجمع بيانات المهمة.",
    objective: "زر نقاط الاستطلاع المحددة.",
    type: "recon",
    next: null
  }
];

export class MissionManager {
  constructor(missions = CAMPAIGN) {
    this.missions = missions;
    this.activeMissionId = null;
    this.listeners = new Set();
  }

  subscribe(listener) {
    if (typeof listener !== "function") return () => {};
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit() {
    const state = this.getState();
    this.listeners.forEach((listener) => {
      try { listener(state); } catch (error) { console.error("Mission listener failed", error); }
    });
  }

  getMission(id) {
    return this.missions.find((mission) => mission.id === id) || null;
  }

  getState() {
    return {
      activeMission: this.getMission(this.activeMissionId),
      missions: this.missions.map((mission) => ({ ...mission }))
    };
  }

  start(id) {
    const mission = this.getMission(id);
    if (!mission) return false;
    this.activeMissionId = id;
    this.emit();
    return mission;
  }

  complete(result = {}) {
    const mission = this.getMission(this.activeMissionId);
    if (!mission) return null;
    const outcome = {
      missionId: mission.id,
      completedAt: Date.now(),
      score: Math.max(0, Number(result.score) || 0),
      rating: ["A", "B", "C"].includes(result.rating) ? result.rating : "C",
      nextMissionId: mission.next
    };
    this.activeMissionId = null;
    this.emit();
    return outcome;
  }

  reset() {
    this.activeMissionId = null;
    this.emit();
  }
}
