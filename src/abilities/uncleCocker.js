import { makeZombieCarcass } from "../graphics/ZombieGen.js";

const NORMAL_W = 8;
const NORMAL_H = 56;
const SPLIT_DROP_H = 20;   // abbassamento massimo in spaccata a 90° (56 -> 36)
const CHICKEN_W = 14;
const CHICKEN_H = 16;

const WALK_SPEED = 55;     // ~metà di Norppa/Gyg
const CHICKEN_SPEED = 205; // velocissimo in forma gallina (Stella Blu)
const LOW_JUMP_VY = -125;  // solo un saltino di pochi pixel in forma normale

const TOP_WALL_LEAN = 1.42; // ~81° (quasi 90°) quando arriva in cima al muro
const SLEEP_IDLE_SECONDS = 15.0;
const PECK_DURATION = 0.14; // beccata rapidissima con ritorno immediato

// --- MINI SYNTH AUDIO PROCEDURALE (GALLO, GALLINA, SLAP, SWISH, GRILLI) ---
let _audioCtx = null;
let _noiseBuf = null;

function getAudioCtx() {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!_audioCtx) _audioCtx = new Ctx();
  if (_audioCtx.state === "suspended") _audioCtx.resume().catch(() => {});
  return _audioCtx;
}

function getNoiseBuffer(ctx) {
  if (_noiseBuf && _noiseBuf.sampleRate === ctx.sampleRate) return _noiseBuf;
  const length = Math.floor(ctx.sampleRate * 0.35);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  _noiseBuf = buffer;
  return buffer;
}

// Beccata: "po-COCK!" in due parti
function playRoosterPeck() {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const flt1 = ctx.createBiquadFilter();
    const gain1 = ctx.createGain();
    osc1.type = "sawtooth";
    osc1.frequency.setValueAtTime(420, now);
    osc1.frequency.exponentialRampToValueAtTime(640, now + 0.055);
    flt1.type = "bandpass";
    flt1.frequency.setValueAtTime(1000, now);
    flt1.Q.setValueAtTime(3.0, now);
    gain1.gain.setValueAtTime(0.001, now);
    gain1.gain.linearRampToValueAtTime(0.14, now + 0.012);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc1.connect(flt1);
    flt1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.07);

    const t2 = now + 0.085;
    const osc2 = ctx.createOscillator();
    const flt2 = ctx.createBiquadFilter();
    const gain2 = ctx.createGain();
    osc2.type = "sawtooth";
    osc2.frequency.setValueAtTime(760, t2);
    osc2.frequency.exponentialRampToValueAtTime(1320, t2 + 0.055);
    osc2.frequency.exponentialRampToValueAtTime(580, t2 + 0.16);
    flt2.type = "bandpass";
    flt2.frequency.setValueAtTime(1650, t2);
    flt2.Q.setValueAtTime(3.5, t2);
    gain2.gain.setValueAtTime(0.001, t2);
    gain2.gain.linearRampToValueAtTime(0.18, t2 + 0.015);
    gain2.gain.exponentialRampToValueAtTime(0.001, t2 + 0.17);
    osc2.connect(flt2);
    flt2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(t2);
    osc2.stop(t2 + 0.18);
  } catch (_) {}
}

// Battito d'ala gallina: stridulo in due tempi ("coc-COC!")
function playChickenFlap() {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const notes = [
      { start: 0, f0: 1150, f1: 1850, f2: 980, dur: 0.065, vol: 0.11 },
      { start: 0.08, f0: 1350, f1: 2350, f2: 1100, dur: 0.095, vol: 0.14 }
    ];

    for (const n of notes) {
      const t = now + n.start;
      const osc = ctx.createOscillator();
      const flt = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = "square";
      osc.frequency.setValueAtTime(n.f0, t);
      osc.frequency.exponentialRampToValueAtTime(n.f1, t + n.dur * 0.45);
      osc.frequency.exponentialRampToValueAtTime(n.f2, t + n.dur);

      flt.type = "bandpass";
      flt.frequency.setValueAtTime(2200, t);
      flt.Q.setValueAtTime(4.0, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(n.vol, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + n.dur);

      osc.connect(flt);
      flt.connect(gain);
      gain.connect(ctx.destination);

      osc.start(t);
      osc.stop(t + n.dur + 0.01);
    }
  } catch (_) {}
}

// Schiaffo: noise-burst slap secco
function playSlapNoise() {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);

    const flt = ctx.createBiquadFilter();
    flt.type = "bandpass";
    flt.frequency.setValueAtTime(1900, now);
    flt.frequency.exponentialRampToValueAtTime(750, now + 0.08);
    flt.Q.setValueAtTime(1.1, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    src.connect(flt);
    flt.connect(gain);
    gain.connect(ctx.destination);

    src.start(now);
    src.stop(now + 0.09);
  } catch (_) {}
}

// Lancio pesce spada: swish d'aria
function playSwordfishSwish() {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);

    const flt = ctx.createBiquadFilter();
    flt.type = "bandpass";
    flt.frequency.setValueAtTime(550, now);
    flt.frequency.exponentialRampToValueAtTime(2400, now + 0.075);
    flt.frequency.exponentialRampToValueAtTime(420, now + 0.19);
    flt.Q.setValueAtTime(2.6, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.045);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    src.connect(flt);
    flt.connect(gain);
    gain.connect(ctx.destination);

    src.start(now);
    src.stop(now + 0.21);
  } catch (_) {}
}

