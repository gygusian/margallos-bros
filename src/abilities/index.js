import { norppaKidAbility } from "./norppaKid.js";
import { gygucyferAbility } from "./gygucyfer.js";
import { uncleCockerAbility } from "./uncleCocker.js";

const ABILITY_REGISTRY = {
  norppaKid: norppaKidAbility,
  gygucyfer: gygucyferAbility,
  uncleCocker: uncleCockerAbility
};

export function getAbilityForChar(char) {
  if (!char) return null;
  if (ABILITY_REGISTRY[char.id]) return ABILITY_REGISTRY[char.id];

  const id = String(char.id || "").toLowerCase();
  const name = String(char.name || "").toLowerCase();
  if (id.includes("cocker") || name.includes("cocker")) {
    return uncleCockerAbility;
  }

  return char.ability || null;
}