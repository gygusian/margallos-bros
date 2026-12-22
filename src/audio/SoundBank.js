export class SoundBank {
  constructor({ maxVoicesPerKey = 4 } = {}) {
    this.ctx = null;
    this.buffers = new Map();
    this.activeVoices = new Map();
    this.maxVoicesPerKey = maxVoicesPerKey;
    this.muted = false;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx?.state === "suspended") this.ctx.resume().catch(() => {});
  }

  async loadMp3(key, url) {
    this.unlock();
    if (!this.ctx || this.buffers.has(key)) return;
    const res = await fetch(url);
    const arr = await res.arrayBuffer();
    const buf = await this.ctx.decodeAudioData(arr);
    this.buffers.set(key, buf);
  }

  playMicro(key, { type = "square", freq = 440, endFreq = 220, dur = 0.08, gain = 0.08 } = {}) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const count = this.activeVoices.get(key) ?? 0;
    if (count >= this.maxVoicesPerKey) return;
    this.activeVoices.set(key, count + 1);

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);

    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur);
    osc.onended = () => {
      const next = (this.activeVoices.get(key) ?? 1) - 1;
      if (next <= 0) this.activeVoices.delete(key);
      else this.activeVoices.set(key, next);
    };
  }

  playOwnerEvent(owner, eventKey, fallbackMicro) {
    const spec = owner?.audio?.[eventKey];
    if (!spec) {
      if (fallbackMicro) this.playMicro(`${owner?.id || "sys"}:${eventKey}`, fallbackMicro);
      return;
    }
    if (spec.mp3Key && this.buffers.has(spec.mp3Key) && this.ctx) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers.get(spec.mp3Key);
      src.connect(this.ctx.destination);
      src.start();
      return;
    }
    this.playMicro(`${owner?.id || "sys"}:${eventKey}`, spec);
  }
}
