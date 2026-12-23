import { createGameBootstrap } from "./GameBootstrap.js";
import { Camera } from "./Camera.js";
import { UnifiedInput } from "../input/UnifiedInput.js";
import { characterRegistry } from "../characters/index.js";
import { levelRegistry } from "../levels/index.js";
import { vehicleRegistry } from "../vehicles/index.js";
import { skinRegistry } from "../skins/index.js";

import { CHARACTERS } from "../config/characters.js";
import {
  FOOD_ITEMS,
  ZOMBIE_CONTACT_DAMAGE,
  PLAYER_VS_PLAYER_DAMAGE
} from "../config/foodItems.js";
import { BackgroundGen, drawFoodItem } from "../graphics/BackgroundGen.js";
import { WeatherGen } from "../graphics/WeatherGen.js";
import {
  spawnZombie,
  makeZombieCarcass,
  drawZombie,
  updateDetachedParts,
  detachZombieParts,
  updateZombieBehaviors
} from "../graphics/ZombieGen.js";
import { Player } from "../entities/Player.js";
import {
  updateGygucyferProjectiles,
  drawGygucyferProjectiles
} from "../abilities/gygucyfer.js";

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = false;

const W = canvas.width;
const H = canvas.height;
const GROUND_Y = 236;
const GRAVITY = 640;

const MAX_ZOMBIES_HARD = 9;
const MAX_VOMIT_BLOBS = 18;
const MAX_PROJECTILES = 12;
const MAX_PARTICLES = 90;

const CREATURE_LABELS = {
  blobColossus: "BLOB",
  arachnidOcto: "TENTACOLI",
  axolotlWriggler: "AXOLOTL",
  walkerAbomination: "STALKER"
};

// Bootstrap nuovi moduli (registri, input unificato, camera, audio/commentary)
const { gameCtx: bootCtx, soundBank, commentary } = createGameBootstrap({
  persona: "gialappa_late_night"
});

bootCtx.registries.characters = characterRegistry;
bootCtx.registries.levels = levelRegistry;
bootCtx.registries.vehicles = vehicleRegistry;
bootCtx.registries.skins = skinRegistry;

const input = new UnifiedInput();
input.bind(document);
bootCtx.input = input;

const camera = new Camera({ viewWidth: W, viewHeight: H });
bootCtx.camera = camera;
window.__MARGALLO_CTX__ = bootCtx;

if (new URLSearchParams(location.search).get("touch") === "1") {
  document.body.classList.add("show-touch");
}

const background = new BackgroundGen(W, H, GROUND_Y);
const weather = new WeatherGen(W, H);

let state = "title";
let modePlayers = 1;
let p1Index = 0;
let p2Index = 1;
let selectTurn = 1;

let scrollSpeed = 0;
let worldTime = 0;
let lastDt = 1 / 60;
let lastErrLogTime = 0;
let zombieSpawnTimer = 2.6;
let foodSpawnTimer = 8.5;
let starSpawnTimer = 14.0;

let arena = {
  wallLeft: 18,
  wallRight: W - 18,
  walls: []
};
let platforms = [];
let zombies = [];
let thrownEntities = [];
let basketballs = [];
let vinylDiscs = [];
let vomitBlobs = [];
let projectiles = [];
let foodPickups = [];
let starPickup = null;
let players = [];
let particles = [];

const wakeUpBtnRect = { x: W / 2 - 34, y: 8, w: 68, h: 16 };
const confirmYesRect = { x: W / 2 - 54, y: 146, w: 46, h: 20 };
const confirmNoRect = { x: W / 2 + 8, y: 146, w: 46, h: 20 };

function getCurrentZombieCap() {
  return Math.min(MAX_ZOMBIES_HARD, 4 + Math.floor(worldTime / 20));
}

function logThrottledError(tag, err) {
  const now = performance.now();
  if (now - lastErrLogTime > 1200) {
    lastErrLogTime = now;
    console.error(tag, err);
  }
}

function updateWeather(dt) {
  try {
    if (typeof weather.update === "function") {
      weather.update(dt, { state, worldTime, scrollSpeed });
    }
  } catch (err) {
    logThrottledError("weather.update error:", err);
  }
}

function drawWeather() {
  ctx.save();
  try {
    if (typeof weather.draw === "function") {
      weather.draw(ctx, worldTime);
    }
  } catch (err) {
    logThrottledError("weather.draw error:", err);
  }
  ctx.restore();
}

function pushParticle(pt) {
  if (particles.length >= MAX_PARTICLES) particles.shift();
  particles.push(pt);
}

function recordCreatureKill(player, zombie) {
  if (!player || !zombie) return;
  if (!player.killsByType) {
    player.killsByType = {
      blobColossus: 0,
      arachnidOcto: 0,
      axolotlWriggler: 0,
      walkerAbomination: 0
    };
  }
  const type = zombie.creatureType || "blobColossus";
  player.killsByType[type] = (player.killsByType[type] || 0) + 1;
}

function killOrCarcassZombie(index, killerPlayer, points = 60, partsCount = 2) {
  const z = zombies[index];
  if (!z) return;

  if (killerPlayer) {
    killerPlayer.score += points;
    recordCreatureKill(killerPlayer, z);
  }
  detachZombieParts(z, gameCtx, partsCount);
  gameCtx.spawnBurst(z.x + z.w / 2, z.y + z.h / 2, z.coreColor || "#74c256", 8);

  if (!z.isCarcass) {
    zombies[index] = makeZombieCarcass(z, 7.5);
  } else {
    zombies.splice(index, 1);
  }
}