// Grilli rilassanti durante il sonno ("cri-cri-cri")
function playCricketChirp() {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const baseFreq = 4250 + Math.random() * 280;

    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(baseFreq, t);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.03, t + 0.02);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.98, t + 0.042);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.035, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.044);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(t);
      osc.stop(t + 0.046);
    }
  } catch (_) {}
}

// Collisione beccata attiva per tutta la durata dell'animazione (1ª = carcassa, 2ª = kill)
function applyPeckHits(player, gameCtx) {
  const hitSet = player.custom.peckHitSet;
  if (!hitSet) return;

  const dir = player.facing || 1;
  const reach = 88;
  const backPad = 24;
  const centerX = player.x + player.w / 2;
  const hitX = dir === 1 ? centerX - backPad : centerX - reach + backPad;
  const hitY = player.y - 12;
  const hitH = player.h + 56;

  for (let i = gameCtx.zombies.length - 1; i >= 0; i--) {
    const z = gameCtx.zombies[i];
    if (z.hyperspaceLaunch || hitSet.has(z)) continue;
    const zw = z.w || 16;
    const zh = z.h || 16;

    if (hitX < z.x + zw && hitX + reach > z.x && hitY < z.y + zh && hitY + hitH > z.y) {
      hitSet.add(z);

      if (z.isCarcass) {
        // 2ª beccata (su carcassa): kill immediato
        player.score += 90;
        gameCtx.sfx?.hit?.();
        gameCtx.spawnBurst(z.x + zw / 2, z.y + zh / 2, "#f4c24e", 14);
        gameCtx.zombies.splice(i, 1);
      } else {
        // 1ª beccata: crea la carcassa reale e la aggiunge a hitSet così non viene killata al frame 2
        const carcass = makeZombieCarcass(z, 7.5);
        carcass.vx = dir * 35;
        carcass.vy = -75;
        gameCtx.zombies[i] = carcass;
        hitSet.add(carcass);

        player.score += 30;
        gameCtx.sfx?.hit?.();
        gameCtx.spawnBurst(z.x + zw / 2, z.y + zh / 2, "#ffe66d", 8);
      }
    }
  }

  for (const other of gameCtx.players) {
    if (other === player || !other.alive || hitSet.has(other)) continue;
    if (hitX < other.x + other.w && hitX + reach > other.x && hitY < other.y + other.h && hitY + hitH > other.y) {
      hitSet.add(other);
      other.vx = dir * 155;
      other.vy = -85;
      if (other.invuln <= 0) {
        other.hp = Math.max(1, other.hp - 12);
        other.invuln = 0.35;
      }
      gameCtx.sfx?.hit?.();
      gameCtx.spawnBurst(other.x + other.w / 2, other.y + other.h / 2, "#ffe66d", 8);
    }
  }
}

function updateSwordfish(player, dt, gameCtx) {
  const sf = player.custom.swordfish;
  if (!sf) return;

  sf.x += sf.vx * dt;
  sf.y += sf.vy * dt;

  if (sf.x + sf.w < -20 || sf.x > gameCtx.W + 20 || sf.y + sf.h < -24 || sf.y > gameCtx.H + 24) {
    player.custom.swordfish = null;
    return;
  }

  for (let i = gameCtx.zombies.length - 1; i >= 0; i--) {
    const z = gameCtx.zombies[i];
    if (z.emergingTimer > 0 || z.hyperspaceLaunch) continue;
    const zw = z.w || 16;
    const zh = z.h || 16;
    if (
      sf.x < z.x + zw &&
      sf.x + sf.w > z.x &&
      sf.y < z.y + zh &&
      sf.y + sf.h > z.y
    ) {
      player.score += 80;
      gameCtx.sfx?.hit?.();
      gameCtx.spawnBurst(z.x + zw / 2, z.y + zh / 2, "#6ed6e0", 10);
      gameCtx.zombies.splice(i, 1);
      player.custom.swordfish = null;
      return;
    }
  }

  if (!sf.deflected) {
    for (const other of gameCtx.players) {
      if (other === player || !other.alive) continue;
      const isKicking =
        (other.custom?.kickAnimTimer || 0) > 0 ||
        (other.custom?.karateKickTimer || 0) > 0 ||
        (other.custom?.atk1AnimTimer || 0) > 0 ||
        other.chargingAtk2;

      if (!isKicking) continue;

      const pad = 10;
      if (
        sf.x < other.x + other.w + pad &&
        sf.x + sf.w > other.x - pad &&
        sf.y < other.y + other.h + pad &&
        sf.y + sf.h > other.y - pad
      ) {
        sf.deflected = true;
        sf.dir = other.facing || -sf.dir;
        sf.vx = sf.dir * 215;
        sf.vy = -175;
        gameCtx.sfx?.kick?.();
        gameCtx.spawnBurst(sf.x + sf.w / 2, sf.y + sf.h / 2, "#ffe66d", 8);
        break;
      }
    }
  }
}

function updateFeathers(player, dt, isChicken) {
  const feathers = player.custom.feathers || [];

  if (isChicken && Math.abs(player.vx || 0) > 25) {
    player.custom.featherTimer = (player.custom.featherTimer || 0) - dt;
    if (player.custom.featherTimer <= 0) {
      player.custom.featherTimer = 0.065;
      if (feathers.length >= 24) feathers.shift();
      feathers.push({
        x: player.x + player.w / 2 - (player.facing || 1) * 4,
        y: player.y + 4 + Math.random() * 8,
        vx: -(player.facing || 1) * (18 + Math.random() * 24),
        vy: -16 - Math.random() * 18,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 8,
        life: 0.75 + Math.random() * 0.45,
        color: Math.random() < 0.2 ? "#e83a48" : "#f8fafc"
      });
    }
  }

  for (let i = feathers.length - 1; i >= 0; i--) {
    const f = feathers[i];
    f.life -= dt;
    if (f.life <= 0) {
      feathers.splice(i, 1);
      continue;
    }
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.vy += 32 * dt;
    f.vx *= Math.pow(0.25, dt);
    f.rot += f.vrot * dt;
  }

  player.custom.feathers = feathers;
}

