import { createGameBootstrap } from "./GameBootstrap.js";
import { Camera } from "./Camera.js";
import { UnifiedInput } from "../input/UnifiedInput.js";
import { characterRegistry } from "../characters/index.js";
import { levelRegistry } from "../levels/index.js";
import { vehicleRegistry } from "../vehicles/index.js";
import { skinRegistry } from "../skins/index.js";
import { PeerSync } from "../net/PeerSync.js";
import { exportSnapshot, applySnapshot } from "./StateSerializer.js";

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
  updateZombieBehaviors,
  spawnEpicVomitStream
} from "../graphics/ZombieGen.js";
import { Player } from "../entities/Player.js";
import { getAbilityForChar } from "../abilities/index.js";
import {
  updateGygucyferProjectiles,
  drawGygucyferProjectiles
} from "../abilities/gygucyfer.js";

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = false;

const marqueeTextEl = document.getElementById("level-marquee-text");

const W = canvas.width;
const H = canvas.height;
const GROUND_Y = 236;
const GRAVITY = 640;

const MAX_ZOMBIES_HARD = 9;
const MAX_VOMIT_BLOBS = 18;
const MAX_PROJECTILES = 12;
const MAX_PARTICLES = 90;

const WAVE_CONFIGS = [
  { wave: 1, targetKills: 12, speedMult: 1.00, aggroMult: 1.00, maxActive: 4, spawnDelay: 2.3 },
  { wave: 2, targetKills: 18, speedMult: 1.18, aggroMult: 1.25, maxActive: 5, spawnDelay: 1.9 },
  { wave: 3, targetKills: 24, speedMult: 1.36, aggroMult: 1.50, maxActive: 6, spawnDelay: 1.6 },
  { wave: 4, targetKills: 32, speedMult: 1.54, aggroMult: 1.75, maxActive: 7, spawnDelay: 1.35 },
  { wave: 5, targetKills: 40, speedMult: 1.75, aggroMult: 2.05, maxActive: 9, spawnDelay: 1.05 }
];

const CREATURE_LABELS = {
  blobColossus: "BLOB",
  arachnidOcto: "TENTACOLI",
  axolotlWriggler: "AXOLOTL",
  walkerAbomination: "STALKER"
};

function isPlayableCharacter(ch) {
  if (!ch) return false;
  const id = String(ch.id || "").toLowerCase();
  const name = String(ch.name || "").toLowerCase();
  return (
    id === "norppakid" ||
    id === "norppa_kid" ||
    id === "gygucyfer" ||
    id.includes("cocker") ||
    name.includes("norppa") ||
    name.includes("gygucyfer") ||
    name.includes("cocker")
  );
}

function createMicroSfx() {
  let audioCtx = null;
  const lastAt = Object.create(null);

  const unlock = () => {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === "suspended") audioCtx.resume();
    } catch (_) {}
  };

  const tone = (key, minGapMs, freqStart, freqEnd, dur, type = "triangle", gainPeak = 0.035) => {
    const now = performance.now();
    if (now - (lastAt[key] || 0) < minGapMs) return;
    lastAt[key] = now;
    try {
      if (!audioCtx || audioCtx.state !== "running") return;
      const t = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, t);
      if (freqEnd !== freqStart) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + dur);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(gainPeak, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.01);
    } catch (_) {}
  };

  return {
    unlock,
    jump: () => tone("jump", 85, 290, 520, 0.065, "square", 0.022),
    flutter: () => tone("flutter", 95, 420, 660, 0.055, "sine", 0.024),
    shoryuken: () => tone("shoryuken", 140, 260, 820, 0.14, "sawtooth", 0.028),
    punch: () => tone("punch", 70, 210, 110, 0.05, "triangle", 0.03),
    headbutt: () => tone("headbutt", 80, 240, 125, 0.055, "square", 0.024),
    kick: () => tone("kick", 85, 190, 75, 0.07, "triangle", 0.035),
    shove: () => tone("shove", 90, 150, 65, 0.075, "sine", 0.035),
    throw: () => tone("throw", 85, 360, 180, 0.06, "triangle", 0.025),
    hit: () => tone("hit", 65, 175, 62, 0.065, "square", 0.026),
    warp: () => tone("warp", 130, 540, 920, 0.06, "sine", 0.02),
    powerup: () => tone("powerup", 180, 440, 880, 0.13, "triangle", 0.03),
    starStart: () => tone("starStart", 180, 520, 1180, 0.16, "square", 0.03),
    bonusStart: () => tone("bonusStart", 180, 340, 880, 0.19, "triangle", 0.034),
    statusEnding: () => tone("statusEnding", 320, 740, 520, 0.065, "triangle", 0.02),
    lowHp: () => tone("lowHp", 520, 980, 540, 0.095, "square", 0.022),
    waveClear: () => tone("waveClear", 250, 520, 1040, 0.18, "triangle", 0.035),
    enrage: () => tone("enrage", 300, 320, 140, 0.22, "sawtooth", 0.032)
  };
}

const sfx = createMicroSfx();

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
const weather = new WeatherGen(W, H, { groundY: GROUND_Y });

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
let starSpawnTimer = 9.0;

// Stato Wave (1P) & Last Survivor (2P)
let currentWaveIndex = 0;
let waveKills = 0;
let waveClearPauseTimer = 0;
let stageCleared = false;
let survivorTriggered = false;
let enrageSpeedMult = 1.0;
let enrageAggroMult = 1.0;
let bannerTimer = 0;
let bannerTitle = "";
let bannerSubtitle = "";
let bannerAccent = "#f4c24e";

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
let starPickups = [];
let players = [];
let particles = [];

// Stato multiplayer remoto (PeerJS / State Sync)
let netStatusText = "";
let netSendAccum = 0;

const peerSync = new PeerSync({
  onStatus: (msg) => {
    netStatusText = msg;
    if (marqueeTextEl) marqueeTextEl.textContent = msg.toUpperCase();
  },
  onSnapshot: (snap) => {
    const proxy = {
      state, modePlayers, worldTime, stageCleared, survivorTriggered,
      currentWaveIndex, waveKills, bannerTimer, bannerTitle, bannerSubtitle, bannerAccent,
      players, zombies, basketballs, vinylDiscs, vomitBlobs, projectiles, foodPickups, starPickups
    };
    applySnapshot(snap, proxy);
    state = proxy.state;
    modePlayers = proxy.modePlayers;
    worldTime = proxy.worldTime;
    stageCleared = proxy.stageCleared;
    survivorTriggered = proxy.survivorTriggered;
    currentWaveIndex = proxy.currentWaveIndex;
    waveKills = proxy.waveKills;
    bannerTimer = proxy.bannerTimer;
    bannerTitle = proxy.bannerTitle;
    bannerSubtitle = proxy.bannerSubtitle;
    bannerAccent = proxy.bannerAccent;
    players = proxy.players;
    zombies = proxy.zombies;
    basketballs = proxy.basketballs;
    vinylDiscs = proxy.vinylDiscs;
    vomitBlobs = proxy.vomitBlobs;
    projectiles = proxy.projectiles;
    foodPickups = proxy.foodPickups;
    starPickups = proxy.starPickups;
  }
});