function safeDrawZombie(z, updatePhysics) {
  ctx.save();
  try {
    drawZombie(ctx, z, worldTime, GROUND_Y, platforms, arena, lastDt, GRAVITY, updatePhysics);
  } catch (err) {
    logThrottledError("drawZombie fallback:", err);
    const cx = Number.isFinite(z?.x) ? z.x + (z.coreW || 10) / 2 : W / 2;
    const cy = Number.isFinite(z?.y) ? z.y + (z.coreH || 10) / 2 : GROUND_Y - 5;
    ctx.fillStyle = z?.coreColor || "#74c256";
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

const gameCtx = {
  W,
  H,
  GROUND_Y,
  GRAVITY,
  soundBank,
  commentary,
  registries: bootCtx.registries,
  get scrollSpeed() { return scrollSpeed; },
  get platforms() { return platforms; },
  get arena() { return arena; },
  get zombies() { return zombies; },
  get players() { return players; },
  get basketballs() { return basketballs; },
  get vinylDiscs() { return vinylDiscs; },

  spawnBurst(x, y, color, count = 6) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const safeCount = Math.min(count, 10);
    for (let i = 0; i < safeCount; i++) {
      pushParticle({
        x,
        y,
        vx: (Math.random() - 0.5) * 85,
        vy: (Math.random() - 0.5) * 85 - 20,
        life: 0.3 + Math.random() * 0.22,
        color
      });
    }
  },

  spawnVomitBarrage(sourceZombie, count = 6, zombieEggCount = 1) {
    const cap = getCurrentZombieCap();
    if (zombies.length >= cap) return;

    const baseDir = (sourceZombie.vx ?? -1) >= 0 ? 1 : -1;
    const originX = sourceZombie.x + sourceZombie.coreW / 2;
    const originY = sourceZombie.y + sourceZombie.coreH / 2;

    this.spawnBurst(originX, originY, "#74c256", 7);

    const availableSlots = Math.max(0, cap - zombies.length);
    const eggsToSpawn = Math.min(zombieEggCount, availableSlots, 2);

    for (let i = 0; i < count; i++) {
      if (vomitBlobs.length >= MAX_VOMIT_BLOBS) vomitBlobs.shift();
      const t = count === 1 ? 0.5 : i / (count - 1);
      const spread = -0.75 + t * 1.5;
      const speed = 62 + Math.random() * 34;
      vomitBlobs.push({
        x: originX,
        y: originY,
        vx: Math.cos(spread) * speed * baseDir,
        vy: Math.sin(spread) * speed - 30,
        r: 3.5,
        color: i < eggsToSpawn ? "#6ed6e0" : "#74c256",
        life: 3.0,
        hatchesIntoZombie: i < eggsToSpawn
      });
    }
  },

  stunNearbyZombies(cx, cy, radius, duration = 2.4) {
    for (const z of zombies) {
      if (z.emergingTimer > 0 || z.isCarcass || z.hyperspaceLaunch) continue;
      const dx = z.x + z.w / 2 - cx;
      const dy = z.y + z.h / 2 - cy;
      if (Math.hypot(dx, dy) <= radius) {
        z.stunTimer = Math.max(z.stunTimer, duration);
      }
    }
  },

  shockwaveZombies(sourcePlayer, radius = 130) {
    const cx = sourcePlayer.x + sourcePlayer.w / 2;
    const cy = sourcePlayer.y + sourcePlayer.h / 2;
    for (let i = zombies.length - 1; i >= 0; i--) {
      const z = zombies[i];
      if (z.hyperspaceLaunch) continue;
      const dx = z.x + z.w / 2 - cx;
      const dy = z.y + z.h / 2 - cy;
      if (Math.hypot(dx, dy) <= radius) {
        killOrCarcassZombie(i, sourcePlayer, 50, 2);
      }
    }
  },

  performMeleeOrGrab(attacker, opts = {}) {
    const range = opts.range ?? 24;
    const power = opts.power ?? 1.0;
    const knockbackX = opts.knockbackX ?? 110;
    const skipZombies = opts.skipZombies ?? false;
    const hitX = attacker.facing === 1 ? attacker.x + attacker.w : attacker.x - range;
    const hitY = attacker.y + 4;
    const hitH = attacker.h - 4;

    this.spawnBurst(hitX + range / 2, hitY + hitH / 2, attacker.colors.accent, 5);

    if (!skipZombies) {
      for (let i = zombies.length - 1; i >= 0; i--) {
        const z = zombies[i];
        if (z.emergingTimer > 0 || z.hyperspaceLaunch) continue;
        if (hitX < z.x + z.w && hitX + range > z.x && hitY < z.y + z.h && hitY + hitH > z.y) {
          if (power >= 1.1 || z.isCarcass) {
            killOrCarcassZombie(i, attacker, 50, 2);
          } else {
            detachZombieParts(z, this, 1);
            z.stunTimer = Math.max(z.stunTimer, 1.8);
            z.vx = attacker.facing * knockbackX * 0.4;
          }
        }
      }
    }

    for (const other of players) {
      if (other === attacker || !other.alive) continue;
      if (
        hitX < other.x + other.w &&
        hitX + range > other.x &&
        hitY < other.y + other.h &&
        hitY + hitH > other.y
      ) {
        other.vx = attacker.facing * knockbackX;
        other.vy = -80;
        other.launchedBySlot = attacker.slot;
        other.launchTimer = 1.2;
        if (other.invuln <= 0) {
          other.hp = Math.max(0, other.hp - PLAYER_VS_PLAYER_DAMAGE);
          other.invuln = 0.25;
          if (other.hp <= 0) other.alive = false;
        }
      }
    }
  },

  performGrabOrThrow(player, opts = {}) {
    const throwSpeed = opts.throwSpeed ?? 210;

    if (player.grabbedEntity) {
      const target = player.grabbedEntity;
      player.grabbedEntity = null;

      if (target.isZombie) {
        thrownEntities.push({
          ...target,
          isZombie: true,
          isCarcass: true,
          isCrushedPickup: false,
          flipped90: false,
          thrownByPlayer: player,
          vx: player.facing * throwSpeed,
          vy: -120,
          life: 2.2
        });
      } else {
        target.grabbedBy = null;
        target.vx = player.facing * throwSpeed;
        target.vy = -120;
        target.launchedBySlot = player.slot;
        target.launchTimer = 1.4;
        thrownEntities.push({
          entity: target,
          isZombie: false,
          thrownByPlayer: player,
          life: 1.4
        });
      }

      this.spawnBurst(target.x + target.w / 2, target.y + target.h / 2, "#eef6ff", 6);
      return;
    }

    const reachX = player.facing === 1 ? player.x + player.w : player.x - 24;
    for (let i = zombies.length - 1; i >= 0; i--) {
      const z = zombies[i];
      if (z.emergingTimer > 0 || z.hyperspaceLaunch) continue;
      if (
        reachX < z.x + z.w &&
        reachX + 24 > z.x &&
        player.y < z.y + z.h &&
        player.y + player.h > z.y
      ) {
        zombies.splice(i, 1);
        const carcass = z.isCarcass ? z : makeZombieCarcass(z, 9.0);
        player.grabbedEntity = {
          ...carcass,
          isZombie: true,
          x: player.x + (player.w - carcass.w) / 2,
          y: player.y - carcass.h - 2
        };
        return;
      }
    }

    for (const other of players) {
      if (other === player || !other.alive) continue;
      if (
        reachX < other.x + other.w &&
        reachX + 24 > other.x &&
        player.y < other.y + other.h &&
        player.y + player.h > other.y
      ) {
        other.grabbedBy = player;
        player.grabbedEntity = other;
        return;
      }
    }
  }
};

function getCanvasCoords(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * W,
    y: ((clientY - rect.top) / rect.height) * H
  };
}

