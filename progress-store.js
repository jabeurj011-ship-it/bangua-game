const STORAGE_KEY = "bangua.campaign-progress";
const SCHEMA_VERSION = 1;

function emptyProgress() {
  return { version: SCHEMA_VERSION, completed: [], bestScores: {}, updatedAt: Date.now() };
}

/**
 * Local-only progress storage. No location, camera, microphone, or account data
 * is read or written by this module.
 */
export class ProgressStore {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
  }

  load() {
    try {
      if (!this.storage) return emptyProgress();
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return emptyProgress();
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== SCHEMA_VERSION) return emptyProgress();
      return {
        version: SCHEMA_VERSION,
        completed: Array.isArray(parsed.completed)
          ? parsed.completed.filter((id) => typeof id === "string")
          : [],
        bestScores: parsed.bestScores && typeof parsed.bestScores === "object"
          ? parsed.bestScores
          : {},
        updatedAt: Number(parsed.updatedAt) || Date.now()
      };
    } catch (_) {
      return emptyProgress();
    }
  }

  save(progress) {
    try {
      if (!this.storage) return false;
      const safe = {
        version: SCHEMA_VERSION,
        completed: Array.isArray(progress?.completed)
          ? [...new Set(progress.completed.filter((id) => typeof id === "string"))]
          : [],
        bestScores: progress?.bestScores && typeof progress.bestScores === "object"
          ? progress.bestScores
          : {},
        updatedAt: Date.now()
      };
      this.storage.setItem(STORAGE_KEY, JSON.stringify(safe));
      return true;
    } catch (_) {
      // Private browsing, quota limits, or disabled storage must not stop play.
      return false;
    }
  }

  recordCompletion(outcome) {
    if (!outcome || typeof outcome.missionId !== "string") return this.load();
    const progress = this.load();
    if (!progress.completed.includes(outcome.missionId)) {
      progress.completed.push(outcome.missionId);
    }
    const score = Math.max(0, Number(outcome.score) || 0);
    progress.bestScores[outcome.missionId] = Math.max(
      Number(progress.bestScores[outcome.missionId]) || 0,
      score
    );
    this.save(progress);
    return this.load();
  }

  clear() {
    try {
      this.storage?.removeItem(STORAGE_KEY);
      return true;
    } catch (_) {
      return false;
    }
  }
}
