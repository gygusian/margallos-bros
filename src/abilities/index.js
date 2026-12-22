import { norppaKidAbility } from "./norppaKid.js";
import { gygucyferAbility } from "./gygucyfer.js";

const ABILITY_REGISTRY = {
  norppaKid: norppaKidAbility,
  gygucyfer: gygucyferAbility
};

export function getAbilityForChar(char) {
  if (!char) return null;
  return ABILITY_REGISTRY[char.id] || char.ability || null;
}