function insideRect(pt, r) {
  return pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h;
}

canvas.addEventListener("pointerdown", (e) => {
  const pt = getCanvasCoords(e.clientX, e.clientY);

  if (state === "playing" && insideRect(pt, wakeUpBtnRect)) {
    state = "confirmWakeUp";
    return;
  }

  if (state === "confirmWakeUp") {
    if (insideRect(pt, confirmYesRect)) state = "gameover";
    else if (insideRect(pt, confirmNoRect)) state = "playing";
    return;
  }

  if (state === "gameover") state = "title";
});

function handleActions() {
  if (state === "title") {
    if (input.justPressed("P1_LEFT") || input.justPressed("P1_RIGHT") || input.justPressed("P2_LEFT") || input.justPressed("P2_RIGHT")) {
      modePlayers = modePlayers === 1 ? 2 : 1;
    }
    if (input.justPressed("MODE_1P")) {
      modePlayers = 1;
      selectTurn = 1;
      state = "select";
      return;
    }
    if (input.justPressed("MODE_2P") || input.justPressed("P2_ATK1")) {
      modePlayers = 2;
      selectTurn = 1;
      state = "select";
      return;
    }
    if (input.justPressed("UI_CONFIRM") || input.justPressed("P1_ATK1")) {
      selectTurn = 1;
      state = "select";
    }
    return;
  }

  if (state === "select") {
    const move = (idx, dir) => (idx + dir + CHARACTERS.length) % CHARACTERS.length;
    const isP1Turn = selectTurn === 1;

    const right = input.justPressed("P1_RIGHT") || input.justPressed("P2_RIGHT");
    const left  = input.justPressed("P1_LEFT")  || input.justPressed("P2_LEFT");
    const down  = input.justPressed("P1_DOWN")  || input.justPressed("P2_DOWN");
    const up    = input.justPressed("P1_UP")    || input.justPressed("P2_UP");
    const confirm = input.justPressed("UI_CONFIRM") || input.justPressed("P1_ATK1") || input.justPressed("P2_ATK1");

    if (isP1Turn) {
      if (right) p1Index = move(p1Index, 1);
      if (left)  p1Index = move(p1Index, -1);
      if (down)  p1Index = move(p1Index, 4);
      if (up)    p1Index = move(p1Index, -4);
      if (confirm) {
        if (modePlayers === 2) selectTurn = 2;
        else startGame();
      }
    } else {
      if (right) p2Index = move(p2Index, 1);
      if (left)  p2Index = move(p2Index, -1);
      if (down)  p2Index = move(p2Index, 4);
      if (up)    p2Index = move(p2Index, -4);
      if (confirm) startGame();
    }
    return;
  }

  if (state === "playing") {
    if (input.justPressed("UI_BACK")) {
      state = "confirmWakeUp";
      return;
    }

    if (input.justPressed("DEBUG_BONUS")) {
      const p1 = players[0];
      if (p1?.alive) {
        if ((p1.bonusTimer || 0) > 0) {
          p1.bonusTimer = 0;
          p1.invuln = 0;
        } else if (p1.ability?.onBonusActivate) {
          p1.ability.onBonusActivate(p1, gameCtx);
        } else {
          p1.bonusTimer = 8.0;
          p1.invuln = 8.0;
        }
      }
      return;
    }

    const p1 = players[0];
    const p2 = players[1];

    if (p1?.alive) {
      if (input.justPressed("P1_UP") || (modePlayers === 1 && (input.justPressed("P2_UP") || input.justPressed("UI_CONFIRM")))) {
        p1.triggerJump(gameCtx);
      }
      if (input.justPressed("P1_ATK1")) p1.triggerAttack1(gameCtx);
      if (input.justPressed("P1_ATK2")) p1.startAttack2();
      if (input.justReleased("P1_ATK2")) p1.releaseAttack2(gameCtx);
    }

    if (modePlayers === 2 && p2?.alive) {
      if (input.justPressed("P2_UP")) p2.triggerJump(gameCtx);
      if (input.justPressed("P2_ATK1")) p2.triggerAttack1(gameCtx);
      if (input.justPressed("P2_ATK2")) p2.startAttack2();
      if (input.justReleased("P2_ATK2")) p2.releaseAttack2(gameCtx);
    }
    return;
  }

  if (state === "confirmWakeUp") {
    if (input.justPressed("UI_YES") || input.justPressed("UI_CONFIRM") || input.justPressed("P1_ATK1")) {
      state = "gameover";
    } else if (input.justPressed("UI_NO") || input.justPressed("UI_BACK") || input.justPressed("P1_ATK2")) {
      state = "playing";
    }
    return;
  }

  if (state === "gameover") {
    if (input.justPressed("UI_CONFIRM") || input.justPressed("UI_RESTART") || input.justPressed("P1_ATK1") || input.justPressed("P2_ATK1")) {
      state = "title";
    }
  }
}

function buildMazeArena() {
  const blocks = background.getMazeBlocks ? background.getMazeBlocks() : [];
  arena = {
    wallLeft: 18,
    wallRight: W - 18,
    walls: blocks
  };

  platforms = blocks
    .filter((b) => b.w >= b.h)
    .map((b) => ({ x: b.x, y: b.y, w: b.w, h: Math.min(8, b.h) }));
}

function startGame() {
  state = "playing";
  worldTime = 0;
  scrollSpeed = 0;
  zombieSpawnTimer = 2.6;
  foodSpawnTimer = 8.5;
  starSpawnTimer = 14.0;

  background.randomizeTheme();
  buildMazeArena();
  camera.configure({ mode: "fixed" }, { width: W, height: H });
  if (typeof weather.reset === "function") weather.reset();

  zombies = [];
  thrownEntities = [];
  basketballs = [];
  vinylDiscs = [];
  vomitBlobs = [];
  projectiles = [];
  foodPickups = [];
  starPickup = null;
  particles = [];

  const isMirror = modePlayers === 2 && p1Index === p2Index;
  players = [new Player(CHARACTERS[p1Index], 1, 44, GROUND_Y - 28, isMirror)];
  if (modePlayers === 2) {
    players.push(new Player(CHARACTERS[p2Index], 2, 66, GROUND_Y - 28, isMirror));
  }
  for (const p of players) {
    p.killsByType = {
      blobColossus: 0,
      arachnidOcto: 0,
      axolotlWriggler: 0,
      walkerAbomination: 0
    };
  }
}

