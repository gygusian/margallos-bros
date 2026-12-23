const vehicles = new Map();

export const vehicleRegistry = {
  register(def) {
    vehicles.set(def.id, def);
  },
  get(id) {
    return vehicles.get(id) || null;
  },
  list() {
    return Array.from(vehicles.values());
  }
};

vehicleRegistry.register({
  id: "shuttle",
  name: "Star Shuttle",
  speed: 190,
  friction: 0.92,
  w: 22,
  h: 14,
  color: "#5ce1e6"
});