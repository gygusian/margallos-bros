import { CHARACTERS } from "../config/characters.js";
import { Registry } from "../core/Registry.js";
import { getAbilityForChar } from "../abilities/index.js";

const DEFAULT_AUDIO = {
  jump: { type: "square", freq: 260, endFreq: 520, dur: 0.07, gain: 0.06 },
  hit:  { type: "sawtooth", freq: 190, endFreq: 75,  dur: 0.08, gain: 0.07 },
  ko:   { type: "triangle", freq: 320, endFreq: 65,  dur: 0.16, gain: 0.09 }
};

export const characterRegistry = new Registry("characters").registerAll(
  CHARACTERS.map((c) => ({
    ...c,
    ability: getAbilityForChar(c),
    audio: { ...DEFAULT_AUDIO },
    weatherHooks: [],
    agentHooks: []
  }))
);