function getPlayerInput(slot) {
  if (slot === 1) {
    return {
      left: input.isDown("P1_LEFT") || (modePlayers === 1 && input.isDown("P2_LEFT")),
      right: input.isDown("P1_RIGHT") || (modePlayers === 1 && input.isDown("P2_RIGHT")),
      up: input.isDown("P1_UP") || (modePlayers === 1 && input.isDown("P2_UP")),
      down: input.isDown("P1_DOWN") || (modePlayers === 1 && input.isDown("P2_DOWN"))
    };
  }
  return {
    left: input.isDown("P2_LEFT"),
    right: input.isDown("P2_RIGHT"),
    up: input.isDown("P2_UP"),
    down: input.isDown("P2_DOWN")
  };
}

function resolveEntityMazeCollisions(ent) {
  ent.x = Math.max(arena.wallLeft, Math.min(arena.wallRight - ent.w, ent.x));
  if (ent.y + ent.h > GROUND_Y) {
    ent.y = GROUND_Y - ent.h;
    if (ent.vy > 0) ent.vy = 0;
    ent.grounded = true;
  }

  for (const w of arena.walls || []) {
    if (ent.x + ent.w <= w.x || ent.x >= w.x + w.w || ent.y + ent.h <= w.y || ent.y >= w.y + w.h) {
      continue;
    }
    const overlapLeft = ent.x + ent.w - w.x;
    const overlapRight = w.x + w.w - ent.x;
    const overlapTop = ent.y + ent.h - w.y;
    const overlapBottom = w.y + w.h - ent.y;
    const minOverlap = Math.min(overlapLeft, overlapRight, overlapTop, overlapBottom);

    if (minOverlap === overlapTop && (ent.vy ?? 0) >= 0) {
      ent.y = w.y - ent.h;
      ent.vy = 0;
      ent.grounded = true;
    } else if (minOverlap === overlapBottom && (ent.vy ?? 0) < 0) {
      ent.y = w.y + w.h;
      ent.vy = 0;
    } else if (minOverlap === overlapLeft) {
      ent.x = w.x - ent.w;
      if (ent.vx > 0) ent.vx *= -0.4;
    } else if (minOverlap === overlapRight) {
      ent.x = w.x + w.w;
      if (ent.vx < 0) ent.vx *= -0.4;
    }
  }
}

function spawnStarPickup() {
  starPickup = {
    x: 150 + Math.random() * (W - 220),
    y: GROUND_Y - 70 - Math.random() * 55,
    vx: (Math.random() > 0.5 ? 1 : -1) * 32,
    vy: -20,
    life: 14.0
  };
}

function spawnFoodPickup() {
  if (foodPickups.length >= 4) return;
  const item = FOOD_ITEMS[Math.floor(Math.random() * FOOD_ITEMS.length)];
  const onPlatform = platforms.length > 0 && Math.random() > 0.35;
  if (onPlatform) {
    const pl = platforms[Math.floor(Math.random() * platforms.length)];
    foodPickups.push({
      item,
      x: pl.x + Math.max(4, (pl.w - 10) / 2),
      y: pl.y - 12,
      life: 16.0
    });
  } else {
    foodPickups.push({
      item,
      x: arena.wallLeft + 24 + Math.random() * (arena.wallRight - arena.wallLeft - 68),
      y: GROUND_Y - 12,
      life: 16.0
    });
  }
}

function updateThrownEntities(dt) {
  for (let i = thrownEntities.length - 1; i >= 0; i--) {
    const te = thrownEntities[i];
    te.life -= dt;
    updateDetachedParts(te, dt, GRAVITY);

    if (te.isZombie) {
      te.x += te.vx * dt;
      te.y += te.vy * dt;
      te.vy += GRAVITY * 0.65 * dt;
      resolveEntityMazeCollisions(te);

      for (let j = zombies.length - 1; j >= 0; j--) {
        const z = zombies[j];
        if (z.hyperspaceLaunch) continue;
        if (te.x < z.x + z.w && te.x + te.w > z.x && te.y < z.y + z.h && te.y + te.h > z.y) {
          if (te.thrownByPlayer) {
            te.thrownByPlayer.score += 75;
            recordCreatureKill(te.thrownByPlayer, z);
          }
          detachZombieParts(z, gameCtx, 2);
          gameCtx.spawnBurst(z.x + z.w / 2, z.y + z.h / 2, z.coreColor, 8);
          zombies.splice(j, 1);
        }
      }

      for (const p of players) {
        if (!p.alive || p === te.thrownByPlayer) continue;
        if (te.x < p.x + p.w && te.x + te.w > p.x && te.y < p.y + p.h && te.y + te.h > p.y) {
          p.vx += Math.sign(te.vx || 1) * 90;
          if (p.invuln <= 0) {
            p.hp = Math.max(0, p.hp - PLAYER_VS_PLAYER_DAMAGE);
            p.invuln = 0.35;
            if (p.hp <= 0) p.alive = false;
          }
        }
      }

      if (te.life <= 0 || te.y + te.h >= GROUND_Y) {
        gameCtx.spawnBurst(te.x + te.w / 2, Math.min(te.y + te.h / 2, GROUND_Y), te.coreColor, 5);
        thrownEntities.splice(i, 1);
      }
    } else {
      const target = te.entity;
      if (!target?.alive || te.life <= 0 || target.grounded) {
        thrownEntities.splice(i, 1);
      }
    }
  }
}

function updateVomitBlobs(dt) {
  const cap = getCurrentZombieCap();
  for (let i = vomitBlobs.length - 1; i >= 0; i--) {
    const vb = vomitBlobs[i];
    vb.x += vb.vx * dt;
    vb.y += vb.vy * dt;
    vb.vy += GRAVITY * 0.32 * dt;
    vb.life -= dt;

    if (vb.x < arena.wallLeft || vb.x > arena.wallRight) {
      vb.vx *= -0.7;
      vb.x = Math.max(arena.wallLeft + 2, Math.min(arena.wallRight - 2, vb.x));
    }

    let hitPlayer = false;
    for (const p of players) {
      if (!p.alive || p.invuln > 0) continue;
      if (vb.x > p.x - 2 && vb.x < p.x + p.w + 2 && vb.y > p.y - 2 && vb.y < p.y + p.h + 2) {
        p.hp = Math.max(0, p.hp - 9);
        p.invuln = 0.7;
        gameCtx.spawnBurst(vb.x, vb.y, "#74c256", 5);
        if (p.hp <= 0) p.alive = false;
        hitPlayer = true;
        break;
      }
    }
    if (hitPlayer) {
      vomitBlobs.splice(i, 1);
      continue;
    }

    if (vb.y + vb.r >= GROUND_Y || vb.life <= 0) {
      if (vb.hatchesIntoZombie && zombies.length < cap) {
        const hatched = spawnZombie(W, GROUND_Y, platforms, arena, worldTime, zombies);
        hatched.x = Math.max(arena.wallLeft + 10, Math.min(arena.wallRight - 24, vb.x));
        hatched.y = GROUND_Y - hatched.h;
        hatched.spawnMode = "floorHand";
        hatched.emergingTimer = 0.9;
        hatched.emergingMaxTimer = 0.9;
        zombies.push(hatched);
        gameCtx.spawnBurst(vb.x, GROUND_Y - 2, "#6ed6e0", 6);
      } else {
        gameCtx.spawnBurst(vb.x, Math.min(vb.y, GROUND_Y), "#74c256", 3);
      }
      vomitBlobs.splice(i, 1);
    }
  }
}

