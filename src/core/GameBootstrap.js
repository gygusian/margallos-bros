import { CommentarySystem } from "./CommentarySystem.js";
import { InputManager } from "../input/InputManager.js";
import { SoundBank } from "../audio/SoundBank.js";
import { levelRegistry } from "../levels/index.js";
import { enemyRegistry } from "../enemies/index.js";
import { itemRegistry } from "../items/index.js";
import { weatherRegistry } from "../weather/index.js";
import { agentRegistry } from "../agents/index.js";

export function createGameBootstrap(options = {}) {
  const soundBank = new SoundBank({ maxVoicesPerKey: 4 });
  const commentary = new CommentarySystem({
    persona: options.persona || "gialappa_late_night",
    ttl: 3.0,
    cooldownMs: 1600
  });

  const input = new InputManager({
    onPress: (action) => {
      soundBank.unlock();
      options.onPress?.(action);
    },
    onRelease: (action) => options.onRelease?.(action)
  });

  const listeners = new Map();

  const gameCtx = {
    registries: {
      levels: levelRegistry,
      enemies: enemyRegistry,
      items: itemRegistry,
      weather: weatherRegistry,
      agents: agentRegistry
    },
    soundBank,
    commentary,
    input,
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
    },
    emit(event, payload = {}) {
      listeners.get(event)?.forEach((fn) => fn(payload));
    },
    say(key, text, priority = 1) {
      commentary.emit(key, text, priority);
    },
    playSound(owner, eventKey, fallback) {
      soundBank.playOwnerEvent(owner, eventKey, fallback);
    }
  };

  return { gameCtx, input, soundBank, commentary };
}