function handleWallClimbing(player, input, dt, gameCtx) {
  const walls = gameCtx.arena?.walls || [];
  let activeWall = null;

  for (const w of walls) {
    const overlapY = player.y + player.h > w.y + 2 && player.y < w.y + w.h - 2;
    const nearLeft = Math.abs((player.x + player.w) - w.x) <= 2.5;
    const nearRight = Math.abs(player.x - (w.x + w.w)) <= 2.5;
    if (overlapY && (nearLeft || nearRight)) {
      activeWall = w;
      break;
    }
  }

  player.custom.onWall = !!activeWall;

  let targetLean = 0;
  if (activeWall) {
    if (input.up || input.left || input.right) {
      player.vy = -WALK_SPEED;
      player.grounded = false;
      player.custom.climbPhase = (player.custom.climbPhase || 0) + dt * 11;
    } else if (input.down) {
      player.vy = WALK_SPEED;
      player.grounded = false;
      player.custom.climbPhase = (player.custom.climbPhase || 0) - dt * 11;
    } else {
      player.vy = 0;
    }

    const nearWallTop = player.y + player.h * 0.45 <= activeWall.y + 6;
    const climbingDown = player.vy > 5;
    if (nearWallTop && !climbingDown) {
      targetLean = TOP_WALL_LEAN;
    }
  }

  const curLean = player.custom.climbLean || 0;
  const blendSpeed = targetLean < curLean ? 24 : 14;
  player.custom.climbLean = curLean + (targetLean - curLean) * Math.min(1, dt * blendSpeed);
}

function handleSleepState(player, dt, input, gameCtx) {
  const c = player.custom;
  const isChicken = (player.bonusTimer || 0) > 0;
  const isStar = (player.starTimer || 0) > 0;
  const isActing =
    c.slapTimer > 0 ||
    c.peckTimer > 0 ||
    input.up ||
    input.down ||
    input.left ||
    input.right ||
    input.attack1 ||
    input.attack2;

  if (isChicken || isStar || c.onWall || !player.grounded || isActing) {
    c.idleTimer = 0;
    c.sleeping = false;
    c.sleepSavedHp = null;
  } else {
    c.idleTimer = (c.idleTimer || 0) + dt;
    if (c.idleTimer >= SLEEP_IDLE_SECONDS) {
      if (!c.sleeping) {
        c.sleeping = true;
        c.sleepSavedHp = player.hp;
        c.cricketTimer = 0.25;
      }
    }
  }

  if (!c.sleeping) {
    c.sleepPushVx = (c.sleepPushVx || 0) * 0.5;
    if (Math.abs(c.sleepPushVx) < 1) c.sleepPushVx = 0;
    return;
  }

  // Suono rilassante di grilli mentre dorme
  c.cricketTimer = (c.cricketTimer || 0) - dt;
  if (c.cricketTimer <= 0) {
    playCricketChirp();
    c.cricketTimer = 1.15 + Math.random() * 0.85;
  }

  // Protezione senza invuln (così non lampeggia mai): preserva HP e devia dolcemente gli slug
  if (typeof c.sleepSavedHp === "number" && player.hp < c.sleepSavedHp) {
    player.hp = c.sleepSavedHp;
  }
  for (const z of gameCtx.zombies) {
    if (z.isCarcass || z.hyperspaceLaunch) continue;
    const zw = z.w || 16;
    const zh = z.h || 16;
    const pad = 6;
    if (
      z.x < player.x + player.w + pad &&
      z.x + zw > player.x - pad &&
      z.y < player.y + player.h &&
      z.y + zh > player.y + player.h - 14
    ) {
      const away = z.x + zw / 2 >= player.x + player.w / 2 ? 1 : -1;
      z.vx = away * Math.max(40, Math.abs(z.vx || 40));
    }
  }

  for (const other of gameCtx.players) {
    if (other === player || !other.alive) continue;
    const isKickingOrHeadbutting =
      (other.custom?.kickAnimTimer || 0) > 0 ||
      (other.custom?.karateKickTimer || 0) > 0 ||
      (other.custom?.headbuttTimer || 0) > 0 ||
      (other.custom?.atk1AnimTimer || 0) > 0 ||
      other.chargingAtk2 ||
      Math.abs(other.vx || 0) > 130;

    if (!isKickingOrHeadbutting) continue;

    const padX = 18;
    const padY = 14;
    const overlap =
      other.x + other.w + padX > player.x &&
      other.x - padX < player.x + player.w &&
      other.y + other.h + padY > player.y + player.h - 20 &&
      other.y - padY < player.y + player.h + 4;

    if (overlap) {
      const dir = other.facing || (player.x >= other.x ? 1 : -1);
      const push = (other.custom?.headbuttTimer || 0) > 0 ? 190 : 230;
      c.sleepPushVx = dir * push;
      player.vx = dir * push;
      gameCtx.sfx?.shove?.();
      gameCtx.spawnBurst(player.x + player.w / 2, player.y + player.h - 6, "#cbd5e1", 5);
    }
  }

  c.sleepPushVx = (c.sleepPushVx || 0) * Math.pow(0.08, dt);
  if (Math.abs(c.sleepPushVx) > 2) {
    player.vx = c.sleepPushVx;
    player.x = Math.max(12, Math.min(gameCtx.W - player.w - 12, player.x + c.sleepPushVx * dt));
  } else {
    c.sleepPushVx = 0;
    player.vx = 0;
  }
}