function updatePlaying(dt) {
  worldTime += dt;
  updateWeather(dt);

  const cap = getCurrentZombieCap();
  zombieSpawnTimer -= dt;
  if (zombieSpawnTimer <= 0) {
    const baseDelay = Math.max(2.0, 4.6 - worldTime * 0.02);
    zombieSpawnTimer = baseDelay + Math.random() * 1.4;
    if (zombies.length < cap) {
      zombies.push(spawnZombie(W, GROUND_Y, platforms, arena, worldTime, zombies));
    }
  }

  foodSpawnTimer -= dt;
  if (foodSpawnTimer <= 0) {
    foodSpawnTimer = 8.0 + Math.random() * 5.0;
    spawnFoodPickup();
  }

  if (!starPickup) {
    starSpawnTimer -= dt;
    if (starSpawnTimer <= 0) {
      starSpawnTimer = 14.0 + Math.random() * 7.0;
      spawnStarPickup();
    }
  }

  for (const p of players) {
    if (!p.alive) continue;
    p.update(dt, getPlayerInput(p.slot), gameCtx);
    const isNorppaSeal = p.char.id === "norppaKid" && (p.bonusTimer || 0) > 0;
    if (!isNorppaSeal) {
      resolveEntityMazeCollisions(p);
    }
    if (p.launchTimer > 0) {
      p.launchTimer = Math.max(0, p.launchTimer - dt);
      if (p.launchTimer === 0) p.launchedBySlot = null;
    }
  }

  updateGygucyferProjectiles(dt, gameCtx);
  updateThrownEntities(dt);
  updateVomitBlobs(dt);

  if (starPickup) {
    starPickup.life -= dt;
    let fleeX = 0;
    let fleeY = 0;
    for (const p of players) {
      if (!p.alive) continue;
      const dx = starPickup.x - (p.x + p.w / 2);
      const dy = starPickup.y - (p.y + p.h / 2);
      const dist = Math.hypot(dx, dy);
      if (dist < 62 && dist > 1) {
        fleeX += (dx / dist) * 70;
        fleeY += (dy / dist) * 58;
      }
    }
    starPickup.vx += (fleeX - starPickup.vx) * Math.min(1, dt * 4);
    starPickup.vy += (fleeY + Math.sin(worldTime * 5) * 20 - starPickup.vy) * Math.min(1, dt * 4);
    starPickup.x += starPickup.vx * dt;
    starPickup.y += starPickup.vy * dt;
    starPickup.x = Math.max(arena.wallLeft + 8, Math.min(arena.wallRight - 14, starPickup.x));
    starPickup.y = Math.max(30, Math.min(GROUND_Y - 18, starPickup.y));

    for (const p of players) {
      if (!p.alive) continue;
      if (p.x < starPickup.x + 8 && p.x + p.w > starPickup.x && p.y < starPickup.y + 8 && p.y + p.h > starPickup.y) {
        if (p.ability?.onStarActivate) p.ability.onStarActivate(p, gameCtx);
        else {
          p.starTimer = 5.5;
          p.invuln = 5.5;
        }
        if (p.hp >= p.maxHp && p.ability?.onBonusActivate) {
          p.ability.onBonusActivate(p, gameCtx);
          p.score += 100;
        }
        starPickup = null;
        break;
      }
    }
    if (starPickup && starPickup.life <= 0) starPickup = null;
  }

  for (let i = foodPickups.length - 1; i >= 0; i--) {
    const f = foodPickups[i];
    f.life -= dt;
    let eaten = false;
    for (const p of players) {
      if (!p.alive) continue;
      if (p.x < f.x + 10 && p.x + p.w > f.x && p.y < f.y + 10 && p.y + p.h > f.y) {
        p.eatFood(f.item);
        gameCtx.spawnBurst(f.x + 5, f.y + 5, f.item.accentColor, 6);
        eaten = true;
        break;
      }
    }
    if (eaten || f.life <= 0) foodPickups.splice(i, 1);
  }

  for (let i = zombies.length - 1; i >= 0; i--) {
    const z = zombies[i];
    updateDetachedParts(z, dt, GRAVITY);

    if (z.hyperspaceLaunch) {
      z.x += z.vx * dt;
      z.y += z.vy * dt;
      if (z.y + z.h < -36) {
        zombies.splice(i, 1);
      }
      continue;
    }

    if (z.isCarcass) {
      updateZombieBehaviors(z, dt, gameCtx, worldTime);

      const gravMult = z.carcassFlying ? 0.65 : 0.85;
      z.vy += GRAVITY * gravMult * dt;
      z.x += z.vx * dt;
      z.y += z.vy * dt;
      resolveEntityMazeCollisions(z);

      if (z.y + z.h >= GROUND_Y) {
        z.y = GROUND_Y - z.h;
        if (z.carcassFlying && (z.bouncesLeft || 0) > 0) {
          z.bouncesLeft -= 1;
          z.vy = -75;
          z.vx *= 0.62;
        } else {
          z.carcassFlying = false;
          z.carcassKickedBy = null;
          z.flipped90 = true;
          z.vy = 0;
          z.vx *= Math.pow(0.04, dt);
          if (Math.abs(z.vx) < 2) z.vx = 0;
        }
      } else if (!z.carcassFlying) {
        z.vx *= Math.pow(0.2, dt);
      }

      if (z.carcassFlying && Math.hypot(z.vx, z.vy) > 45) {
        const kicker = z.carcassKickedBy;

        for (let j = zombies.length - 1; j >= 0; j--) {
          if (j === i) continue;
          const otherZ = zombies[j];
          if (otherZ.isCarcass || otherZ.emergingTimer > 0 || otherZ.hyperspaceLaunch) continue;
          if (z.x < otherZ.x + otherZ.w && z.x + z.w > otherZ.x && z.y < otherZ.y + otherZ.h && z.y + z.h > otherZ.y) {
            killOrCarcassZombie(j, kicker, 80, 2);
            if (j < i) i--;
          }
        }

        for (const otherP of players) {
          if (!otherP.alive || otherP === kicker) continue;
          if (z.x < otherP.x + otherP.w && z.x + z.w > otherP.x && z.y < otherP.y + otherP.h && z.y + z.h > otherP.y) {
            otherP.vx += Math.sign(z.vx || 1) * 115;
            otherP.vy = Math.min(otherP.vy, -75);
            if (otherP.invuln <= 0) {
              const smallCarcassDamage = Math.max(2, Math.round(PLAYER_VS_PLAYER_DAMAGE * 0.35));
              otherP.hp = Math.max(0, otherP.hp - smallCarcassDamage);
              otherP.invuln = 0.45;
              gameCtx.spawnBurst(otherP.x + otherP.w / 2, otherP.y + otherP.h / 2, "#e83a48", 6);
              if (otherP.hp <= 0) otherP.alive = false;
            }
            z.carcassFlying = false;
            z.carcassKickedBy = null;
            break;
          }
        }
      }

      if ((z.carcassLife ?? 0) <= 0) {
        zombies.splice(i, 1);
      }
      continue;
    }

    if (z.emergingTimer > 0) {
      z.emergingTimer = Math.max(0, z.emergingTimer - dt);
      continue;
    }

    if (z.stunTimer > 0) {
      z.stunTimer = Math.max(0, z.stunTimer - dt);
    }

    updateZombieBehaviors(z, dt, gameCtx, worldTime);

    if (z.flyingFromKick) {
      z.x += z.vx * dt;
      z.y += z.vy * dt;
      z.vy += GRAVITY * 0.65 * dt;
      resolveEntityMazeCollisions(z);

      for (const p of players) {
        if (!p.alive || p === z.kickedByPlayer) continue;
        if (z.x < p.x + p.w && z.x + z.w > p.x && z.y < p.y + p.h && z.y + z.h > p.y) {
          p.vx += Math.sign(z.vx || 1) * 95;
          if (p.invuln <= 0) {
            p.hp = Math.max(0, p.hp - PLAYER_VS_PLAYER_DAMAGE);
            p.invuln = 0.35;
            if (p.hp <= 0) p.alive = false;
          }
        }
      }

      if (z.y + z.h >= GROUND_Y) {
        z.y = GROUND_Y - z.h;
        if (z.bouncesLeft > 0) {
          z.bouncesLeft -= 1;
          z.vy = -80;
          z.vx *= 0.6;
        } else {
          z.vy = 0;
          z.vx = 0;
          z.flyingFromKick = false;
          z.flipped90 = true;
          z.stunTimer = 2.6;
        }
      }
    } else if (z.stunTimer <= 0) {
      z.flipped90 = false;

      if (z.spawnMode === "skyDrop" && z.y + z.h < GROUND_Y && z.aiRole !== "stalker") {
        z.vy += GRAVITY * 0.35 * dt;
        z.y += z.vy * dt;
        for (const pl of platforms) {
          if (z.x + z.w > pl.x && z.x < pl.x + pl.w && z.y + z.h >= pl.y && z.y + z.h <= pl.y + 10 && z.vy >= 0) {
            z.y = pl.y - z.h;
            z.vy = 0;
            z.spawnMode = "platform";
            break;
          }
        }
        if (z.y + z.h >= GROUND_Y) {
          z.y = GROUND_Y - z.h;
          z.vy = 0;
          z.spawnMode = "ground";
        }
      }

      z.x += z.vx * dt;
      if (z.x <= arena.wallLeft) {
        z.x = arena.wallLeft;
        z.vx = Math.abs(z.vx || z.baseSpeed);
      } else if (z.x + z.w >= arena.wallRight) {
        z.x = arena.wallRight - z.w;
        z.vx = -Math.abs(z.vx || z.baseSpeed);
      }

      for (const w of arena.walls || []) {
        if (z.x + z.w > w.x && z.x < w.x + w.w && z.y + z.h > w.y && z.y < w.y + w.h) {
          if (z.creatureType === "arachnidOcto" || z.creatureType === "axolotlWriggler") {
            z.y = Math.max(w.y - z.h, z.y - 22 * dt);
          } else {
            z.vx *= -1;
          }
        }
      }

      if (z.archetype === "spitter" && projectiles.length < MAX_PROJECTILES) {
        z.spitCooldown -= dt;
        if (z.spitCooldown <= 0 && z.x > arena.wallLeft + 20 && z.x < arena.wallRight - 20) {
          z.spitCooldown = 4.4 + Math.random() * 2.5;
          const dir = z.vx >= 0 ? 1 : -1;
          projectiles.push({
            x: z.x + z.w / 2,
            y: z.y + 4,
            vx: dir * 75,
            vy: -14,
            color: "#74c256"
          });
        }
      }
    }

    for (const p of players) {
      if (!p.alive) continue;
      if (p.x < z.x + z.w && p.x + p.w > z.x && p.y < z.y + z.h && p.y + p.h > z.y) {
        if (p.char.id === "norppaKid") {
          const canCrush = p.ability?.canHeadCrushZombie ? p.ability.canHeadCrushZombie(p, z) : false;
          if (canCrush || p.starTimer > 0) {
            killOrCarcassZombie(i, p, 65, 2);
            if (p.ability?.onZombieCrushed && zombies[i]?.isCarcass) {
              p.ability.onZombieCrushed(p, z, gameCtx);
            }
            break;
          } else if (p.invuln <= 0) {
            const extraTrapBonus = p.launchTimer > 0 ? 4 : 0;
            p.hp = Math.max(0, p.hp - (ZOMBIE_CONTACT_DAMAGE + extraTrapBonus));
            p.invuln = 0.9;
            p.launchTimer = 0;
            gameCtx.spawnBurst(p.x + p.w / 2, p.y + p.h / 2, "#e83a48", 6);
            if (p.hp <= 0) p.alive = false;
          }
        } else {
          const stompFromAbove = p.vy > 0 && p.y + p.h - p.vy * dt <= z.y + 8;
          if (stompFromAbove || p.starTimer > 0) {
            if (stompFromAbove) p.vy = -190;
            killOrCarcassZombie(i, p, 60, 2);
            if (p.ability?.onZombieCrushed) {
              p.ability.onZombieCrushed(p, z, gameCtx);
            }
            break;
          } else if (p.invuln <= 0) {
            const extraTrapBonus = p.launchTimer > 0 ? 4 : 0;
            p.hp = Math.max(0, p.hp - (ZOMBIE_CONTACT_DAMAGE + extraTrapBonus));
            p.invuln = 0.9;
            p.launchTimer = 0;
            gameCtx.spawnBurst(p.x + p.w / 2, p.y + p.h / 2, "#e83a48", 6);
            if (p.hp <= 0) p.alive = false;
          }
        }
      }
    }
  }

  for (let i = projectiles.length - 1; i >= 0; i--) {
    const pr = projectiles[i];
    pr.x += pr.vx * dt;
    pr.y += pr.vy * dt;
    pr.vy += 16 * dt;

    for (const p of players) {
      if (!p.alive || p.invuln > 0) continue;
      if (pr.x > p.x && pr.x < p.x + p.w && pr.y > p.y && pr.y < p.y + p.h) {
        p.hp = Math.max(0, p.hp - 10);
        p.invuln = 0.7;
        projectiles.splice(i, 1);
        if (p.hp <= 0) p.alive = false;
        break;
      }
    }
    if (pr && (pr.x < arena.wallLeft || pr.x > arena.wallRight || pr.y > GROUND_Y)) {
      projectiles.splice(i, 1);
    }
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
    if (pt.life <= 0) particles.splice(i, 1);
  }

  camera.update(players);

  if (players.length > 0 && players.every((p) => !p.alive)) state = "gameover";
}

