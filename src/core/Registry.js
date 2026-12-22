export class Registry {
  constructor(kind) {
    this.kind = kind;
    this.items = new Map();
  }

  register(entry) {
    if (!entry?.id) throw new Error(`[Registry:${this.kind}] Modulo senza id`);
    if (this.items.has(entry.id)) {
      console.warn(`[Registry:${this.kind}] Sovrascrivo id duplicato: ${entry.id}`);
    }
    this.items.set(entry.id, entry);
    return entry;
  }

  registerAll(list = []) {
    for (const item of list) this.register(item);
    return this;
  }

  get(id) { return this.items.get(id) ?? null; }
  list() { return Array.from(this.items.values()); }
}