function drawProfileClimbLeg(ctx, hipX, hipY, lift, color) {
  const kneeX = Math.round(hipX + 1 + lift * 5);
  const kneeY = Math.round(hipY + 11 - lift * 6);
  const footX = Math.round(hipX + 1 + lift * 2);
  const footY = Math.round(kneeY + 11 - lift * 2);

  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = "square";
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(kneeX, kneeY);
  ctx.lineTo(footX, footY);
  ctx.stroke();
}

function drawProfileClimbArm(ctx, shoulderX, shoulderY, reach, color) {
  const elbowX = Math.round(shoulderX + 3 + reach * 2);
  const elbowY = Math.round(shoulderY + 5 - reach * 6);
  const handX = Math.round(shoulderX + 6 + reach * 2);
  const handY = Math.round(shoulderY + 1 - reach * 11);

  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = "square";
  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY);
  ctx.lineTo(elbowX, elbowY);
  ctx.lineTo(handX, handY);
  ctx.stroke();
}

function drawBigKneeSlap(ctx) {
  ctx.strokeStyle = "#f1c29b";
  ctx.lineWidth = 2.5;
  ctx.lineCap = "square";
  ctx.beginPath();
  ctx.moveTo(1, -15);
  ctx.lineTo(14, 11);
  ctx.stroke();

  const hx = 12;
  const hy = 9;
  ctx.fillStyle = "#f1c29b";
  ctx.fillRect(hx, hy, 7, 7);
  ctx.fillStyle = "#e3ae85";
  ctx.fillRect(hx + 1, hy + 2, 4, 3);

  ctx.fillStyle = "#f1c29b";
  ctx.fillRect(hx + 2, hy - 3, 2, 3);
  ctx.fillRect(hx + 7, hy - 1, 4, 1);
  ctx.fillRect(hx + 7, hy + 1, 5, 1);
  ctx.fillRect(hx + 7, hy + 3, 4, 1);
  ctx.fillRect(hx + 7, hy + 5, 3, 1);

  ctx.fillStyle = "#ffe66d";
  ctx.fillRect(hx + 11, hy - 2, 2, 2);
  ctx.fillRect(hx + 13, hy + 2, 2, 2);
  ctx.fillRect(hx + 10, hy + 6, 2, 2);
}

function drawSleepZzz(ctx, x, y, time) {
  const frames = [
    { dx: 0, dy: 0, text: "z", size: 7 },
    { dx: 6, dy: -7, text: "z", size: 8 },
    { dx: 13, dy: -15, text: "Z", size: 9 }
  ];

  ctx.save();
  ctx.textBaseline = "bottom";
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const phase = (time * 1.4 + i * 0.33) % 1;
    const alpha = Math.sin(phase * Math.PI);
    ctx.globalAlpha = Math.max(0.25, alpha);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = `bold ${f.size}px monospace`;
    ctx.fillText(f.text, Math.round(x + f.dx), Math.round(y + f.dy - phase * 5));
  }
  ctx.restore();
}

