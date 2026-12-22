import { createGameBootstrap } from "./GameBootstrap.js";
import { characterRegistry } from "../characters/index.js";
import { levelRegistry } from "../levels/index.js";
import "./GameLoop.poc.js";

const { gameCtx, input, soundBank, commentary } = createGameBootstrap({
  persona: "gialappa_late_night"
});

gameCtx.registries.characters = characterRegistry;
window.__MARGALLO_CTX__ = gameCtx;

input.bindActionButtons(document);

console.log("[Margallo] Registries ready:", {
  characters: characterRegistry.list().map((c) => c.id),
  levels: levelRegistry.list().map((l) => l.id),
  soundBank,
  commentary
});
