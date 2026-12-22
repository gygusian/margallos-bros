// Catalogo espandibile degli items commestibili.
// Curano metà del danno di uno zombie (se uno zombie fa 18 danni, recuperano 9 HP).

export const ZOMBIE_CONTACT_DAMAGE = 18;
export const PLAYER_VS_PLAYER_DAMAGE = Math.max(1, Math.round(ZOMBIE_CONTACT_DAMAGE * 0.1)); // ~1/10 del danno zombie
export const DEFAULT_FOOD_HEAL = ZOMBIE_CONTACT_DAMAGE * 0.5;

export const FOOD_ITEMS = [
  {
    id: "swordfishSlice",
    label: "FETTA DI PESCE SPADA",
    healAmount: DEFAULT_FOOD_HEAL,
    color: "#e88b84",
    accentColor: "#f7b5ad",
    shape: "fin"
  },
  {
    id: "hamburger",
    label: "HAMBURGER",
    healAmount: DEFAULT_FOOD_HEAL,
    color: "#c48a62",
    accentColor: "#74c256",
    shape: "burger"
  },
  {
    id: "milkBottle",
    label: "BOTTIGLIA DI LATTE",
    healAmount: DEFAULT_FOOD_HEAL,
    color: "#eef6ff",
    accentColor: "#2e70a8",
    shape: "bottle"
  },
  {
    id: "colaCan",
    label: "COCA COLA",
    healAmount: DEFAULT_FOOD_HEAL * 0.85,
    color: "#d91c24",
    accentColor: "#ffffff",
    shape: "cola"
  },
  {
    id: "friedChickenLeg",
    label: "COSCIA DI POLLO FRITTO",
    healAmount: DEFAULT_FOOD_HEAL * 1.25,
    color: "#c86d24",
    accentColor: "#f2a948",
    shape: "chicken"
  },
  {
    id: "cucumber",
    label: "CETRIOLO",
    healAmount: DEFAULT_FOOD_HEAL * 0.75,
    color: "#74c256",
    accentColor: "#2c764a",
    shape: "cucumber"
  },
  {
    id: "friedEgg",
    label: "UOVO AL TEGAMINO",
    healAmount: DEFAULT_FOOD_HEAL,
    color: "#f7fbff",
    accentColor: "#f4c24e",
    shape: "egg"
  }
];

export const FOOD_ITEM_MAP = Object.fromEntries(
  FOOD_ITEMS.map((item) => [item.id, item])
);