function drawStarShape(ctx, cx, cy, spikes, outerRadius, innerRadius, fillStyle) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerRadius);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerRadius, cy + Math.sin(rot) * outerRadius);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerRadius, cy + Math.sin(rot) * innerRadius);
    rot += step;
  }
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
  ctx.restore();
}

function drawTitle() {
  background.draw(ctx, worldTime);
  drawWeather();

  ctx.textAlign = "center";
  ctx.fillStyle = "#e83a48";
  ctx.font = "bold 25px monospace";
  ctx.fillText("MARGALLO'S BROS", W / 2, 74);

  ctx.fillStyle = "#f4c24e";
  ctx.font = "bold 12px monospace";
  ctx.fillText("X-MAS ZOMBIE NIGHTMARE 2026", W / 2, 98);

  ctx.fillStyle = modePlayers === 1 ? "#f4c24e" : "#eef6ff";
  ctx.font = "11px monospace";
  ctx.fillText(modePlayers === 1 ? "▶ [1] 1 PLAYER" : "  [1] 1 PLAYER", W / 2 - 75, 152);

  ctx.fillStyle = modePlayers === 2 ? "#6ed6e0" : "#eef6ff";
  ctx.fillText(modePlayers === 2 ? "▶ [2] 2 PLAYERS" : "  [2] 2 PLAYERS", W / 2 + 75, 152);

  ctx.fillStyle = "#6ed6e0";
  ctx.font = "9px monospace";
  ctx.fillText("◄/► SCEGLI • OK / A / INVIO PER INIZIARE", W / 2, 212);
}

