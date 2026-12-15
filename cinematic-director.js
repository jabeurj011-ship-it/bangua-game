/**
 * Small cinematic sequence runner.
 * The renderer remains responsible for visuals; this class controls timing,
 * captions, camera cues, and safe completion/skip behavior.
 */
export class CinematicDirector {
  constructor({ onCue = () => {}, onFinish = () => {} } = {}) {
    this.onCue = onCue;
    this.onFinish = onFinish;
    this.sequence = [];
    this.index = -1;
    this.timer = null;
    this.running = false;
  }

  play(sequence = []) {
    this.stop(false);
    this.sequence = Array.isArray(sequence) ? sequence.filter(Boolean) : [];
    this.index = -1;
    if (!this.sequence.length) {
      this.finish();
      return false;
    }
    this.running = true;
    this.next();
    return true;
  }

  next() {
    if (!this.running) return;
    this.index += 1;
    if (this.index >= this.sequence.length) {
      this.finish();
      return;
    }

    const cue = this.sequence[this.index];
    try { this.onCue(cue, this.index); } catch (error) {
      console.error("Cinematic cue failed", error);
    }
    const duration = Math.max(250, Number(cue.duration) || 2500);
    this.timer = setTimeout(() => this.next(), duration);
  }

  skip() {
    if (!this.running) return;
    this.finish();
  }

  finish() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const wasRunning = this.running;
    this.running = false;
    this.index = -1;
    if (wasRunning) {
      try { this.onFinish(); } catch (error) {
        console.error("Cinematic completion failed", error);
      }
    }
  }

  stop(notify = false) {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const wasRunning = this.running;
    this.running = false;
    this.index = -1;
    if (notify && wasRunning) {
      try { this.onFinish(); } catch (_) {}
    }
  }
}
