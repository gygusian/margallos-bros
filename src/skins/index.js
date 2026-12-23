const skins = new Map();

export const skinRegistry = {
  register(def) {
    skins.set(def.id, def);
  },
  get(id) {
    return skins.get(id) || null;
  },
  list() {
    return Array.from(skins.values());
  }
};

skinRegistry.register({ id: "classic", name: "Classic", tint: null });
skinRegistry.register({ id: "neon", name: "Neon", tint: "#ff4fd8" });
skinRegistry.register({ id: "gold", name: "Gold", tint: "#ffe66d" });