function drawSelect() {
  background.draw(ctx, worldTime);
  drawWeather();

  ctx.textAlign = "center";
  ctx.fillStyle = "#f4c24e";
  ctx.font = "bold 12px monospace";
  ctx.fillText(
    modePlayers === 2
      ? `SCEGLI PLAYER ${selectTurn} (OK / A / INVIO PER CONFERMARE)`
      : "SCEGLI IL TUO BRO (PAD / FRECCE + OK / A)",
    W / 2,
    28
  );

  const cols = 4;
  const cardW = 104;
  const cardH = 82;
  const startX = (W - cols * (cardW + 8) + 8) / 2;
  const startY = 46;

  CHARACTERS.forEach((ch, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = startX + col * (cardW + 8);
    const y = startY + row * (cardH + 10);

    const isP1 = idx === p1Index;
    const isP2 = modePlayers === 2 && idx === p2Index;

    ctx.fillStyle = "#161f30";
    ctx.fillRect(x, y, cardW, cardH);

    if (isP1 || isP2) {
      ctx.strokeStyle = isP1 && isP2 ? "#d64eb6" : isP1 ? "#f4c24e" : "#6ed6e0";
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, cardW, cardH);
    }

    ctx.fillStyle = ch.colorPrimary;
    ctx.fillRect(x + cardW / 2 - 8, y + 12, 16, 26);
    ctx.fillStyle = ch.colorAccent;
    ctx.fillRect(x + cardW / 2 - 8, y + 12, 16, 6);

    ctx.fillStyle = "#eef6ff";
    ctx.font = "bold 9px monospace";
    ctx.fillText(ch.name.toUpperCase(), x + cardW / 2, y + 54);
    ctx.fillStyle = "#a4b6ce";
    ctx.font = "8px monospace";
    ctx.fillText(ch.style, x + cardW / 2, y + 66);

    if (isP1) {
      ctx.fillStyle = "#f4c24e";
      ctx.fillText("P1", x + 12, y + 12);
    }
    if (isP2) {
      ctx.fillStyle = "#6ed6e0";
      ctx.fillText("P2", x + cardW - 12, y + 12);
    }
  });
}

function drawArenaBorders() {
  ctx.fillStyle = "#18202c";
  ctx.fillRect(0, 0, arena.wallLeft, GROUND_Y);
  ctx.fillRect(arena.wallRight, 0, W - arena.wallRight, GROUND_Y);
}

