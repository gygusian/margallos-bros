const PERSONAS = {
  gialappa_late_night: { prefix: "LIVE", sep: " — " },
  nordic_deadpan: { prefix: "LOG", sep: ": " },
  hype_announcer: { prefix: "BOOM", sep: "! " }
};

export class CommentarySystem {
  constructor({ persona = "gialappa_late_night", ttl = 3.0, cooldownMs = 1600 } = {}) {
    this.setPersona(persona);
    this.ttl = ttl;
    this.cooldownMs = cooldownMs;
    this.queue = [];
    this.current = null;
    this.lastEmit = new Map();
  }

  setPersona(id) {
    this.personaId = PERSONAS[id] ? id : "gialappa_late_night";
    this.persona = PERSONAS[this.personaId];
  }

  emit(eventKey, text, priority = 1) {
    const now = performance.now();
    if (now - (this.lastEmit.get(eventKey) ?? 0) < this.cooldownMs) return;
    this.lastEmit.set(eventKey, now);

    const entry = { text: `${this.persona.prefix}${this.persona.sep}${text}`, priority, left: this.ttl };
    if (this.current && priority > this.current.priority) {
      this.queue.unshift(this.current);
      this.current = entry;
      return;
    }
    this.queue.push(entry);
    this.queue.sort((a, b) => b.priority - a.priority);
  }

  update(dt) {
    if (!this.current && this.queue.length) this.current = this.queue.shift();
    if (this.current) {
      this.current.left -= dt;
      if (this.current.left <= 0) this.current = null;
    }
  }

  draw(ctx, centerX, y = 44) {
    if (!this.current) return;
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "bold 9px monospace";
    const text = this.current.text.toUpperCase();
    const w = Math.min(420, ctx.measureText(text).width + 18);
    ctx.fillStyle = "rgba(9, 12, 20, 0.86)";
    ctx.fillRect(centerX - w / 2, y - 9, w, 14);
    ctx.strokeStyle = "#f4c24e";
    ctx.strokeRect(centerX - w / 2, y - 9, w, 14);
    ctx.fillStyle = "#eef6ff";
    ctx.fillText(text, centerX, y + 1);
    ctx.restore();
  }
}