function parseRoomCode(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const url = new URL(s);
    const q = url.searchParams.get("room");
    if (q) return q.trim().toUpperCase();
  } catch (_) {}
  return s.toUpperCase();
}

function startHostLobby() {
  const roomId = peerSync.hostRoom();
  if (!roomId) return;
  modePlayers = 2;
  const inviteUrl = `${location.origin}${location.pathname}?room=${roomId}`;
  navigator.clipboard?.writeText?.(inviteUrl).catch(() => {});
  netStatusText = `HOST ${roomId} (LINK COPIATO • ESC ANNULLA)`;
  updateMarqueeText();
}

function openJoinLobby() {
  const raw = window.prompt("Incolla il codice stanza (es. MB-7K3P) o il link d'invito:");
  const roomId = parseRoomCode(raw);
  if (!roomId) return;
  modePlayers = 2;
  peerSync.joinRoom(roomId);
  updateMarqueeText();
}

function cancelNetLobby() {
  if (peerSync.role === "local") return false;
  peerSync.disconnect();
  netStatusText = "";
  state = "title";
  selectTurn = 1;
  updateMarqueeText();
  return true;
}

const urlRoom = new URLSearchParams(location.search).get("room");
if (urlRoom) {
  peerSync.joinRoom(urlRoom);
}

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    if (cancelNetLobby()) return;
    if (state === "confirmWakeUp") {
      state = "playing";
      return;
    }
    if (state === "select") {
      state = "title";
      selectTurn = 1;
      updateMarqueeText();
    }
    return;
  }

  if (state === "title" && e.key.toLowerCase() === "h" && peerSync.role === "local") {
    startHostLobby();
  }
});

const wakeUpBtnRect = { x: W / 2 - 34, y: 8, w: 68, h: 16 };
const hostBtnRect = { x: W / 2 - 118, y: 174, w: 108, h: 22 };
const joinBtnRect = { x: W / 2 + 10,  y: 174, w: 108, h: 22 };
const confirmYesRect = { x: W / 2 - 54, y: 146, w: 46, h: 20 };
const confirmNoRect = { x: W / 2 + 8, y: 146, w: 46, h: 20 };

const previewDummies = new Map();

function resolveAbilityForPreview(ch) {
  const regEntry = bootCtx.registries?.characters?.get?.(ch?.id);
  if (regEntry?.ability) return regEntry.ability;
  return getAbilityForChar(ch);
}

function getPreviewDummy(ch, phase) {
  const key = ch.id || ch.name;
  let entry = previewDummies.get(key);
  if (!entry) {
    const ability = resolveAbilityForPreview(ch);
    const dummy = {
      char: ch,
      slot: 1,
      ability,
      w: ability?.dimensions?.w ?? 14,
      h: ability?.dimensions?.h ?? 18,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      facing: 1,
      grounded: true,
      alive: true,
      invuln: 0,
      starTimer: 0,
      bonusTimer: 0,
      chargingAtk2: false,
      atk2ChargeTime: 0,
      colors: {
        primary: ch.colorPrimary || "#6ed6e0",
        accent: ch.colorAccent || "#f4c24e"
      },
      custom: {}
    };
    ability?.init?.(dummy);
    entry = { dummy, ability };
    previewDummies.set(key, entry);
  }

  entry.dummy.starTimer = phase === 1 ? 5 : 0;
  entry.dummy.bonusTimer = phase === 2 ? 5 : 0;
  return entry;
}

function getActiveWaveConfig() {
  return WAVE_CONFIGS[Math.min(currentWaveIndex, WAVE_CONFIGS.length - 1)];
}

function getActiveDifficulty() {
  if (modePlayers === 1) {
    const wc = getActiveWaveConfig();
    return {
      speedMult: wc.speedMult,
      aggroMult: wc.aggroMult,
      maxActive: wc.maxActive,
      spawnDelay: wc.spawnDelay
    };
  }
  const timeCap = Math.min(MAX_ZOMBIES_HARD, 4 + Math.floor(worldTime / 20) + (survivorTriggered ? 2 : 0));
  const baseDelay = Math.max(1.4, (4.4 - worldTime * 0.02) / enrageAggroMult);
  return {
    speedMult: enrageSpeedMult,
    aggroMult: enrageAggroMult,
    maxActive: timeCap,
    spawnDelay: baseDelay
  };
}

function getCurrentZombieCap() {
  return getActiveDifficulty().maxActive;
}

function countActiveAliveZombies() {
  let count = 0;
  for (const z of zombies) {
    if (!z.isCarcass && !z.hyperspaceLaunch) count += 1;
  }
  for (const te of thrownEntities) {
    if (te.isZombie && !te.isCarcass) count += 1;
  }
  for (const p of players) {
    if (p.grabbedEntity?.isZombie && !p.grabbedEntity.isCarcass) count += 1;
  }
  return count;
}

function getWaveRemainingToSpawn() {
  if (modePlayers !== 1 || stageCleared || waveClearPauseTimer > 0) return 0;
  const wc = getActiveWaveConfig();
  const committed = waveKills + countActiveAliveZombies();
  return Math.max(0, wc.targetKills - committed);
}

function setBanner(title, subtitle = "", duration = 3.0, accent = "#f4c24e") {
  bannerTitle = title;
  bannerSubtitle = subtitle;
  bannerTimer = duration;
  bannerAccent = accent;
}

function updateMarqueeText() {
  if (!marqueeTextEl) return;
  if (state !== "playing") {
    marqueeTextEl.textContent = netStatusText
      ? netStatusText.toUpperCase()
      : "STAGE 1 — X-MAS ZOMBIE NIGHTMARE 2026";
    return;
  }
  if (modePlayers === 1) {
    const wc = getActiveWaveConfig();
    const left = Math.max(0, wc.targetKills - waveKills);
    marqueeTextEl.textContent = waveClearPauseTimer > 0
      ? `WAVE ${wc.wave} CLEARED!`
      : `1P WAVE ${wc.wave}/${WAVE_CONFIGS.length} — RESTANO ${left} SLUG`;
  } else {
    marqueeTextEl.textContent = survivorTriggered
      ? "2P INFINITE — SUDDEN DEATH! SLUG IN FURIA"
      : "2P INFINITE — X-MAS ZOMBIE NIGHTMARE 2026";
  }
}

function applyDifficultyToZombie(z) {
  if (!z) return z;
  const { speedMult, aggroMult } = getActiveDifficulty();
  if (Number.isFinite(z.baseSpeed)) z.baseSpeed *= speedMult;
  if (Number.isFinite(z.vx)) z.vx *= speedMult;
  if (Number.isFinite(z.spitCooldown)) {
    z.spitCooldown = Math.max(2.0, z.spitCooldown / aggroMult);
  }
  return z;
}