function drawPlaying() {
  background.draw(ctx, worldTime);
  camera.apply(ctx);
  drawArenaBorders();

  for (const f of foodPickups) {
    drawFoodItem(ctx, f.item, f.x, f.y, worldTime);
  }

  if (starPickup) {
    drawStarShape(ctx, Math.round(starPickup.x + 4), Math.round(starPickup.y + 4), 5, 6, 2.6, "#f4c24e");
  }

  for (const z of zombies) {
    safeDrawZombie(z, true);
  }

  for (const te of thrownEntities) {
    if (te.isZombie) {
      safeDrawZombie(te, true);
    }
  }

  drawGygucyferProjectiles(ctx, gameCtx);

  for (const vb of vomitBlobs) {
    ctx.fillStyle = vb.color;
    ctx.beginPath();
    ctx.arc(Math.round(vb.x), Math.round(vb.y), vb.r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const pr of projectiles) {
    ctx.fillStyle = pr.color;
    ctx.fillRect(Math.round(pr.x), Math.round(pr.y), 4, 4);
  }

  for (const p of players) {
    ctx.save();
    try {
      p.draw(ctx, worldTime);
    } catch (err) {
      logThrottledError("player.draw fallback:", err);
      ctx.fillStyle = p.colors?.primary || "#f4c24e";
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.w, p.h);
    }
    ctx.restore();

    if (p.grabbedEntity && p.grabbedEntity.isZombie) {
      safeDrawZombie(p.grabbedEntity, true);
    }
  }

  for (const pt of particles) {
    ctx.fillStyle = pt.color;
    ctx.fillRect(Math.round(pt.x), Math.round(pt.y), 2, 2);
  }

  camera.reset(ctx);
  drawWeather();

  ctx.textAlign = "left";
  players.forEach((p, idx) => {
    const x = idx === 0 ? 24 : W - 160;
    ctx.fillStyle = "#0c0e16";
    ctx.fillRect(x, 8, 136, 28);
    ctx.fillStyle = "#eef6ff";
    ctx.font = "bold 8px monospace";
    ctx.fillText(`P${p.slot} ${p.char.name.toUpperCase()} ${Math.floor(p.score)}pt`, x + 5, 19);
    ctx.fillStyle = "#242b3a";
    ctx.fillRect(x + 5, 23, 126, 6);
    ctx.fillStyle = p.hp > 35 ? "#74c256" : "#e83a48";
    ctx.fillRect(x + 5, 23, Math.round(126 * (p.hp / p.maxHp)), 6);
  });

  ctx.fillStyle = "#161f30";
  ctx.fillRect(wakeUpBtnRect.x, wakeUpBtnRect.y, wakeUpBtnRect.w, wakeUpBtnRect.h);
  ctx.strokeStyle = "#e83a48";
  ctx.lineWidth = 1;
  ctx.strokeRect(wakeUpBtnRect.x, wakeUpBtnRect.y, wakeUpBtnRect.w, wakeUpBtnRect.h);
  ctx.fillStyle = "#f4c24e";
  ctx.textAlign = "center";
  ctx.font = "bold 8px monospace";
  ctx.fillText("WAKE UP", wakeUpBtnRect.x + wakeUpBtnRect.w / 2, wakeUpBtnRect.y + 11);
}

function drawConfirmWakeUp() {
  drawPlaying();

  ctx.fillStyle = "rgba(12, 14, 22, 0.85)";
  ctx.fillRect(90, 72, W - 180, 114);
  ctx.strokeStyle = "#f4c24e";
  ctx.lineWidth = 2;
  ctx.strokeRect(90, 72, W - 180, 114);

  ctx.textAlign = "center";
  ctx.fillStyle = "#e83a48";
  ctx.font = "bold 16px monospace";
  ctx.fillText("ARE YOU SURE??", W / 2, 104);

  ctx.fillStyle = "#eef6ff";
  ctx.font = "9px monospace";
  ctx.fillText("CHIUDO LA RUN E MOSTRIAMO LE STAT", W / 2, 126);

  ctx.fillStyle = "#2c764a";
  ctx.fillRect(confirmYesRect.x, confirmYesRect.y, confirmYesRect.w, confirmYesRect.h);
  ctx.fillStyle = "#eef6ff";
  ctx.font = "bold 10px monospace";
  ctx.fillText("YES [Y]", confirmYesRect.x + confirmYesRect.w / 2, confirmYesRect.y + 14);

  ctx.fillStyle = "#9e1c2a";
  ctx.fillRect(confirmNoRect.x, confirmNoRect.y, confirmNoRect.w, confirmNoRect.h);
  ctx.fillStyle = "#eef6ff";
  ctx.fillText("NO [N]", confirmNoRect.x + confirmNoRect.w / 2, confirmNoRect.y + 14);
}

function formatEatenSummary(p) {
  const parts = [];
  for (const item of FOOD_ITEMS) {
    const qty = p.eatenItems[item.id] || 0;
    if (qty > 0) parts.push(`${item.label} x${qty}`);
  }
  return parts.length > 0 ? parts.join(", ") : "NESSUN CIBO MANGIATO";
}

function formatKillsSummary(p) {
  const kills = p.killsByType || {};
  const parts = [];
  for (const [key, label] of Object.entries(CREATURE_LABELS)) {
    const qty = kills[key] || 0;
    if (qty > 0) parts.push(`${label} x${qty}`);
  }
  return parts.length > 0 ? parts.join(", ") : "NESSUNA KILL";
}

function drawGameOver() {
  background.draw(ctx, worldTime);
  drawWeather();

  ctx.fillStyle = "rgba(12, 14, 22, 0.88)";
  ctx.fillRect(28, 24, W - 56, H - 48);
  ctx.strokeStyle = "#f4c24e";
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 24, W - 56, H - 48);

  ctx.textAlign = "center";
  ctx.fillStyle = "#e83a48";
  ctx.font = "bold 24px monospace";
  ctx.fillText("WAKE UP!", W / 2, 56);

  ctx.fillStyle = "#a4b6ce";
  ctx.font = "8px monospace";
  ctx.fillText("SCREENSHOT RESULT • MARGALLO'S BROS: X-MAS ZOMBIE NIGHTMARE 2026", W / 2, 70);

  players.forEach((p, idx) => {
    const baseY = idx === 0 ? 92 : 148;
    ctx.fillStyle = "#f4c24e";
    ctx.font = "bold 11px monospace";
    ctx.fillText(
      `P${p.slot} ${p.char.name.toUpperCase()} SURVIVED: ${Math.floor(p.survived)}s  •  SCORE: ${Math.floor(p.score)}`,
      W / 2,
      baseY
    );
    ctx.fillStyle = "#6ed6e0";
    ctx.font = "8px monospace";
    ctx.fillText(`MANGIATO: ${formatEatenSummary(p)}`, W / 2, baseY + 13);
    ctx.fillStyle = "#74c256";
    ctx.fillText(`KILL: ${formatKillsSummary(p)}`, W / 2, baseY + 25);
  });

  ctx.fillStyle = "#eef6ff";
  ctx.font = "10px monospace";
  ctx.fillText("PREMI OK / A / INVIO O TOCCA PER TORNARE ALL'INIZIO", W / 2, 218);
}

let lastTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  lastDt = dt;

  try {
    input.update();
    handleActions();

    if (state === "title") {
      worldTime += dt;
      updateWeather(dt);
      drawTitle();
    } else if (state === "select") {
      worldTime += dt;
      updateWeather(dt);
      drawSelect();
    } else if (state === "playing") {
      updatePlaying(dt);
      drawPlaying();
    } else if (state === "confirmWakeUp") {
      drawConfirmWakeUp();
    } else if (state === "gameover") {
      worldTime += dt;
      updateWeather(dt);
      drawGameOver();
    }
  } catch (err) {
    logThrottledError("GameLoop error:", err);
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);