export const uncleCockerAbility = {
  id: "uncleCocker",
  dimensions: { w: NORMAL_W, h: NORMAL_H },

  init(player) {
    player.w = NORMAL_W;
    player.h = NORMAL_H;
    player.custom = {
      slapTimer: 0,
      peckTimer: 0,
      peckHitSet: null,
      wingFlapTimer: 0,
      splitProgress: 0,
      risingFromSplit: false,
      tpIndex: 0,
      tpSide: 1,
      onWall: false,
      climbPhase: 0,
      climbLean: 0,
      idleTimer: 0,
      sleeping: false,
      sleepSavedHp: null,
      cricketTimer: 0,
      sleepPushVx: 0,
      scratchTimer: 0,
      scratchCooldown: 2.8,
      swordfish: null,
      feathers: [],
      featherTimer: 0,
      wasChicken: false
    };
  },

  onStarActivate(player, gameCtx) {
    player.starTimer = 10.0;
    player.invuln = Math.max(player.invuln, 10.0);
    player.custom.tpIndex = 0;
    player.custom.tpSide = 1;
    player.custom.sleeping = false;
    player.custom.idleTimer = 0;
    gameCtx.sfx?.starStart?.();
    gameCtx.spawnBurst(player.x + player.w / 2, player.y + 8, "#f4c24e", 10);
  },

  onBonusActivate(player, gameCtx) {
    player.bonusTimer = 11.5;
    player.invuln = Math.max(player.invuln, 11.5);
    player.custom.sleeping = false;
    player.custom.idleTimer = 0;
    player.custom.splitProgress = 0;
    player.custom.risingFromSplit = false;
    gameCtx.sfx?.bonusStart?.();
    gameCtx.spawnBurst(player.x + player.w / 2, player.y + player.h / 2, "#f8fafc", 10);
  },

  onJump(player, gameCtx) {
    player.custom.sleeping = false;
    player.custom.idleTimer = 0;

    if ((player.bonusTimer || 0) > 0) {
      player.vy = -210;
      player.grounded = false;
      player.custom.wingFlapTimer = 0.32;
      playChickenFlap();
      gameCtx.sfx?.flutter?.();
      return true;
    }

    if ((player.custom.splitProgress || 0) > 0.05) {
      player.custom.risingFromSplit = true;
      return true;
    }

    if (player.grounded || player.custom.onWall) {
      player.vy = LOW_JUMP_VY;
      player.grounded = false;
      gameCtx.sfx?.jump?.();
    }
    return true;
  },

  onAttack1(player, gameCtx) {
    player.custom.sleeping = false;
    player.custom.idleTimer = 0;
    if ((player.bonusTimer || 0) > 0) return;

    // Stella Gialla: teletrasporto alternando lato destro/sinistro del bersaglio
    if ((player.starTimer || 0) > 0) {
      const targets = [
        ...gameCtx.zombies.filter((z) => !z.hyperspaceLaunch),
        ...gameCtx.players.filter((p) => p !== player && p.alive)
      ];
      if (targets.length === 0) return;

      const idx = player.custom.tpIndex % targets.length;
      player.custom.tpIndex = (idx + 1) % targets.length;
      const t = targets[idx];

      gameCtx.spawnBurst(player.x + player.w / 2, player.y + player.h / 2, "#f4c24e", 6);

      const peckOffset = 18;
      const targetCenterX = t.x + (t.w || 16) / 2;

      // Alterna lato destro (-1, guarda a sx) e sinistro (+1, guarda a dx) ad ogni teletrasporto
      let faceDir = player.custom.tpSide || 1;
      player.custom.tpSide = -faceDir;

      let desiredX = targetCenterX - faceDir * peckOffset - player.w / 2;

      // Se il lato scelto esce dai bordi dell'arena, ripiega sul lato opposto
      if (desiredX < 18 || desiredX > gameCtx.W - player.w - 18) {
        faceDir = -faceDir;
        desiredX = targetCenterX - faceDir * peckOffset - player.w / 2;
      }

      player.x = Math.max(16, Math.min(gameCtx.W - player.w - 16, desiredX));
      player.y = Math.min(gameCtx.GROUND_Y - player.h, t.y + (t.h || 16) - player.h);
      player.facing = targetCenterX >= player.x + player.w / 2 ? 1 : -1;
      player.vx = 0;
      player.vy = 0;

      if (typeof t.vx === "number") t.vx *= 0.2;

      gameCtx.sfx?.warp?.();
      gameCtx.spawnBurst(player.x + player.w / 2, player.y + player.h / 2, "#ffe66d", 8);
      return;
    }

    // Normale: sberlone che rende carcasse gli slug e scaraventa l'altro player in orizzontale
    player.custom.slapTimer = 0.24;
    playSlapNoise();
    gameCtx.sfx?.punch?.();
    gameCtx.performMeleeOrGrab(player, {
      range: 30,
      power: 1.25,
      knockbackX: 250
    });
  },

  onAttack2Release(player, gameCtx) {
    player.custom.sleeping = false;
    player.custom.idleTimer = 0;
    if ((player.bonusTimer || 0) > 0) return;

    // Stella Gialla: beccata rapidissima con hitbox attiva per tutta l'animazione
    if ((player.starTimer || 0) > 0) {
      player.custom.peckTimer = PECK_DURATION;
      player.custom.peckHitSet = new Set();
      playRoosterPeck();
      gameCtx.sfx?.headbutt?.();
      applyPeckHits(player, gameCtx);
      return;
    }

    // Normale: lancia un pesce spada grande in orizzontale (altezza precisa in base alla spaccata)
    if (player.custom.swordfish) return;

    const dir = player.facing || 1;
    player.custom.swordfish = {
      x: dir === 1 ? player.x + player.w : player.x - 42,
      y: player.y + 18,
      w: 42,
      h: 12,
      vx: dir * 195,
      vy: 0,
      dir,
      deflected: false
    };
    playSwordfishSwish();
    gameCtx.sfx?.throw?.();
  },

  onUpdate(player, dt, input, gameCtx) {
    if (player.custom.slapTimer > 0) player.custom.slapTimer = Math.max(0, player.custom.slapTimer - dt);
    if (player.custom.wingFlapTimer > 0) player.custom.wingFlapTimer = Math.max(0, player.custom.wingFlapTimer - dt);

    if (player.custom.peckTimer > 0) {
      applyPeckHits(player, gameCtx);
      player.custom.peckTimer = Math.max(0, player.custom.peckTimer - dt);
      if (player.custom.peckTimer <= 0) {
        player.custom.peckHitSet = null;
      }
    }

    const isChicken = (player.bonusTimer || 0) > 0;

    if (isChicken && !player.custom.wasChicken) {
      player.y += player.h - CHICKEN_H;
      player.w = CHICKEN_W;
      player.h = CHICKEN_H;
      player.custom.splitProgress = 0;
      player.custom.risingFromSplit = false;
      player.custom.wasChicken = true;
    } else if (!isChicken && player.custom.wasChicken) {
      player.y -= NORMAL_H - player.h;
      player.w = NORMAL_W;
      player.h = NORMAL_H;
      player.custom.splitProgress = 0;
      player.custom.risingFromSplit = false;
      player.custom.wasChicken = false;
    }

    // Spaccata persistente: scende con S (down), resta giù, si rialza solo premendo Su (up) o se si addormenta
    if (!isChicken) {
      const canSplit = player.grounded && !player.custom.onWall && !player.custom.sleeping;
      if (!canSplit) {
        player.custom.splitProgress = 0;
        player.custom.risingFromSplit = false;
      } else {
        if (input.down) {
          player.custom.risingFromSplit = false;
          player.custom.splitProgress = Math.min(1, (player.custom.splitProgress || 0) + dt * 1.25);
        } else if (input.up || player.custom.risingFromSplit) {
          player.custom.risingFromSplit = true;
          player.custom.splitProgress = Math.max(0, (player.custom.splitProgress || 0) - dt * 3.5);
          if (player.custom.splitProgress <= 0) {
            player.custom.risingFromSplit = false;
          }
        }
      }

      const targetH = Math.round(NORMAL_H - player.custom.splitProgress * SPLIT_DROP_H);
      if (player.h !== targetH) {
        player.y += player.h - targetH;
        player.h = targetH;
      }
    }

    const splitSlowdown = isChicken ? 1 : 1 - (player.custom.splitProgress || 0) * 0.45;
    const speed = (isChicken ? CHICKEN_SPEED : WALK_SPEED) * splitSlowdown;
    if (input.left) {
      player.vx = -speed;
      player.facing = -1;
    } else if (input.right) {
      player.vx = speed;
      player.facing = 1;
    } else {
      player.vx *= 0.6;
      if (Math.abs(player.vx) < 2) player.vx = 0;
    }

    // Grattata occasionale in idle (non continua)
    const isIdle =
      !isChicken &&
      !player.custom.onWall &&
      player.grounded &&
      Math.abs(player.vx || 0) < 2 &&
      (player.custom.splitProgress || 0) < 0.05;

    if (isIdle && !player.custom.sleeping) {
      if (player.custom.scratchTimer > 0) {
        player.custom.scratchTimer = Math.max(0, player.custom.scratchTimer - dt);
      } else {
        player.custom.scratchCooldown -= dt;
        if (player.custom.scratchCooldown <= 0) {
          player.custom.scratchTimer = 1.05;
          player.custom.scratchCooldown = 3.2 + Math.random() * 3.0;
        }
      }
    } else {
      player.custom.scratchTimer = 0;
    }

    if (isChicken) {
      player.custom.climbLean = 0;
      for (const z of gameCtx.zombies) {
        if (z.emergingTimer > 0 || z.hyperspaceLaunch) continue;
        const zw = z.w || 16;
        const zh = z.h || 16;
        if (player.x < z.x + zw && player.x + player.w > z.x && player.y < z.y + zh && player.y + player.h > z.y) {
          const dir = player.facing || (z.x >= player.x ? 1 : -1);
          z.vx = dir * 240;
          z.vy = -170;
          z.flyingFromKick = true;
          z.bouncesLeft = 2;
          z.kickedByPlayer = player;
          if (z.isCarcass) {
            z.carcassFlying = true;
            z.carcassKickedBy = player;
          }
          gameCtx.sfx?.shove?.();
          gameCtx.spawnBurst(z.x + zw / 2, z.y + zh / 2, "#f8fafc", 6);
        }
      }

      for (const other of gameCtx.players) {
        if (other === player || !other.alive) continue;
        if (player.x < other.x + other.w && player.x + player.w > other.x && player.y < other.y + other.h && player.y + player.h > other.y) {
          const dir = player.facing || (other.x >= player.x ? 1 : -1);
          other.vx = dir * 250;
          other.vy = -150;
          other.launchedBySlot = player.slot;
          other.launchTimer = 1.2;
          gameCtx.sfx?.shove?.();
        }
      }
    } else {
      handleWallClimbing(player, input, dt, gameCtx);
      handleSleepState(player, dt, input, gameCtx);
    }

    updateFeathers(player, dt, isChicken);
    updateSwordfish(player, dt, gameCtx);
  },

  onDraw(player, ctx, time) {
    const x = Math.round(player.x);
    const y = Math.round(player.y);
    const f = player.facing || 1;
    const isStar = (player.starTimer || 0) > 0;
    const isChicken = (player.bonusTimer || 0) > 0;
    const isSleeping = !isChicken && !!player.custom?.sleeping;
    const isClimbing = !isChicken && !isSleeping && !!player.custom?.onWall;
    const isScratching = (player.custom?.scratchTimer || 0) > 0;
    const split = isChicken ? 0 : (player.custom?.splitProgress || 0);
    const isMoving = Math.abs(player.vx || 0) >= 2;
    const isIdle = !isMoving && player.grounded && !isClimbing && !isSleeping && split < 0.05;

    // 1. Piume svolazzanti (Stella Blu)
    for (const ft of player.custom?.feathers || []) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, ft.life * 1.6);
      ctx.translate(Math.round(ft.x), Math.round(ft.y));
      ctx.rotate(ft.rot);
      ctx.fillStyle = ft.color;
      ctx.fillRect(-2, -1, 4, 2);
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(-3, 0, 2, 1);
      ctx.restore();
    }

    // 2. Pesce spada
    const sf = player.custom?.swordfish;
    if (sf) {
      ctx.save();
      ctx.translate(Math.round(sf.x + sf.w / 2), Math.round(sf.y + sf.h / 2));
      if (sf.deflected) ctx.rotate(sf.dir * -0.65);
      ctx.scale(sf.dir, 1);

      ctx.fillStyle = "#1e3a5f";
      ctx.fillRect(-21, -6, 3, 4);
      ctx.fillRect(-21, 2, 3, 4);
      ctx.fillRect(-18, -3, 3, 6);

      ctx.fillStyle = "#264e86";
      ctx.fillRect(-10, -8, 2, 4);
      ctx.fillRect(-8, -9, 4, 5);
      ctx.fillRect(-4, -7, 4, 3);

      ctx.fillStyle = "#3b73b9";
      ctx.fillRect(-15, -4, 19, 4);
      ctx.fillStyle = "#93c5fd";
      ctx.fillRect(-13, -1, 17, 2);
      ctx.fillStyle = "#e2f1ff";
      ctx.fillRect(-11, 1, 14, 3);

      ctx.fillStyle = "#264e86";
      ctx.fillRect(-6, 4, 5, 2);
      ctx.fillStyle = "#1e3a5f";
      ctx.fillRect(-1, -2, 1, 4);

      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(4, -2, 10, 3);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(4, -2, 17, 2);
      ctx.fillRect(19, -1, 3, 1);

      ctx.fillStyle = "#0c0e16";
      ctx.fillRect(1, -2, 2, 2);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(2, -2, 1, 1);
      ctx.restore();
    }

    // 3. Forma Stella Blu: gallina compatta con aletta ben visibile al salto
    if (isChicken) {
      ctx.save();
      ctx.translate(x + player.w / 2, y + player.h / 2);
      ctx.scale(f, 1);
      const bob = Math.sin(time * 22) * 1.4;
      ctx.translate(0, bob);

      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(-6, -4, 12, 9);
      ctx.fillRect(-8, -6, 3, 4);

      const flapTimer = player.custom?.wingFlapTimer || 0;
      ctx.save();
      ctx.translate(-1, -1);
      if (flapTimer > 0) {
        const progress = 1 - flapTimer / 0.32;
        const flapAngle = -1.15 * Math.sin(progress * Math.PI * 2);
        ctx.rotate(flapAngle);
        ctx.fillStyle = "#94a3b8";
        ctx.fillRect(-6, -4, 8, 5);
        ctx.fillStyle = "#e2e8f0";
        ctx.fillRect(-5, -3, 6, 3);
      } else {
        ctx.fillStyle = "#cbd5e1";
        ctx.fillRect(-3, 0, 6, 4);
        ctx.fillStyle = "#94a3b8";
        ctx.fillRect(-3, 3, 6, 1);
      }
      ctx.restore();

      ctx.fillStyle = "#e83a48";
      ctx.fillRect(1, -8, 2, 3);
      ctx.fillRect(3, -9, 2, 4);
      ctx.fillStyle = "#f4c24e";
      ctx.fillRect(6, -3, 4, 2);
      ctx.fillStyle = "#0c0e16";
      ctx.fillRect(3, -3, 2, 2);

      ctx.fillStyle = "#f4c24e";
      const step = Math.sin(time * 30) * 2;
      ctx.fillRect(-3 + step, 5, 2, 3);
      ctx.fillRect(2 - step, 5, 2, 3);
      ctx.restore();
      return;
    }

    // 4. Forma supina a dormire: stesse proporzioni 1:1 di quando è in piedi, nessun lampeggio
    if (isSleeping) {
      const w = player.w;
      const floorY = y + player.h;

      ctx.save();
      ctx.globalAlpha = 1;
      ctx.translate(x + w / 2, floorY);
      ctx.scale(f, 1);

      // Piedi rivolti verso l'alto
      ctx.fillStyle = "#f1c29b";
      ctx.fillRect(-27, -7, 2, 5);

      // Gambe (22px) + parte alta coscia
      ctx.fillStyle = "#f1c29b";
      ctx.fillRect(-26, -6, 26, 2);
      ctx.fillStyle = "#e3ae85";
      ctx.fillRect(-26, -3, 26, 2);

      // Slip bianco minimal (6px)
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(0, -8, 1, 8);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-5, -7, 5, 6);

      // Torso supino (18px) + braccio appoggiato
      ctx.fillStyle = "#f1c29b";
      ctx.fillRect(1, -7, 18, 6);
      ctx.fillStyle = "#e3ae85";
      ctx.fillRect(4, -8, 13, 2);

      // Testa supina (8px) + capelli grigi a terra + occhiali verso il cielo
      ctx.fillStyle = "#f1c29b";
      ctx.fillRect(19, -7, 8, 6);
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(19, -2, 8, 2);
      ctx.fillRect(25, -7, 2, 5);
      ctx.fillStyle = "#6b3e26";
      ctx.fillRect(20, -9, 5, 2);
      ctx.fillStyle = "#bae6fd";
      ctx.fillRect(21, -9, 3, 1);

      ctx.restore();
      drawSleepZzz(ctx, x + w / 2 + f * 20, floorY - 12, time);
      return;
    }

    // 5. Forma Normale / Stella Gialla (gambe + parte alta cosce visibile ai lati dello slip)
    ctx.save();
    const pivotX = x + player.w / 2;
    const pivotY = y + player.h;
    ctx.translate(pivotX, pivotY);
    ctx.scale(f, 1);

    const w = player.w;
    const left = -w / 2;
    const splitAngle = split * (Math.PI / 2);
    const legDrop = Math.max(2, Math.round(Math.cos(splitAngle) * 22));
    const waistY = -6 - legDrop;

    // --- GAMBE + PARTE ALTA COSCE ---
    if (isClimbing) {
      ctx.fillStyle = "#f1c29b";
      ctx.fillRect(left + 1, waistY + 1, w - 2, 5);

      const phase = player.custom.climbPhase || 0;
      const liftBack = (Math.sin(phase) + 1) * 0.5;
      const liftFront = (Math.sin(phase + Math.PI) + 1) * 0.5;
      drawProfileClimbLeg(ctx, -1, waistY + 6, liftBack, "#d69e74");
      drawProfileClimbLeg(ctx, 1, waistY + 6, liftFront, "#f1c29b");
    } else if (split > 0.02) {
      ctx.fillStyle = "#d69e74";
      ctx.fillRect(left + 1, waistY + 1, 3, 5);
      ctx.fillStyle = "#f1c29b";
      ctx.fillRect(left + 4, waistY + 1, 3, 5);

      const spreadX = Math.round(Math.sin(splitAngle) * 19);
      const hipY = waistY + 5;
      const backAnkleX = left + 2 - spreadX;
      const frontAnkleX = left + 6 + spreadX;

      ctx.lineWidth = 2.2;
      ctx.lineCap = "square";

      ctx.strokeStyle = "#d69e74";
      ctx.beginPath();
      ctx.moveTo(left + 2, hipY);
      ctx.lineTo(backAnkleX, -2);
      ctx.stroke();

      ctx.strokeStyle = "#f1c29b";
      ctx.beginPath();
      ctx.moveTo(left + 6, hipY);
      ctx.lineTo(frontAnkleX, -2);
      ctx.stroke();

      const toeWave = isMoving ? Math.sin(time * 24) : 0;
      const backToeLift = isMoving ? Math.max(0, -toeWave) * 2 : 0;
      const frontToeLift = isMoving ? Math.max(0, toeWave) * 2 : 0;
      const backToeShift = isMoving ? Math.round(-toeWave * 1.5) : 0;
      const frontToeShift = isMoving ? Math.round(toeWave * 1.5) : 0;

      ctx.fillStyle = "#d69e74";
      ctx.fillRect(backAnkleX - 3 + backToeShift, Math.round(-2 - backToeLift), 4, 2);
      ctx.fillStyle = "#f1c29b";
      ctx.fillRect(frontAnkleX + frontToeShift, Math.round(-2 - frontToeLift), 4, 2);
    } else if (isIdle) {
      ctx.fillStyle = "#f1c29b";
      ctx.fillRect(left + 1, waistY + 1, 2, 27);
      ctx.fillRect(left + 5, waistY + 1, 2, 27);
    } else {
      const stride = Math.sin(time * 11);
      const backDx = Math.round(-stride * 1.2);
      const frontDx = Math.round(stride * 1.2);
      const backLift = Math.max(0, -stride) * 1.0;
      const frontLift = Math.max(0, stride) * 1.0;

      ctx.fillStyle = "#d69e74";
      ctx.fillRect(left + 1, waistY + 1, 3, 5);
      ctx.fillStyle = "#f1c29b";
      ctx.fillRect(left + 4, waistY + 1, 3, 5);

      ctx.fillStyle = "#d69e74";
      ctx.fillRect(left + 1 + backDx, waistY + 6, 2, Math.round(22 - backLift));
      ctx.fillStyle = "#f1c29b";
      ctx.fillRect(left + 5 + frontDx, waistY + 6, 2, Math.round(22 - frontLift));
    }

    // Slip bianco minimal (disegnato SOPRA la parte alta delle cosce)
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(left, waistY, w, 1);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(left + 1, waistY + 1, w - 2, 2);
    ctx.fillRect(left + 2, waistY + 3, w - 4, 2);
    ctx.fillRect(left + 3, waistY + 5, 2, 1);

    // --- BUSTO + BRACCIA + TESTA ---
    ctx.save();
    ctx.translate(0, waistY);
    if ((player.custom?.peckTimer || 0) > 0) {
      const p = 1 - player.custom.peckTimer / PECK_DURATION;
      const bend = p < 0.35 ? p / 0.35 : Math.max(0, (1 - p) / 0.65);
      ctx.rotate(bend * ((120 * Math.PI) / 180));
    } else if ((player.custom?.climbLean || 0) > 0.01) {
      ctx.rotate(player.custom.climbLean);
    }

    if (isClimbing) {
      const phase = player.custom.climbPhase || 0;
      const reachBack = (Math.sin(phase + Math.PI) + 1) * 0.5;
      drawProfileClimbArm(ctx, 0, -15, reachBack, "#d69e74");
    }

    ctx.fillStyle = "#f1c29b";
    ctx.fillRect(left + 1, -18, w - 2, 18);

    if ((player.custom?.slapTimer || 0) > 0) {
      drawBigKneeSlap(ctx);
    } else if (isClimbing) {
      const phase = player.custom.climbPhase || 0;
      const reachFront = (Math.sin(phase) + 1) * 0.5;
      drawProfileClimbArm(ctx, 1, -15, reachFront, "#f1c29b");
    } else if (isScratching) {
      const scratchY = Math.round(Math.sin(time * 16) * 1.5);
      ctx.fillStyle = "#e3ae85";
      ctx.fillRect(left - 2, -14, 2, 14);
      ctx.fillRect(left - 2, scratchY, 4, 3);
    } else {
      ctx.fillStyle = "#e3ae85";
      ctx.fillRect(left, -14, 2, 13);
    }

    if (isStar) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(left, -27, w + 1, 9);
      ctx.fillStyle = "#e83a48";
      ctx.fillRect(left + 1, -31, 2, 4);
      ctx.fillRect(left + 4, -32, 2, 5);
      ctx.fillStyle = "#f4c24e";
      ctx.fillRect(left + w, -24, 5, 3);
      ctx.fillStyle = "#0c0e16";
      ctx.fillRect(left + w - 2, -25, 2, 2);
    } else {
      ctx.fillStyle = "#f1c29b";
      ctx.fillRect(left + 1, -26, w - 2, 8);
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(left, -28, w, 3);
      ctx.fillRect(left, -26, 2, 3);
      ctx.fillStyle = "#6b3e26";
      ctx.fillRect(left + 1, -24, 9, 4);
      ctx.fillStyle = "#bae6fd";
      ctx.fillRect(left + 2, -23, 3, 2);
      ctx.fillRect(left + 6, -23, 3, 2);
    }

    ctx.restore();
    ctx.restore();
  }
};