function registerWaveKill() {
  if (modePlayers !== 1 || stageCleared || waveClearPauseTimer > 0) return;
  const wc = getActiveWaveConfig();
  waveKills = Math.min(wc.targetKills, waveKills + 1);
  updateMarqueeText();

  if (waveKills >= wc.targetKills) {
    if (currentWaveIndex < WAVE_CONFIGS.length - 1) {
      waveClearPauseTimer = 1.65;
      sfx.waveClear();
      setBanner(
        `WAVE ${wc.wave} CLEARED!`,
        "PREPARATI ALLA PROSSIMA ONDATA...",
        1.65,
        "#74c256"
      );
      updateMarqueeText();
    } else {
      stageCleared = true;
      sfx.waveClear();
      state = "gameover";
      updateMarqueeText();
    }
  }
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
      weather.update(dt, {
        state,
        worldTime,
        scrollSpeed,
        groundY: GROUND_Y,
        platforms,
        walls: arena?.walls || [],
        players
      });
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

  const wasAlive = !z.isCarcass;

  if (killerPlayer) {
    killerPlayer.score += points;
    if (wasAlive) recordCreatureKill(killerPlayer, z);
  }
  detachZombieParts(z, gameCtx, partsCount);
  sfx.hit();
  gameCtx.spawnBurst(z.x + z.w / 2, z.y + z.h / 2, z.coreColor || "#74c256", 8);

  if (wasAlive) {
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
  sfx,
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

  spawnVomitBarrage(sourceZombie, count = 7, zombieEggCount = 1) {
    const cap = getCurrentZombieCap();
    if (zombies.length >= cap) return;
    if (modePlayers === 1 && getWaveRemainingToSpawn() <= 0) return;

    const baseDir = (sourceZombie.vx ?? -1) >= 0 ? 1 : -1;
    const originX = sourceZombie.x + sourceZombie.coreW / 2 + baseDir * 5;
    const originY = sourceZombie.y + sourceZombie.coreH / 2 + 2;

    sourceZombie.vomitJetTimer = Math.max(sourceZombie.vomitJetTimer || 0, 0.65);
    sourceZombie.vomitHeadLift = Math.max(sourceZombie.vomitHeadLift || 0, 0.65);
    sourceZombie.vomitJetDir = baseDir;
    sourceZombie.vomitJetSeed = worldTime + Math.random() * 10;

    const remainingSlots = modePlayers === 1 ? getWaveRemainingToSpawn() : (cap - zombies.length);
    const availableSlots = Math.max(0, Math.min(cap - zombies.length, remainingSlots));
    const eggsToSpawn = Math.min(zombieEggCount, availableSlots, 2);

    for (let i = 0; i < count; i++) {
      if (vomitBlobs.length >= MAX_VOMIT_BLOBS) vomitBlobs.shift();
      const t = count === 1 ? 0.5 : i / (count - 1);
      const fanAngle = -0.95 + t * 0.72 + (Math.random() - 0.5) * 0.18;
      const speed = 78 + Math.random() * 68;
      const isEgg = i < eggsToSpawn;
      vomitBlobs.push({
        x: originX,
        y: originY,
        vx: Math.cos(fanAngle) * speed * baseDir,
        vy: Math.sin(fanAngle) * speed - 25,
        r: isEgg ? 5.2 : 4.6 + Math.random() * 2.2,
        w: isEgg ? 9 : 10,
        h: isEgg ? 8 : 7,
        color: isEgg ? "#6ed6e0" : "#74ff42",
        life: 4.6,
        hatchesIntoZombie: isEgg,
        grounded: false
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
        sfx.shove();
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
  sfx.unlock();
  const pt = getCanvasCoords(e.clientX, e.clientY);

  if (state === "title") {
    if (insideRect(pt, hostBtnRect)) {
      if (peerSync.role === "host") {
        cancelNetLobby();
      } else {
        startHostLobby();
      }
      return;
    }
    if (insideRect(pt, joinBtnRect)) {
      if (peerSync.role === "guest") {
        cancelNetLobby();
      } else {
        openJoinLobby();
      }
      return;
    }
  }

  if (peerSync.role === "guest") return;

  if (state === "playing" && insideRect(pt, wakeUpBtnRect)) {
    state = "confirmWakeUp";
    return;
  }

  if (state === "confirmWakeUp") {
    if (insideRect(pt, confirmYesRect)) {
      state = "gameover";
      updateMarqueeText();
    } else if (insideRect(pt, confirmNoRect)) {
      state = "playing";
    }
    return;
  }

  if (state === "gameover") {
    state = "title";
    updateMarqueeText();
  }
});

function handleActions() {
  if (state === "title") {
    if (input.justPressed("P1_LEFT") || input.justPressed("P1_RIGHT") || input.justPressed("P2_LEFT") || input.justPressed("P2_RIGHT")) {
      sfx.unlock();
      modePlayers = modePlayers === 1 ? 2 : 1;
    }
    if (input.justPressed("MODE_1P")) {
      sfx.unlock();
      modePlayers = 1;
      selectTurn = 1;
      state = "select";
      return;
    }
    if (input.justPressed("MODE_2P") || input.justPressed("P2_ATK1")) {
      sfx.unlock();
      modePlayers = 2;
      selectTurn = 1;
      state = "select";
      return;
    }
    if (input.justPressed("UI_CONFIRM") || input.justPressed("P1_ATK1")) {
      sfx.unlock();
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
      if (confirm && isPlayableCharacter(CHARACTERS[p1Index])) {
        if (modePlayers === 2) selectTurn = 2;
        else startGame();
      }
    } else {
      if (right) p2Index = move(p2Index, 1);
      if (left)  p2Index = move(p2Index, -1);
      if (down)  p2Index = move(p2Index, 4);
      if (up)    p2Index = move(p2Index, -4);
      if (confirm && isPlayableCharacter(CHARACTERS[p2Index])) startGame();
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
          p1.bonusTimer = 11.5;
          p1.invuln = 11.5;
        }
      }
      return;
    }

    const p1 = players[0];
    const p2 = players[1];

    if (p1?.alive) {
      if (input.justPressed("P1_UP") || (modePlayers === 1 && input.justPressed("P2_UP"))) {
        sfx.unlock();
        p1.triggerJump(gameCtx);
      }
      if (input.justPressed("P1_ATK1")) {
        sfx.unlock();
        p1.triggerAttack1(gameCtx);
      }
      if (input.justPressed("P1_ATK2")) {
        sfx.unlock();
        p1.startAttack2();
      }
      if (input.justReleased("P1_ATK2")) p1.releaseAttack2(gameCtx);
    }

    if (modePlayers === 2 && p2?.alive) {
      if (peerSync.role === "host" && peerSync.connected) {
        const r = peerSync.consumeRemoteTriggers();
        if (r.up && p2.grounded) p2.triggerJump(gameCtx);
        if (r.atk1JustPressed) p2.triggerAttack1(gameCtx);
        if (r.atk2Down && !p2.chargingAtk2) p2.startAttack2();
        if (r.atk2JustReleased) p2.releaseAttack2(gameCtx);
      } else {
        if (input.justPressed("P2_UP")) {
          sfx.unlock();
          p2.triggerJump(gameCtx);
        }
        if (input.justPressed("P2_ATK1")) {
          sfx.unlock();
          p2.triggerAttack1(gameCtx);
        }
        if (input.justPressed("P2_ATK2")) {
          sfx.unlock();
          p2.startAttack2();
        }
        if (input.justReleased("P2_ATK2")) p2.releaseAttack2(gameCtx);
      }
    }
    return;
  }

  if (state === "confirmWakeUp") {
    if (input.justPressed("UI_YES") || input.justPressed("UI_CONFIRM") || input.justPressed("P1_ATK1")) {
      state = "gameover";
      updateMarqueeText();
    } else if (input.justPressed("UI_NO") || input.justPressed("UI_BACK") || input.justPressed("P1_ATK2")) {
      state = "playing";
    }
    return;
  }

  if (state === "gameover") {
    if (input.justPressed("UI_CONFIRM") || input.justPressed("UI_RESTART") || input.justPressed("P1_ATK1") || input.justPressed("P2_ATK1")) {
      state = "title";
      updateMarqueeText();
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
  sfx.unlock();
  state = "playing";
  worldTime = 0;
  scrollSpeed = 0;
  zombieSpawnTimer = 1.6;
  foodSpawnTimer = 8.5;
  starSpawnTimer = 9.0;

  currentWaveIndex = 0;
  waveKills = 0;
  waveClearPauseTimer = 0;
  stageCleared = false;
  survivorTriggered = false;
  enrageSpeedMult = 1.0;
  enrageAggroMult = 1.0;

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
  starPickups = [];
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

  if (modePlayers === 1) {
    const wc = getActiveWaveConfig();
    setBanner(`WAVE 1 / ${WAVE_CONFIGS.length}`, `ELIMINA ${wc.targetKills} SLUG!`, 2.6, "#f4c24e");
  } else {
    setBanner("2P INFINITE MODE", "SOPRAVVIVI PIÙ A LUNGO DEL TUO BRO!", 2.6, "#6ed6e0");
  }
  updateMarqueeText();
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
  if (peerSync.role === "host" && peerSync.connected) {
    return {
      left: !!peerSync.remoteInput.left,
      right: !!peerSync.remoteInput.right,
      up: !!peerSync.remoteInput.up,
      down: !!peerSync.remoteInput.down
    };
  }
  return {
    left: input.isDown("P2_LEFT"),
    right: input.isDown("P2_RIGHT"),
    up: input.isDown("P2_UP"),
    down: input.isDown("P2_DOWN")
  };
}

function applyPlayerScreenWarp(p) {
  if (!p) return;
  const centerY = p.y + p.h / 2;

  if (p.x + p.w < 0) {
    p.x = W - 1;
    sfx.warp();
    gameCtx.spawnBurst(W - 4, centerY, "#6ed6e0", 5);
  } else if (p.x > W) {
    p.x = -p.w + 1;
    sfx.warp();
    gameCtx.spawnBurst(4, centerY, "#6ed6e0", 5);
  }
}

function resolveEntityMazeCollisions(ent, isPlayer = false) {
  if (!isPlayer) {
    ent.x = Math.max(arena.wallLeft, Math.min(arena.wallRight - ent.w, ent.x));
  }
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
  if (starPickups.length >= 2) return;
  const hasStar = starPickups.some((s) => s.kind === "star");
  const hasBonus = starPickups.some((s) => s.kind === "bonus");
  const kind = !hasStar && !hasBonus
    ? (Math.random() < 0.55 ? "star" : "bonus")
    : !hasStar ? "star" : "bonus";

  starPickups.push({
    kind,
    x: 150 + Math.random() * (W - 220),
    y: GROUND_Y - 70 - Math.random() * 55,
    vx: (Math.random() > 0.5 ? 1 : -1) * 32,
    vy: -20,
    life: 14.0
  });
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
      resolveEntityMazeCollisions(te, false);

      for (let j = zombies.length - 1; j >= 0; j--) {
        const z = zombies[j];
        if (z.hyperspaceLaunch) continue;
        if (te.x < z.x + z.w && te.x + te.w > z.x && te.y < z.y + z.h && te.y + te.h > z.y) {
          const wasAlive = !z.isCarcass;
          if (te.thrownByPlayer) {
            te.thrownByPlayer.score += 75;
            if (wasAlive) recordCreatureKill(te.thrownByPlayer, z);
          }
          detachZombieParts(z, gameCtx, 2);
          sfx.hit();
          gameCtx.spawnBurst(z.x + z.w / 2, z.y + z.h / 2, z.coreColor, 8);
          zombies.splice(j, 1);
        }
      }

      for (const p of players) {
        if (!p.alive || p === te.thrownByPlayer) continue;
        if (te.x < p.x + p.w && te.x + te.w > p.x && te.y < p.y + p.h && te.y + te.h > p.y) {
          p.vx += Math.sign(te.vx || 1) * 90;
          sfx.shove();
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
  const canHatch = modePlayers !== 1 || getWaveRemainingToSpawn() > 0;

  for (let i = vomitBlobs.length - 1; i >= 0; i--) {
    const vb = vomitBlobs[i];
    vb.life -= dt;

    if (!vb.grounded) {
      vb.x += vb.vx * dt;
      vb.y += vb.vy * dt;
      vb.vy += GRAVITY * 0.38 * dt;

      if (vb.x < arena.wallLeft) {
        vb.vx = Math.abs(vb.vx) * 0.7;
        vb.x = arena.wallLeft + 2;
      } else if (vb.x > arena.wallRight - (vb.w || 10)) {
        vb.vx = -Math.abs(vb.vx) * 0.7;
        vb.x = arena.wallRight - (vb.w || 10) - 2;
      }
    } else {
      vb.vx *= Math.pow(0.05, dt);
    }

    let hitPlayer = false;
    const hitW = vb.w || 10;
    const hitH = vb.h || 7;
    for (const p of players) {
      if (!p.alive || p.invuln > 0) continue;
      if (vb.x < p.x + p.w + 2 && vb.x + hitW > p.x - 2 && vb.y < p.y + p.h + 2 && vb.y + hitH > p.y - 2) {
        p.hp = Math.max(0, p.hp - (vb.grounded ? 6 : 10));
        p.invuln = 0.65;
        sfx.hit();
        gameCtx.spawnBurst(vb.x + hitW / 2, vb.y + hitH / 2, "#74ff42", 6);
        if (p.hp <= 0) p.alive = false;
        hitPlayer = true;
        break;
      }
    }
    if (hitPlayer) {
      vomitBlobs.splice(i, 1);
      continue;
    }

    if (!vb.grounded && vb.y + hitH >= GROUND_Y) {
      vb.y = GROUND_Y - hitH;
      vb.vy = 0;
      if (vb.hatchesIntoZombie && canHatch && zombies.length < cap) {
        const hatched = applyDifficultyToZombie(spawnZombie(W, GROUND_Y, platforms, arena, worldTime, zombies));
        hatched.x = Math.max(arena.wallLeft + 10, Math.min(arena.wallRight - 24, vb.x));
        hatched.y = GROUND_Y - hatched.h;
        hatched.spawnMode = "floorHand";
        hatched.emergingTimer = 0.9;
        hatched.emergingMaxTimer = 0.9;
        zombies.push(hatched);
        gameCtx.spawnBurst(vb.x, GROUND_Y - 2, "#6ed6e0", 7);
        vomitBlobs.splice(i, 1);
        continue;
      }
      vb.grounded = true;
      vb.life = Math.min(vb.life, 2.6);
      gameCtx.spawnBurst(vb.x + hitW / 2, GROUND_Y - 1, "#74ff42", 4);
    }

    if (vb.life <= 0) {
      vomitBlobs.splice(i, 1);
    }
  }
}

function checkTwoPlayerSurvivorEnrage() {
  if (modePlayers !== 2 || survivorTriggered || players.length < 2) return;
  const alivePlayers = players.filter((p) => p.alive);
  const deadPlayers = players.filter((p) => !p.alive);
  if (alivePlayers.length === 1 && deadPlayers.length === 1) {
    survivorTriggered = true;
    enrageSpeedMult = 1.45;
    enrageAggroMult = 1.65;

    for (const z of zombies) {
      if (z.isCarcass) continue;
      if (Number.isFinite(z.baseSpeed)) z.baseSpeed *= enrageSpeedMult;
      if (Number.isFinite(z.vx)) z.vx *= enrageSpeedMult;
      if (Number.isFinite(z.spitCooldown)) z.spitCooldown = Math.max(1.8, z.spitCooldown / enrageAggroMult);
    }

    const deadName = deadPlayers[0].char.name.toUpperCase();
    sfx.enrage();
    setBanner(
      `SEI SOPRAVVISSUTO A ${deadName}...`,
      "PER QUANTO ANCORA TE LA CAVERAI?",
      4.5,
      "#e83a48"
    );
    updateMarqueeText();
  }
}

function updatePlaying(dt) {
  worldTime += dt;
  if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - dt);
  updateWeather(dt);

  if (modePlayers === 1 && waveClearPauseTimer > 0) {
    waveClearPauseTimer = Math.max(0, waveClearPauseTimer - dt);
    if (waveClearPauseTimer === 0) {
      currentWaveIndex += 1;
      waveKills = 0;
      zombieSpawnTimer = 0.8;
      const nextWc = getActiveWaveConfig();

      const p1 = players[0];
      if (p1?.alive) {
        p1.hp = Math.min(p1.maxHp, p1.hp + 15);
        p1.score += 150;
      }

      setBanner(
        `WAVE ${nextWc.wave} / ${WAVE_CONFIGS.length}`,
        nextWc.wave === WAVE_CONFIGS.length ? "ULTIMA ONDATA! SLUG AL MASSIMO!" : "PIÙ VELOCI E PIÙ CATTIVI!",
        2.8,
        nextWc.wave === WAVE_CONFIGS.length ? "#e83a48" : "#6ed6e0"
      );
      updateMarqueeText();
    }
  }

  const diff = getActiveDifficulty();
  const remainingToSpawn = modePlayers === 1 ? getWaveRemainingToSpawn() : 999;

  zombieSpawnTimer -= dt;
  if (zombieSpawnTimer <= 0) {
    zombieSpawnTimer = diff.spawnDelay + Math.random() * 0.8;
    if (remainingToSpawn > 0 && zombies.length < diff.maxActive) {
      const z = applyDifficultyToZombie(spawnZombie(W, GROUND_Y, platforms, arena, worldTime, zombies));
      zombies.push(z);
    }
  }

  foodSpawnTimer -= dt;
  if (foodSpawnTimer <= 0) {
    foodSpawnTimer = 8.0 + Math.random() * 5.0;
    spawnFoodPickup();
  }

  if (starPickups.length < 2) {
    starSpawnTimer -= dt;
    if (starSpawnTimer <= 0) {
      starSpawnTimer = 11.0 + Math.random() * 6.0;
      spawnStarPickup();
    }
  }

  let anyLowHp = false;
  for (const p of players) {
    if (!p.alive) continue;
    p.update(dt, getPlayerInput(p.slot), gameCtx);
    const isNorppaSeal = p.char.id === "norppaKid" && (p.bonusTimer || 0) > 0;
    if (!isNorppaSeal) {
      resolveEntityMazeCollisions(p, true);
    }
    applyPlayerScreenWarp(p);
    if (p.launchTimer > 0) {
      p.launchTimer = Math.max(0, p.launchTimer - dt);
      if (p.launchTimer === 0) p.launchedBySlot = null;
    }
    if (p.hp > 0 && p.hp / p.maxHp <= 0.25) {
      anyLowHp = true;
    }
  }

  if (anyLowHp) {
    sfx.lowHp();
  }

  updateGygucyferProjectiles(dt, gameCtx);
  updateThrownEntities(dt);
  updateVomitBlobs(dt);

  for (let i = starPickups.length - 1; i >= 0; i--) {
    const s = starPickups[i];
    s.life -= dt;
    let fleeX = 0;
    let fleeY = 0;
    for (const p of players) {
      if (!p.alive) continue;
      const dx = s.x - (p.x + p.w / 2);
      const dy = s.y - (p.y + p.h / 2);
      const dist = Math.hypot(dx, dy);
      if (dist < 62 && dist > 1) {
        fleeX += (dx / dist) * 70;
        fleeY += (dy / dist) * 58;
      }
    }
    s.vx += (fleeX - s.vx) * Math.min(1, dt * 4);
    s.vy += (fleeY + Math.sin(worldTime * 5) * 20 - s.vy) * Math.min(1, dt * 4);
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.x = Math.max(arena.wallLeft + 8, Math.min(arena.wallRight - 14, s.x));
    s.y = Math.max(30, Math.min(GROUND_Y - 18, s.y));

    let collected = false;
    for (const p of players) {
      if (!p.alive) continue;
      if (p.x < s.x + 8 && p.x + p.w > s.x && p.y < s.y + 8 && p.y + p.h > s.y) {
        if (s.kind === "bonus") {
          if (p.ability?.onBonusActivate) p.ability.onBonusActivate(p, gameCtx);
          else {
            p.bonusTimer = 11.5;
            p.invuln = Math.max(p.invuln, 11.5);
            sfx.bonusStart();
          }
          p.score += 100;
        } else {
          if (p.ability?.onStarActivate) p.ability.onStarActivate(p, gameCtx);
          else {
            p.starTimer = 9.5;
            p.invuln = 9.5;
            sfx.starStart();
          }
        }
        collected = true;
        break;
      }
    }
    if (collected || s.life <= 0) {
      starPickups.splice(i, 1);
    }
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

  const prevZombieCount = zombies.length;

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
      resolveEntityMazeCollisions(z, false);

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
            sfx.shove();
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

      if (z.splatOnWall) {
        const hitArenaWall = z.x <= arena.wallLeft + 1 || z.x + z.w >= arena.wallRight - 1;
        const hitInnerWall = (arena.walls || []).some(
          (w) => z.x + z.w > w.x && z.x < w.x + w.w && z.y + z.h > w.y && z.y < w.y + w.h
        );
        if (hitArenaWall || hitInnerWall) {
          const killer = z.kickedByPlayer || null;
          if (killer) {
            killer.score += 85;
            recordCreatureKill(killer, z);
          }
          detachZombieParts(z, gameCtx, 3);
          sfx.hit();
          gameCtx.spawnBurst(z.x + z.w / 2, z.y + z.h / 2, "#e83a48", 12);
          zombies.splice(i, 1);
          continue;
        }
      }

      resolveEntityMazeCollisions(z, false);

      for (const p of players) {
        if (!p.alive || p === z.kickedByPlayer) continue;
        if (z.x < p.x + p.w && z.x + z.w > p.x && z.y < p.y + p.h && z.y + z.h > p.y) {
          p.vx += Math.sign(z.vx || 1) * 95;
          sfx.shove();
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
          z.splatOnWall = false;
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
          z.spitCooldown = Math.max(2.2, (7.5 + Math.random() * 4.5) / diff.aggroMult);
          spawnEpicVomitStream(z, gameCtx, worldTime);
          const dir = z.vx >= 0 ? 1 : -1;
          projectiles.push({
            x: z.x + z.w / 2,
            y: z.y + 4,
            vx: dir * (75 * diff.speedMult),
            vy: -14,
            color: "#74ff42"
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
            sfx.hit();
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
            sfx.hit();
            gameCtx.spawnBurst(p.x + p.w / 2, p.y + p.h / 2, "#e83a48", 6);
            if (p.hp <= 0) p.alive = false;
          }
        }
      }
    }
  }

  if (zombies.length < prevZombieCount) {
    const vanished = prevZombieCount - zombies.length;
    for (let k = 0; k < vanished; k++) {
      registerWaveKill();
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
        sfx.hit();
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

  checkTwoPlayerSurvivorEnrage();
  camera.update(players);

  if (players.length > 0 && players.every((p) => !p.alive)) {
    state = "gameover";
    updateMarqueeText();
  }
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

function drawMiniStarBadge(ctx, x, y, color) {
  drawStarShape(ctx, x, y, 5, 4.5, 2.0, color);
}

function drawSelectPreviewSprite(ctx, ch, cx, cy, phase, time) {
  const { dummy, ability } = getPreviewDummy(ch, phase);

  if (typeof ability?.onDraw === "function") {
    ctx.save();
    const scale = phase === 1 ? 1.05 : 0.96;
    ctx.translate(cx - (dummy.w * scale) / 2, cy - (dummy.h * scale) / 2 + 4);
    ctx.scale(scale, scale);
    try {
      ability.onDraw(dummy, ctx, time);
      ctx.restore();
      if (phase === 1) drawMiniStarBadge(ctx, cx + 34, cy - 14, "#f4c24e");
      if (phase === 2) drawMiniStarBadge(ctx, cx + 34, cy - 14, "#38bdf8");
      return;
    } catch (_) {
      ctx.restore();
    }
  }

  const isZioCocker =
    String(ch.id || "").toLowerCase().includes("cocker") ||
    String(ch.name || "").toLowerCase().includes("cocker");

  ctx.save();
  ctx.translate(cx, cy);

  if (phase === 1) {
    ctx.scale(1.18, 1.24);
  } else if (phase === 2) {
    ctx.fillStyle = "rgba(56, 189, 248, 0.28)";
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
  }

  const bob = Math.sin(time * 8) * 1.4;
  ctx.translate(0, bob);

  if (isZioCocker) {
    const primary = phase === 1 ? "#f4c24e" : phase === 2 ? "#38bdf8" : (ch.colorPrimary || "#e83a48");
    const accent = phase === 2 ? "#ffe66d" : (ch.colorAccent || "#f4c24e");

    ctx.fillStyle = primary;
    ctx.fillRect(-7, -8, 14, 18);
    ctx.fillStyle = accent;
    ctx.fillRect(-4, -13, 3, 5);
    ctx.fillRect(-1, -15, 3, 7);
    ctx.fillRect(2, -12, 3, 4);
    ctx.fillStyle = "#f4c24e";
    ctx.fillRect(7, -5, 5, 3);
    ctx.fillStyle = "#0c0e16";
    ctx.fillRect(3, -5, 2, 2);
  } else {
    const primary = phase === 2 ? "#2563eb" : (ch.colorPrimary || "#6ed6e0");
    const accent = phase === 1 ? "#f4c24e" : phase === 2 ? "#38bdf8" : (ch.colorAccent || "#f4c24e");

    ctx.fillStyle = primary;
    ctx.fillRect(-8, -12, 16, 26);
    ctx.fillStyle = accent;
    ctx.fillRect(-8, -12, 16, 6);
    ctx.fillStyle = "#0c0e16";
    ctx.fillRect(-4, -2, 2, 2);
    ctx.fillRect(2, -2, 2, 2);
  }

  ctx.restore();

  if (phase === 1) drawMiniStarBadge(ctx, cx + 34, cy - 14, "#f4c24e");
  if (phase === 2) drawMiniStarBadge(ctx, cx + 34, cy - 14, "#38bdf8");
}

function wrapCanvasLines(ctx, text, maxWidth) {
  const words = String(text || "").split(" ");
  const lines = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoosterHeadIcon(ctx, x, y, color = "#e83a48", scale = 4) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.fillStyle = color;
  ctx.fillRect(6, -14, 4, 4);
  ctx.fillRect(10, -16, 4, 5);
  ctx.fillRect(14, -13, 3, 4);
  ctx.fillRect(4, -10, 13, 9);
  ctx.fillRect(2, -4, 11, 7);
  ctx.fillRect(17, -8, 5, 3);
  ctx.fillRect(14, -4, 3, 5);
  ctx.fillStyle = "#0c0e16";
  ctx.fillRect(13, -8, 2, 2);
  ctx.restore();
}

function drawTitle() {
  background.draw(ctx, worldTime);
  drawWeather();

  ctx.textAlign = "center";
  ctx.fillStyle = "#e83a48";
  ctx.font = "bold 25px monospace";
  const titleText = "MARGALLO'S BROS";
  const titleX = W / 2 + 42;
  const titleY = 74;
  ctx.fillText(titleText, titleX, titleY);

  const titleW = ctx.measureText(titleText).width;
  const roosterScale = 4;
  const roosterW = 22 * roosterScale;
  const roosterX = Math.max(6, titleX - titleW / 2 - roosterW - 14);
  drawRoosterHeadIcon(ctx, roosterX, titleY + 12, "#e83a48", roosterScale);

  ctx.fillStyle = "#f4c24e";
  ctx.font = "bold 12px monospace";
  ctx.fillText("X-MAS ZOMBIE NIGHTMARE 2026", W / 2, 98);

  ctx.fillStyle = modePlayers === 1 ? "#f4c24e" : "#eef6ff";
  ctx.font = "11px monospace";
  ctx.fillText(modePlayers === 1 ? "▶ [1] 1P WAVES" : "  [1] 1P WAVES", W / 2 - 75, 146);

  ctx.fillStyle = modePlayers === 2 ? "#6ed6e0" : "#eef6ff";
  ctx.fillText(modePlayers === 2 ? "▶ [2] 2P INFINITE" : "  [2] 2P INFINITE", W / 2 + 75, 146);

  // Bottone HOST 2P
  const hostActive = peerSync.role === "host";
  ctx.fillStyle = hostActive ? "#2c764a" : "#161f30";
  ctx.fillRect(hostBtnRect.x, hostBtnRect.y, hostBtnRect.w, hostBtnRect.h);
  ctx.strokeStyle = "#f4c24e";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(hostBtnRect.x, hostBtnRect.y, hostBtnRect.w, hostBtnRect.h);
  ctx.fillStyle = "#eef6ff";
  ctx.font = "bold 9px monospace";
  ctx.fillText(hostActive ? "HOSTING (ESC)" : "HOST 2P", hostBtnRect.x + hostBtnRect.w / 2, hostBtnRect.y + 14);

  // Bottone JOIN 2P
  const joinActive = peerSync.role === "guest";
  ctx.fillStyle = joinActive ? "#1d4ed8" : "#161f30";
  ctx.fillRect(joinBtnRect.x, joinBtnRect.y, joinBtnRect.w, joinBtnRect.h);
  ctx.strokeStyle = "#6ed6e0";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(joinBtnRect.x, joinBtnRect.y, joinBtnRect.w, joinBtnRect.h);
  ctx.fillStyle = "#eef6ff";
  ctx.font = "bold 9px monospace";
  ctx.fillText(joinActive ? "GUEST (ESC)" : "JOIN 2P", joinBtnRect.x + joinBtnRect.w / 2, joinBtnRect.y + 14);

  ctx.fillStyle = "#6ed6e0";
  ctx.font = "bold 11px monospace";
  ctx.fillText("◄/► SCEGLI • OK / A / INVIO PER INIZIARE", W / 2, 214);

  if (netStatusText) {
    ctx.fillStyle = "#f4c24e";
    ctx.font = "14px monospace";
    ctx.fillText(netStatusText, W / 2, 232);
  }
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

    const playable = isPlayableCharacter(ch);
    const isP1 = idx === p1Index;
    const isP2 = modePlayers === 2 && idx === p2Index;

    ctx.fillStyle = playable ? "#161f30" : "#101520";
    ctx.fillRect(x, y, cardW, cardH);

    if (isP1 || isP2) {
      ctx.strokeStyle = isP1 && isP2 ? "#d64eb6" : isP1 ? "#f4c24e" : "#6ed6e0";
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, cardW, cardH);
    }

    const phase = Math.floor(worldTime / 1.5) % 3;
    const phaseLabel = phase === 0 ? "IDLE" : phase === 1 ? "STAR" : "BONUS";
    drawSelectPreviewSprite(ctx, ch, x + cardW / 2, y + 26, playable ? phase : 0, worldTime);

    if (playable) {
      ctx.fillStyle = phase === 1 ? "#f4c24e" : phase === 2 ? "#38bdf8" : "#a4b6ce";
      ctx.font = "bold 7px monospace";
      ctx.fillText(phaseLabel, x + cardW / 2, y + 46);
    }

    ctx.fillStyle = "#eef6ff";
    ctx.font = "bold 9px monospace";
    ctx.fillText(ch.name.toUpperCase(), x + cardW / 2, y + 57);
    ctx.fillStyle = "#a4b6ce";
    ctx.font = "8px monospace";
    ctx.fillText(ch.style, x + cardW / 2, y + 69);

    if (isP1) {
      ctx.fillStyle = "#f4c24e";
      ctx.fillText("P1", x + 12, y + 12);
    }
    if (isP2) {
      ctx.fillStyle = "#6ed6e0";
      ctx.fillText("P2", x + cardW - 12, y + 12);
    }

    if (!playable) {
      ctx.fillStyle = "rgba(12, 14, 22, 0.72)";
      ctx.fillRect(x, y, cardW, cardH);
      ctx.fillStyle = "#9e1c2a";
      ctx.fillRect(x + 6, y + cardH / 2 - 8, cardW - 12, 16);
      ctx.strokeStyle = "#e83a48";
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 6, y + cardH / 2 - 8, cardW - 12, 16);
      ctx.fillStyle = "#ff4d5a";
      ctx.font = "bold 9px monospace";
      ctx.fillText("COMING SOON", x + cardW / 2, y + cardH / 2 + 3);
    }
  });
}

function drawArenaBorders() {
  // Bordi laterali rimossi per la demo: resta il warp libero per i player.
}

function drawPlaying() {
  background.draw(ctx, worldTime);

  camera.apply(ctx);
  drawArenaBorders();

  // 1. Player dietro la neve (con lampeggio nell'ultimo quarto di vita)
  for (const p of players) {
    ctx.save();
    try {
      const isLowHp = p.alive && p.hp > 0 && p.hp / p.maxHp <= 0.25;
      if (isLowHp && Math.floor(worldTime * 12) % 2 === 0) {
        ctx.globalAlpha = 0.35;
      }
      p.draw(ctx, worldTime);
    } catch (err) {
      logThrottledError("player.draw fallback:", err);
      ctx.fillStyle = p.colors?.primary || "#f4c24e";
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.w, p.h);
    }
    ctx.restore();
  }

  camera.reset(ctx);

  // 2. Meteo sopra i player (ma sotto zombie e vomito)
  drawWeather();

  camera.apply(ctx);

  for (const f of foodPickups) {
    drawFoodItem(ctx, f.item, f.x, f.y, worldTime);
  }

  for (const s of starPickups) {
    const color = s.kind === "bonus" ? "#38bdf8" : "#f4c24e";
    drawStarShape(ctx, Math.round(s.x + 4), Math.round(s.y + 4), 5, 6, 2.6, color);
  }

  for (const vb of vomitBlobs) {
    const bw = Math.round(vb.w || 10);
    const bh = Math.round(vb.h || 7);
    const bx = Math.round(vb.x);
    const by = Math.round(vb.y);

    ctx.fillStyle = vb.hatchesIntoZombie ? "#6ed6e0" : "#74ff42";
    ctx.fillRect(bx, by, bw, bh);
  }

  // 3. Zombie e carcasse in foreground sulla neve
  for (const z of zombies) {
    safeDrawZombie(z, true);
  }

  for (const te of thrownEntities) {
    if (te.isZombie) {
      safeDrawZombie(te, true);
    }
  }

  for (const p of players) {
    if (p.grabbedEntity && p.grabbedEntity.isZombie) {
      safeDrawZombie(p.grabbedEntity, true);
    }
  }

  drawGygucyferProjectiles(ctx, gameCtx);

  for (const pr of projectiles) {
    ctx.fillStyle = pr.color;
    ctx.fillRect(Math.round(pr.x), Math.round(pr.y), 5, 5);
  }

  for (const pt of particles) {
    ctx.fillStyle = pt.color;
    ctx.fillRect(Math.round(pt.x), Math.round(pt.y), 2, 2);
  }

  camera.reset(ctx);

  // 4. HUD e WAKE UP sempre in cima
  ctx.textAlign = "left";
  players.forEach((p, idx) => {
    const x = idx === 0 ? 24 : W - 160;
    const lowHp = p.alive && p.hp > 0 && p.hp / p.maxHp <= 0.25;
    const lowHpFlash = lowHp && Math.floor(worldTime * 10) % 2 === 0;

    ctx.fillStyle = "#0c0e16";
    ctx.fillRect(x, 8, 136, 28);
    if (lowHpFlash) {
      ctx.strokeStyle = "#ff4d5a";
      ctx.lineWidth = 1;
      ctx.strokeRect(x, 8, 136, 28);
    }

    ctx.fillStyle = p.alive ? "#eef6ff" : "#7a869a";
    ctx.font = "bold 8px monospace";
    ctx.fillText(`P${p.slot} ${p.char.name.toUpperCase()} ${Math.floor(p.score)}pt`, x + 5, 19);

    ctx.fillStyle = "#242b3a";
    ctx.fillRect(x + 5, 23, 126, 6);
    ctx.fillStyle = lowHpFlash ? "#ffffff" : p.hp > 35 ? "#74c256" : "#e83a48";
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

  if (modePlayers === 1) {
    const wc = getActiveWaveConfig();
    ctx.fillStyle = "rgba(12, 14, 22, 0.8)";
    ctx.fillRect(W / 2 - 64, 27, 128, 13);
    ctx.fillStyle = waveClearPauseTimer > 0 ? "#74c256" : "#6ed6e0";
    ctx.font = "bold 8px monospace";
    ctx.fillText(
      waveClearPauseTimer > 0
        ? `WAVE ${wc.wave} CLEARED!`
        : `WAVE ${wc.wave}/${WAVE_CONFIGS.length} • ${waveKills}/${wc.targetKills}`,
      W / 2,
      36
    );
  }

  if (bannerTimer > 0 && bannerTitle) {
    const alpha = Math.min(1, bannerTimer * 2);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "rgba(10, 13, 22, 0.88)";
    ctx.fillRect(34, 52, W - 68, 42);
    ctx.strokeStyle = bannerAccent;
    ctx.lineWidth = 2;
    ctx.strokeRect(34, 52, W - 68, 42);

    ctx.textAlign = "center";
    ctx.fillStyle = bannerAccent;
    ctx.font = "bold 11px monospace";
    ctx.fillText(bannerTitle, W / 2, 70);

    if (bannerSubtitle) {
      ctx.fillStyle = "#eef6ff";
      ctx.font = "bold 8.5px monospace";
      ctx.fillText(bannerSubtitle, W / 2, 85);
    }
    ctx.restore();
  }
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
  ctx.strokeStyle = stageCleared ? "#74c256" : "#f4c24e";
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 24, W - 56, H - 48);

  ctx.textAlign = "center";
  ctx.fillStyle = stageCleared ? "#74c256" : "#e83a48";
  ctx.font = "bold 22px monospace";
  ctx.fillText(stageCleared ? "STAGE CLEAR!" : "WAKE UP!", W / 2, 54);

  ctx.fillStyle = "#a4b6ce";
  ctx.font = "8px monospace";
  ctx.fillText(
    stageCleared
      ? `TUTTE LE ${WAVE_CONFIGS.length} WAVE COMPLETATE • MARGALLO'S BROS`
      : "SCREENSHOT RESULT • MARGALLO'S BROS: X-MAS ZOMBIE NIGHTMARE 2026",
    W / 2,
    68
  );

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
    ctx.font = "7px monospace";
    const eatenText = `MANGIATO: ${formatEatenSummary(p)}`;
    const wrappedEaten = wrapCanvasLines(ctx, eatenText, W - 86);
    const maxLines = 2;
    const offset =
      wrappedEaten.length > maxLines
        ? Math.floor(worldTime * 0.8) % (wrappedEaten.length - maxLines + 1)
        : 0;
    const visibleLines = wrappedEaten.slice(offset, offset + maxLines);
    visibleLines.forEach((line, lIdx) => {
      ctx.fillText(line, W / 2, baseY + 12 + lIdx * 9);
    });

    ctx.fillStyle = "#74c256";
    ctx.font = "8px monospace";
    ctx.fillText(`KILL: ${formatKillsSummary(p)}`, W / 2, baseY + 12 + maxLines * 9 + 3);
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

    if (peerSync.role === "guest") {
      peerSync.sendInput({
        left: input.isDown("P1_LEFT") || input.isDown("P2_LEFT"),
        right: input.isDown("P1_RIGHT") || input.isDown("P2_RIGHT"),
        up: input.isDown("P1_UP") || input.isDown("P2_UP"),
        down: input.isDown("P1_DOWN") || input.isDown("P2_DOWN"),
        atk1JustPressed: input.justPressed("P1_ATK1") || input.justPressed("P2_ATK1"),
        atk2Down: input.isDown("P1_ATK2") || input.isDown("P2_ATK2"),
        atk2JustReleased: input.justReleased("P1_ATK2") || input.justReleased("P2_ATK2")
      });

      if (state === "playing") drawPlaying();
      else if (state === "gameover") drawGameOver();
      else drawTitle();

      requestAnimationFrame(loop);
      return;
    }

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

      if (peerSync.role === "host" && peerSync.connected) {
        netSendAccum += dt;
        if (netSendAccum >= 1 / 25) {
          netSendAccum = 0;
          peerSync.sendSnapshot(exportSnapshot({
            state, modePlayers, worldTime, stageCleared, survivorTriggered,
            currentWaveIndex, waveKills, bannerTimer, bannerTitle, bannerSubtitle, bannerAccent,
            players, zombies, basketballs, vinylDiscs, vomitBlobs, projectiles, foodPickups, starPickups
          }));
        }
      }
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