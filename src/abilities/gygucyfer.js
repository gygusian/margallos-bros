import { PLAYER_VS_PLAYER_DAMAGE } from "../config/foodItems.js";
import {
  detachZombieParts,
  makeZombieCarcass,
  drawZombie
} from "../graphics/ZombieGen.js";

function playMicroSfx(game, kind) {
  const sb = game?.soundBank;
  if (sb) {
    if (kind === "jump" && typeof sb.playJump === "function") return sb.playJump();
    if (kind === "hit" && typeof sb.playHit === "function") return sb.playHit();
    if (kind === "kick" && typeof sb.playKick === "function") return sb.playKick();
  }
  const fn = game?.sfx?.[kind];
  if (typeof fn === "function") fn();
}

function ensureState(player) {
  if (!player.custom || player.custom.flutterTimer === undefined) {
    player.custom = {
      flutterUsed: false,
      flutterTimer: 0,
      wallJumpCooldown: 0,
      wallSliding: false,
      wallSlideDir: 0,
      throwCooldown: 0,
      pickupCooldown: 0,
      atk1AnimTimer: 0,
      atk2AnimTimer: 0,
      karateKickTimer: 0,
      starGrowProgress: 0,
      shoryukenTimer: 0,
      heldBasketball: null,
      heldCarcasses: [],
      walkPhase: 0,
      crouched: false
    };
  }
  if (!Array.isArray(player.custom.heldCarcasses)) {
    player.custom.heldCarcasses = [];
  }
  if (player.custom.karateKickTimer === undefined) {
    player.custom.karateKickTimer = 0;
  }
  if (player.custom.crouched === undefined) {
    player.custom.crouched = false;
  }
  return player.custom;
}

function ensureGameBuckets(game) {
  if (!game.basketballs) game.basketballs = [];
  if (!game.vinylDiscs) game.vinylDiscs = [];
}

function dropHeldBasketball(player, st) {
  if (!st.heldBasketball) return;
  const ball = st.heldBasketball;
  st.heldBasketball = null;
  ball.heldBySlot = null;
  ball.vx = (player.facing || 1) * 35;
  ball.vy = -45;
  ball.resting = false;
  ball.pickupGrace = 0.45;
  ball.harmlessToPlayers = true;
}

function recordKill(player, zombie) {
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

function detectWallSide(player, game) {
  const arena = game?.arena;
  if (!arena) return 0;
  if (player.x <= arena.wallLeft + 4) return -1;
  if (player.x + player.w >= arena.wallRight - 4) return 1;

  for (const w of arena.walls || []) {
    const vertOverlap = player.y + player.h > w.y + 1 && player.y < w.y + w.h - 1;
    if (!vertOverlap) continue;
    if (player.x + player.w >= w.x - 2 && player.x + player.w <= w.x + 6) return 1;
    if (player.x <= w.x + w.w + 2 && player.x >= w.x + w.w - 6) return -1;
  }
  return 0;
}

function spawnSingleBasketball(player, game, chargeRatio = 0) {
  ensureGameBuckets(game);
  const st = ensureState(player);

  const alreadyActive = game.basketballs.some((b) => b.ownerSlot === player.slot);
  if (alreadyActive) return;

  const dir = player.facing || 1;
  const speedBoost = 1 + Math.min(1, Math.max(0, chargeRatio)) * 0.35;

  const ball = {
    x: dir === 1 ? player.x + player.w + 3 : player.x - 11,
    y: player.y + 4,
    w: 8,
    h: 8,
    r: 4,
    vx: dir * 220 * speedBoost,
    vy: 105,
    ownerSlot: player.slot,
    lastKickerSlot: player.slot,
    bounces: 0,
    harmlessToPlayers: false,
    spin: 0,
    life: 14.0,
    pickupGrace: 0.35,
    resting: false
  };

  game.basketballs.push(ball);
  st.atk2AnimTimer = 0.22;
  playMicroSfx(game, "throw");

  if (game?.spawnBurst) {
    game.spawnBurst(ball.x + 4, ball.y + 4, "#f97316", 6);
  }
}

function spawnVinyl33(player, game, forcedDir = null) {
  ensureGameBuckets(game);
  const st = ensureState(player);

  const activeDiscs = game.vinylDiscs.filter((d) => d.ownerSlot === player.slot).length;
  if (activeDiscs >= 3) return;

  const dir = forcedDir !== null ? forcedDir : (player.facing || 1);
  player.facing = dir;

  game.vinylDiscs.push({
    x: dir === 1 ? player.x + player.w + 2 : player.x - 18,
    y: player.y + player.h / 2 - 4,
    w: 16,
    h: 8,
    vx: dir * 265,
    vy: 0,
    ownerSlot: player.slot,
    tilt: dir * 0.26,
    spin: 0,
    bounces: 2,
    life: 4.5
  });

  st.atk2AnimTimer = 0.24;
  playMicroSfx(game, "throw");
  if (game?.spawnBurst) {
    game.spawnBurst(player.x + player.w / 2, player.y + player.h / 2, "#6ed6e0", 7);
  }
}

export function kickBasketball(ball, kicker, chargeRatio = 0) {
  if (!ball) return;
  const dir = kicker.facing || 1;
  const power = 1.0 + Math.min(1, chargeRatio) * 0.45;
  ball.heldBySlot = null;
  ball.lastKickerSlot = kicker.slot;
  ball.vx = dir * 285 * power;
  ball.vy = -145 * power;
  ball.bounces = 0;
  ball.harmlessToPlayers = false;
  ball.resting = false;
  ball.pickupGrace = 0.3;
  ball.life = Math.max(ball.life, 12.0);
}

export function updateGygucyferProjectiles(dt, game) {
  ensureGameBuckets(game);
  const arena = game.arena || { wallLeft: 18, wallRight: game.W - 18, walls: [] };
  const gravity = game.GRAVITY ?? 640;

  for (let i = game.basketballs.length - 1; i >= 0; i--) {
    const b = game.basketballs[i];
    if (b.heldBySlot) continue;

    b.life -= dt;
    if (b.pickupGrace > 0) b.pickupGrace = Math.max(0, b.pickupGrace - dt);

    b.vy += gravity * 0.72 * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.spin += (b.vx * 0.06 || 6) * dt;

    if (b.x <= arena.wallLeft) {
      b.x = arena.wallLeft;
      b.vx = Math.abs(b.vx) * 0.84;
      b.bounces += 1;
    } else if (b.x + b.w >= arena.wallRight) {
      b.x = arena.wallRight - b.w;
      b.vx = -Math.abs(b.vx) * 0.84;
      b.bounces += 1;
    }

    for (const w of arena.walls || []) {
      if (b.x + b.w <= w.x || b.x >= w.x + w.w || b.y + b.h <= w.y || b.y >= w.y + w.h) continue;
      const overlapLeft = b.x + b.w - w.x;
      const overlapRight = w.x + w.w - b.x;
      const overlapTop = b.y + b.h - w.y;
      const overlapBottom = w.y + w.h - b.y;
      const minOv = Math.min(overlapLeft, overlapRight, overlapTop, overlapBottom);

      if (minOv === overlapTop && b.vy >= 0) {
        b.y = w.y - b.h;
        b.vy = -Math.abs(b.vy) * 0.78;
        b.bounces += 1;
      } else if (minOv === overlapBottom && b.vy < 0) {
        b.y = w.y + w.h;
        b.vy = Math.abs(b.vy) * 0.75;
        b.bounces += 1;
      } else if (minOv === overlapLeft) {
        b.x = w.x - b.w;
        b.vx = -Math.abs(b.vx) * 0.82;
        b.bounces += 1;
      } else if (minOv === overlapRight) {
        b.x = w.x + w.w;
        b.vx = Math.abs(b.vx) * 0.82;
        b.bounces += 1;
      }
    }

    if (b.y + b.h >= game.GROUND_Y) {
      b.y = game.GROUND_Y - b.h;
      b.bounces += 1;
      if (Math.abs(b.vy) > 55) {
        b.vy = -Math.abs(b.vy) * 0.76;
        b.vx *= 0.86;
      } else {
        b.vy = 0;
        b.vx *= Math.pow(0.18, dt);
      }
    }

    if (b.bounces >= 2) {
      b.harmlessToPlayers = true;
    }

    if (Math.hypot(b.vx, b.vy) < 18 && b.y + b.h >= game.GROUND_Y - 1) {
      b.resting = true;
      b.vx = 0;
      b.vy = 0;
    }

    const zombies = game.zombies || [];
    for (let j = zombies.length - 1; j >= 0; j--) {
      const z = zombies[j];
      if (z.isCarcass || z.emergingTimer > 0 || z.hyperspaceLaunch) continue;
      if (b.x < z.x + z.w && b.x + b.w > z.x && b.y < z.y + z.h && b.y + b.h > z.y) {
        const kicker = (game.players || []).find((p) => p.slot === b.lastKickerSlot) || null;
        if (kicker) {
          kicker.score += 70;
          recordKill(kicker, z);
        }
        detachZombieParts(z, game, 2);
        playMicroSfx(game, "hit");
        if (game?.spawnBurst) {
          game.spawnBurst(z.x + z.w / 2, z.y + z.h / 2, "#f97316", 9);
        }
        zombies[j] = makeZombieCarcass(z, 7.5);
        b.vx *= -0.55;
        b.vy = -110;
        b.resting = false;
      }
    }

    if (!b.harmlessToPlayers && Math.hypot(b.vx, b.vy) > 40) {
      for (const p of game.players || []) {
        if (!p.alive || p.slot === b.lastKickerSlot) continue;
        if (b.x < p.x + p.w && b.x + b.w > p.x && b.y < p.y + p.h && b.y + b.h > p.y) {
          p.vx += Math.sign(b.vx || 1) * 140;
          p.vy = Math.min(p.vy, -95);
          playMicroSfx(game, "shove");
          if (p.invuln <= 0) {
            p.hp = Math.max(0, p.hp - PLAYER_VS_PLAYER_DAMAGE);
            p.invuln = 0.45;
            if (p.hp <= 0) p.alive = false;
          }
          b.harmlessToPlayers = true;
          b.vx *= -0.45;
          if (game?.spawnBurst) {
            game.spawnBurst(p.x + p.w / 2, p.y + p.h / 2, "#f97316", 8);
          }
        }
      }
    }

    if (b.life <= 0) {
      game.basketballs.splice(i, 1);
    }
  }

  for (let i = game.vinylDiscs.length - 1; i >= 0; i--) {
    const d = game.vinylDiscs[i];
    d.life -= dt;
    d.spin += 18 * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;

    if (d.x <= arena.wallLeft || d.x + d.w >= arena.wallRight) {
      d.vx *= -1;
      d.tilt = -d.tilt;
      d.bounces -= 1;
    }

    const zombies = game.zombies || [];
    for (let j = zombies.length - 1; j >= 0; j--) {
      const z = zombies[j];
      if (z.emergingTimer > 0 || z.hyperspaceLaunch) continue;
      if (d.x < z.x + z.w && d.x + d.w > z.x && d.y < z.y + z.h && d.y + d.h > z.y) {
        const owner = (game.players || []).find((p) => p.slot === d.ownerSlot) || null;
        if (owner) {
          owner.score += 80;
          recordKill(owner, z);
        }
        detachZombieParts(z, game, 2);
        playMicroSfx(game, "hit");
        if (game?.spawnBurst) {
          game.spawnBurst(z.x + z.w / 2, z.y + z.h / 2, "#6ed6e0", 9);
        }
        zombies.splice(j, 1);
      }
    }

    if (d.life <= 0 || d.bounces < 0) {
      game.vinylDiscs.splice(i, 1);
    }
  }
}

export function drawGygucyferProjectiles(ctx, game) {
  ensureGameBuckets(game);

  for (const b of game.basketballs) {
    if (b.heldBySlot) continue;

    const cx = Math.round(b.x + b.w / 2);
    const cy = Math.round(b.y + b.h / 2);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(b.spin || 0);

    ctx.fillStyle = "#f97316";
    ctx.beginPath();
    ctx.arc(0, 0, b.r + (b.resting ? 0.5 : 0), 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#0c0e16";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-b.r, 0);
    ctx.lineTo(b.r, 0);
    ctx.moveTo(0, -b.r);
    ctx.lineTo(0, b.r);
    ctx.stroke();

    if (!b.harmlessToPlayers) {
      ctx.strokeStyle = "#f4c24e";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, b.r + 1.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  for (const d of game.vinylDiscs) {
    const cx = Math.round(d.x + d.w / 2);
    const cy = Math.round(d.y + d.h / 2);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(d.tilt || 0);

    ctx.fillStyle = "#0e121b";
    ctx.beginPath();
    ctx.ellipse(0, 0, d.w / 2, d.h / 2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#3b465e";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, d.w / 2 - 2.5, Math.max(1.2, d.h / 2 - 1.4), 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = Math.sin(d.spin || 0) > 0 ? "#6ed6e0" : "#e83a48";
    ctx.beginPath();
    ctx.ellipse(0, 0, 2.5, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

function drawBlueRyu(ctx, h, st, time, isAir, isMoving) {
  const isShoryuken = st.shoryukenTimer > 0;
  const isDonkeyKick = st.karateKickTimer > 0;
  const isIdle = !isMoving && !isAir && !isShoryuken && !isDonkeyKick;
  const stanceBounce = isIdle ? Math.sin(time * 7.5) * 0.9 : 0;
  const step = isMoving && !isAir ? Math.sin(st.walkPhase) * 2.0 : 0;

  if (isShoryuken) {
    ctx.fillStyle = "rgba(110, 214, 224, 0.5)";
    ctx.fillRect(-5, -6, 11, h + 6);
  }

  // Donkey Kick di Ryu (Joudan Sokutogeri)
  if (isDonkeyKick) {
    const ribbonWave = Math.sin(time * 28) * 1.4;

    ctx.fillStyle = "#1d4ed8";
    ctx.fillRect(-5.5, h - 6, 3.2, 6);
    ctx.fillStyle = "#f0c29e";
    ctx.fillRect(-6, h - 1.6, 3.6, 1.6);

    ctx.save();
    ctx.translate(-1.5, h - 7.5);
    ctx.rotate(-0.18);
    ctx.fillStyle = "#1d4ed8";
    ctx.fillRect(0, -1.8, 12.5, 3.4);
    ctx.fillStyle = "#f0c29e";
    ctx.fillRect(12, -2.6, 3.4, 4.4);
    ctx.fillStyle = "rgba(110, 214, 224, 0.78)";
    ctx.fillRect(15.5, -4.5, 2.2, 8.2);
    ctx.fillStyle = "#eef6ff";
    ctx.fillRect(17.2, -3.2, 1.6, 5.6);
    ctx.restore();

    ctx.save();
    ctx.translate(-4.2, 3.2);
    ctx.rotate(-0.56);

    ctx.fillStyle = "#2563eb";
    ctx.fillRect(-4, 5, 8, h - 10);
    ctx.fillStyle = "#f0c29e";
    ctx.fillRect(-0.5, 6, 2.5, 2.5);
    ctx.fillStyle = "#0c0e16";
    ctx.fillRect(-4, h - 7.5, 8, 1.5);

    ctx.fillStyle = "#f0c29e";
    ctx.fillRect(-3, 1, 6, 4.5);
    ctx.fillStyle = "#0c0e16";
    ctx.fillRect(1, 2.5, 1.5, 1.5);

    ctx.fillStyle = "#111827";
    ctx.fillRect(-3.5, -1.5, 7, 2.5);
    ctx.fillRect(-3, -3, 2.5, 2);
    ctx.fillRect(0.5, -3, 2.5, 2);

    ctx.fillStyle = "#6ed6e0";
    ctx.fillRect(-3.5, 0, 7, 1.5);
    ctx.fillRect(-8.5, 0 + ribbonWave, 5, 1.2);
    ctx.fillRect(-9, 1.6 - ribbonWave * 0.7, 5, 1.2);

    ctx.fillStyle = "#e83a48";
    ctx.fillRect(-5.0, 6.2, 2.6, 2.6);
    ctx.fillRect(2.0, 6.8, 2.6, 2.6);

    ctx.restore();
    return;
  }

  ctx.fillStyle = "#1d4ed8";
  if (isShoryuken) {
    ctx.fillRect(-3.5, h - 5, 3, 5);
    ctx.fillRect(1, h - 8, 3, 5);
  } else if (isAir) {
    ctx.fillRect(-3.5, h - 4, 3, 4);
    ctx.fillRect(1, h - 6, 3.5, 4);
  } else if (isIdle) {
    ctx.fillRect(-5.5, h - 4.5, 3.2, 4.5);
    ctx.fillRect(2.3, h - 4.5, 3.2, 4.5);
    ctx.fillStyle = "#f0c29e";
    ctx.fillRect(-6, h - 1.5, 3, 1.5);
    ctx.fillRect(3, h - 1.5, 3, 1.5);
  } else {
    ctx.fillRect(-3.5 + step, h - 4, 3, 4);
    ctx.fillRect(0.5 - step, h - 4, 3, 4);
  }

  ctx.save();
  ctx.translate(0, stanceBounce);

  ctx.fillStyle = "#2563eb";
  ctx.fillRect(-4, 6, 8, h - 10);
  ctx.fillStyle = "#f0c29e";
  ctx.fillRect(-0.5, 7, 2.5, 2.5);
  ctx.fillStyle = "#0c0e16";
  ctx.fillRect(-4, h - 7, 8, 1.5);

  ctx.fillStyle = "#f0c29e";
  ctx.fillRect(-3, 2, 6, 4.5);
  ctx.fillStyle = "#0c0e16";
  ctx.fillRect(1, 3.5, 1.5, 1.5);

  ctx.fillStyle = "#111827";
  ctx.fillRect(-3.5, -0.5, 7, 2.5);
  ctx.fillRect(-3, -2, 2.5, 2);
  ctx.fillRect(0.5, -2, 2.5, 2);

  const ribbonWave = Math.sin(time * 22) * 1.4;
  ctx.fillStyle = "#6ed6e0";
  ctx.fillRect(-3.5, 1, 7, 1.5);
  ctx.fillRect(-7.5, 1 + ribbonWave, 4, 1.2);
  ctx.fillRect(-8, 2.5 - ribbonWave * 0.7, 4, 1.2);

  if (isShoryuken) {
    ctx.fillStyle = "#f0c29e";
    ctx.fillRect(1.5, -4.5, 2.5, 8.5);
    ctx.fillStyle = "#e83a48";
    ctx.fillRect(1, -6.5, 3.5, 3);
  } else if (st.atk1AnimTimer > 0) {
    ctx.fillStyle = "#f0c29e";
    ctx.fillRect(2.5, 7.5, 6.5, 2.2);
    ctx.fillStyle = "#e83a48";
    ctx.fillRect(8.5, 7.0, 3.2, 3.2);
  } else if (isIdle) {
    ctx.fillStyle = "#e83a48";
    ctx.fillRect(3.2, 7.5 + stanceBounce * 0.5, 2.5, 2.5);
    ctx.fillRect(-0.5, 8.5 - stanceBounce * 0.5, 2.3, 2.3);
  }

  ctx.restore();
}

// Sneaker bianca con swoosh rosso (1-2 px)
function drawSneaker(ctx, sx, sy, sw = 5.2, sh = 2.6) {
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(sx, sy, sw, sh);
  // Swoosh rosso sul fianco
  ctx.fillStyle = "#e83a48";
  ctx.fillRect(sx + 1.0, sy + 1.0, 2.0, 0.9);
  ctx.fillRect(sx + 2.6, sy + 0.6, 0.9, 0.9);
}

function drawMiniBasketball(ctx, bx, by, r, squashX = 1, squashY = 1) {
  ctx.save();
  ctx.translate(bx, by);
  ctx.scale(squashX, squashY);

  ctx.fillStyle = "#f97316";
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#0c0e16";
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(-r + 0.3, 0);
  ctx.lineTo(r - 0.3, 0);
  ctx.moveTo(0, -r + 0.3);
  ctx.lineTo(0, r - 0.3);
  ctx.stroke();

  ctx.restore();
}

export const gygucyferAbility = {
  dimensions: { w: 14, h: 18 },

  init(player) {
    const st = ensureState(player);
    st.heldCarcasses = [];
    st.crouched = false;
  },

  onZombieCrushed(player, zombie, game) {
    player.score += 65;
    player.vy = Math.min(player.vy, -195);
    playMicroSfx(game, "hit");
    if (game?.spawnBurst) {
      game.spawnBurst(zombie.x + zombie.w / 2, zombie.y + zombie.h / 2, "#f4c24e", 10);
    }
  },

  onJump(player, game) {
    const st = ensureState(player);
    const wallSide = detectWallSide(player, game);
    const isBonus = (player.bonusTimer || 0) > 0;
    const isStar = !isBonus && (player.starTimer || 0) > 0;

    // Se è abbassato (solo cappellino e sneakers), premere Su lo rialza
    if (st.crouched && !isBonus && !isStar) {
      st.crouched = false;
      return true;
    }

    if (isStar) {
      st.shoryukenTimer = 0.48;
      playMicroSfx(game, "shoryuken");
      if (game?.spawnBurst) {
        game.spawnBurst(player.x + player.w / 2, player.y + player.h, "#6ed6e0", 8);
      }
    }

    if (!player.grounded && wallSide !== 0 && st.wallJumpCooldown <= 0) {
      const pushDir = -wallSide;
      player.vx = pushDir * 195;
      player.vy = -255;
      player.facing = pushDir;
      st.wallJumpCooldown = 0.18;
      st.wallSliding = false;
      st.flutterUsed = false;
      playMicroSfx(game, "jump");
      if (game?.spawnBurst) {
        game.spawnBurst(player.x + player.w / 2, player.y + player.h / 2, "#eef6ff", 6);
      }
      return true;
    }

    if (player.grounded) {
      st.flutterUsed = false;
      st.flutterTimer = 0;
      player.vy = isStar ? -295 : -265;
      player.grounded = false;
      playMicroSfx(game, "jump");
      return true;
    }

    if (!st.flutterUsed) {
      st.flutterUsed = true;
      st.flutterTimer = 0.22;
      player.vy = isStar ? -175 : -132;
      playMicroSfx(game, "flutter");
      if (game?.spawnBurst) {
        game.spawnBurst(player.x + player.w / 2, player.y + player.h, "#eef6ff", 6);
      }
      return true;
    }

    return true;
  },

  getGravityScale(player) {
    const st = ensureState(player);
    if (st.wallSliding) return 0.18;
    if (st.flutterTimer > 0) return 0.65;
    return 1.0;
  },

  onUpdate(player, dt, input, game) {
    const st = ensureState(player);
    ensureGameBuckets(game);

    if (st.flutterTimer > 0) st.flutterTimer = Math.max(0, st.flutterTimer - dt);
    if (st.wallJumpCooldown > 0) st.wallJumpCooldown = Math.max(0, st.wallJumpCooldown - dt);
    if (st.throwCooldown > 0) st.throwCooldown = Math.max(0, st.throwCooldown - dt);
    if (st.pickupCooldown > 0) st.pickupCooldown = Math.max(0, st.pickupCooldown - dt);
    if (st.atk1AnimTimer > 0) st.atk1AnimTimer = Math.max(0, st.atk1AnimTimer - dt);
    if (st.atk2AnimTimer > 0) st.atk2AnimTimer = Math.max(0, st.atk2AnimTimer - dt);
    if (st.karateKickTimer > 0) st.karateKickTimer = Math.max(0, st.karateKickTimer - dt);
    if (st.shoryukenTimer > 0) st.shoryukenTimer = Math.max(0, st.shoryukenTimer - dt);

    const isBonus = (player.bonusTimer || 0) > 0;
    const isStar = !isBonus && (player.starTimer || 0) > 0;

    // Toggle persistente: S (down) accovaccia in solo cappellino e sneakers, resta giù finché non premi Su (up)
    if (isBonus || isStar || !player.grounded) {
      st.crouched = false;
    } else if (input?.down) {
      st.crouched = true;
    } else if (input?.up) {
      st.crouched = false;
    }

    if ((isStar || isBonus) && st.heldBasketball) {
      dropHeldBasketball(player, st);
    }

    const targetGrow = isStar ? 1 : 0;
    st.starGrowProgress += (targetGrow - st.starGrowProgress) * Math.min(1, dt * 11);

    if (player.grounded) {
      st.flutterUsed = false;
      st.wallSliding = false;
      st.wallSlideDir = 0;
    } else {
      const wallSide = detectWallSide(player, game);
      const pushingIntoWall =
        (wallSide === 1 && input?.right) || (wallSide === -1 && input?.left);
      if (wallSide !== 0 && pushingIntoWall && player.vy > 0) {
        st.wallSliding = true;
        st.wallSlideDir = wallSide;
        player.vy = Math.min(player.vy, 36);
      } else {
        st.wallSliding = false;
        st.wallSlideDir = 0;
      }
    }

    if (Math.abs(player.vx) > 8) {
      st.walkPhase += Math.abs(player.vx) * dt * 0.24;
    }

    for (const other of game.players || []) {
      if (other === player || !other.alive) continue;
      const horizOverlap = player.x + player.w > other.x + 2 && player.x < other.x + other.w - 2;
      if (horizOverlap && player.vy >= 0 && Math.abs(player.y + player.h - other.y) <= 5) {
        player.y = other.y - player.h;
        player.vy = 0;
        player.grounded = true;
        st.flutterUsed = false;
      }
    }

    if (isStar) {
      player.invuln = Math.max(player.invuln, 0.25);
      const scaleY = 1 + (st.starGrowProgress || 1) * 0.55;
      const hitTop = player.y + player.h - player.h * scaleY - (st.shoryukenTimer > 0 ? 10 : 0);
      const hitBottom = player.y + player.h;

      const zombies = game.zombies || [];
      for (let i = zombies.length - 1; i >= 0; i--) {
        const z = zombies[i];
        if (z.emergingTimer > 0 || z.isCarcass || z.hyperspaceLaunch) continue;
        if (
          player.x - 4 < z.x + z.w &&
          player.x + player.w + 4 > z.x &&
          hitTop < z.y + z.h &&
          hitBottom > z.y
        ) {
          if (st.shoryukenTimer > 0) {
            z.hyperspaceLaunch = true;
            z.isCarcass = false;
            z.vy = -560;
            z.vx = (player.facing || 1) * 90;
            z.launchedByPlayer = player;
            player.score += 90;
            recordKill(player, z);
            playMicroSfx(game, "hit");
            if (game?.spawnBurst) {
              game.spawnBurst(z.x + z.w / 2, z.y + z.h / 2, "#6ed6e0", 10);
            }
          } else {
            player.score += 75;
            recordKill(player, z);
            detachZombieParts(z, game, 2);
            playMicroSfx(game, "hit");
            if (game?.spawnBurst) {
              game.spawnBurst(z.x + z.w / 2, z.y + z.h / 2, "#f4c24e", 9);
            }
            zombies.splice(i, 1);
          }
        }
      }

      if (st.shoryukenTimer > 0) {
        for (const other of game.players || []) {
          if (other === player || !other.alive) continue;
          if (
            player.x - 4 < other.x + other.w &&
            player.x + player.w + 4 > other.x &&
            hitTop < other.y + other.h &&
            hitBottom > other.y
          ) {
            other.grounded = false;
            other.y -= 4;
            other.vy = -580;
            other.vx = (player.facing || 1) * 110;
            other.launchedBySlot = player.slot;
            other.launchTimer = 2.4;
            playMicroSfx(game, "shove");
            if (game?.spawnBurst) {
              game.spawnBurst(other.x + other.w / 2, other.y + other.h / 2, "#6ed6e0", 10);
            }
          }
        }
      }
    }

    if (st.pickupCooldown <= 0 && st.heldCarcasses.length < 4) {
      const zombies = game.zombies || [];
      for (let i = zombies.length - 1; i >= 0; i--) {
        if (st.heldCarcasses.length >= 4) break;
        const z = zombies[i];
        const isDeadCarcass = Boolean(z.isCarcass || z.isCrushedPickup);
        if (!isDeadCarcass || z.carcassFlying) continue;
        if (
          player.x - 4 < z.x + z.w &&
          player.x + player.w + 4 > z.x &&
          player.y - 6 < z.y + z.h &&
          player.y + player.h + 4 > z.y
        ) {
          zombies.splice(i, 1);
          const carcass = makeZombieCarcass(z, 9.0);
          st.heldCarcasses.push({
            ...carcass,
            isZombie: true
          });
          st.atk1AnimTimer = 0.14;
        }
      }
    }

    if (!st.heldBasketball && !isStar && !isBonus) {
      for (const b of game.basketballs || []) {
        if (b.heldBySlot || (b.pickupGrace || 0) > 0) continue;
        if (
          player.x - 2 < b.x + b.w &&
          player.x + player.w + 2 > b.x &&
          player.y - 2 < b.y + b.h &&
          player.y + player.h + 2 > b.y
        ) {
          b.heldBySlot = player.slot;
          b.ownerSlot = player.slot;
          b.resting = false;
          st.heldBasketball = b;
          st.atk2AnimTimer = 0.14;
          break;
        }
      }
    }

    const extraH = isStar ? player.h * 0.55 : 0;
    const stackBaseY = player.y - extraH;
    for (let idx = 0; idx < st.heldCarcasses.length; idx++) {
      const c = st.heldCarcasses[idx];
      c.x = player.x + (player.w - c.w) / 2;
      c.y = stackBaseY - (idx + 1) * (c.h + 1);
      c.vx = player.vx;
      c.vy = 0;
    }

    if (st.heldBasketball) {
      const dir = player.facing || 1;
      st.heldBasketball.x = dir === 1 ? player.x + player.w - 5 : player.x - st.heldBasketball.w + 5;
      st.heldBasketball.y = player.y + player.h - st.heldBasketball.h - 2;
      st.heldBasketball.vx = 0;
      st.heldBasketball.vy = 0;
    }

    return false;
  },

  onAttack1(player, game) {
    const st = ensureState(player);
    if (st.throwCooldown > 0) return;

    const isBonus = (player.bonusTimer || 0) > 0;
    const isRyu = !isBonus && (player.starTimer || 0) > 0;

    if (isBonus) {
      st.throwCooldown = 0.2;
      spawnVinyl33(player, game, -1);
      return;
    }

    st.throwCooldown = 0.18;
    st.atk1AnimTimer = 0.24;

    if (st.heldCarcasses.length > 0) {
      const carcass = st.heldCarcasses.pop();
      if (carcass && game?.performGrabOrThrow) {
        player.grabbedEntity = carcass;
        game.performGrabOrThrow(player, { throwSpeed: 245 });
        player.grabbedEntity = null;
      }
      st.pickupCooldown = 0.35;
      playMicroSfx(game, "throw");
      return;
    }

    if (player.grabbedEntity && game?.performGrabOrThrow) {
      game.performGrabOrThrow(player, { throwSpeed: 245 });
      st.pickupCooldown = 0.35;
      playMicroSfx(game, "throw");
      return;
    }

    playMicroSfx(game, "punch");

    const dir = player.facing || 1;
    const reach = isRyu ? 28 : 24;
    const reachX = dir === 1 ? player.x + player.w : player.x - reach;

    for (const other of game.players || []) {
      if (other === player || !other.alive) continue;
      if (
        reachX < other.x + other.w &&
        reachX + reach > other.x &&
        player.y - 4 < other.y + other.h &&
        player.y + player.h + 2 > other.y
      ) {
        other.vx = dir * (isRyu ? 370 : 245);
        other.vy = isRyu ? -55 : -90;
        other.launchedBySlot = player.slot;
        other.launchTimer = isRyu ? 1.5 : 1.2;
        playMicroSfx(game, "shove");
        if (game?.spawnBurst) {
          game.spawnBurst(other.x + other.w / 2, other.y + other.h / 2, isRyu ? "#e83a48" : "#6ed6e0", 8);
        }
      }
    }

    for (const z of game.zombies || []) {
      if (z.emergingTimer > 0 || z.isCarcass || z.hyperspaceLaunch) continue;
      if (
        reachX < z.x + z.w &&
        reachX + reach > z.x &&
        player.y - 4 < z.y + z.h &&
        player.y + player.h + 2 > z.y
      ) {
        z.vx = dir * (isRyu ? 390 : 220);
        z.vy = isRyu ? -35 : -105;
        z.flyingFromKick = true;
        z.splatOnWall = isRyu;
        z.kickedByPlayer = player;
        z.stunTimer = 2.0;
        z.bouncesLeft = isRyu ? 0 : 1;
        playMicroSfx(game, "hit");
        if (game?.spawnBurst) {
          game.spawnBurst(z.x + z.w / 2, z.y + z.h / 2, isRyu ? "#e83a48" : "#f4c24e", 8);
        }
      }
    }
  },

  onAttack2Release(player, chargeRatio = 0, game) {
    const st = ensureState(player);
    ensureGameBuckets(game);

    if ((player.bonusTimer || 0) > 0) {
      spawnVinyl33(player, game, 1);
      return;
    }

    if ((player.starTimer || 0) > 0) {
      if (st.throwCooldown > 0) return;
      st.throwCooldown = 0.24;
      st.karateKickTimer = 0.34;
      playMicroSfx(game, "kick");

      const dir = player.facing || 1;
      const reach = 32;
      const reachX = dir === 1 ? player.x + player.w - 2 : player.x - reach + 2;
      const hitTop = player.y - 12;
      const hitBottom = player.y + player.h + 2;

      if (game?.spawnBurst) {
        game.spawnBurst(reachX + reach / 2, player.y + 4, "#6ed6e0", 8);
      }

      for (const other of game.players || []) {
        if (other === player || !other.alive) continue;
        if (
          reachX < other.x + other.w &&
          reachX + reach > other.x &&
          hitTop < other.y + other.h &&
          hitBottom > other.y
        ) {
          other.grounded = false;
          other.vx = dir * 310;
          other.vy = -295;
          other.launchedBySlot = player.slot;
          other.launchTimer = 1.8;
          playMicroSfx(game, "shove");
          if (game?.spawnBurst) {
            game.spawnBurst(other.x + other.w / 2, other.y + other.h / 2, "#6ed6e0", 10);
          }
        }
      }

      for (const z of game.zombies || []) {
        if (z.emergingTimer > 0 || z.isCarcass || z.hyperspaceLaunch) continue;
        if (
          reachX < z.x + z.w &&
          reachX + reach > z.x &&
          hitTop < z.y + z.h &&
          hitBottom > z.y
        ) {
          z.vx = dir * 330;
          z.vy = -245;
          z.flyingFromKick = true;
          z.splatOnWall = true;
          z.kickedByPlayer = player;
          z.stunTimer = 2.4;
          z.bouncesLeft = 0;
          playMicroSfx(game, "hit");
          if (game?.spawnBurst) {
            game.spawnBurst(z.x + z.w / 2, z.y + z.h / 2, "#6ed6e0", 9);
          }
        }
      }
      return;
    }

    if (st.heldBasketball) {
      const ball = st.heldBasketball;
      st.heldBasketball = null;
      ball.heldBySlot = null;
      ball.lastKickerSlot = player.slot;
      ball.x = player.facing === 1 ? player.x + player.w + 3 : player.x - ball.w - 3;
      ball.y = player.y + 4;
      ball.vx = player.facing * (250 + chargeRatio * 90);
      ball.vy = 95;
      ball.bounces = 0;
      ball.harmlessToPlayers = false;
      ball.resting = false;
      ball.pickupGrace = 0.35;
      ball.life = 14.0;
      st.atk2AnimTimer = 0.2;
      playMicroSfx(game, "throw");
      return;
    }

    spawnSingleBasketball(player, game, chargeRatio);
  },

  onStarActivate(player, game) {
    const st = ensureState(player);
    dropHeldBasketball(player, st);
    player.bonusTimer = 0;
    st.crouched = false;
    st.starGrowProgress = 0;
    player.starTimer = 10.0;
    player.invuln = 10.0;
    playMicroSfx(game, "starStart");
    if (game?.spawnBurst) {
      game.spawnBurst(player.x + player.w / 2, player.y + player.h / 2, "#6ed6e0", 14);
    }
  },

  onBonusActivate(player, game) {
    const st = ensureState(player);
    dropHeldBasketball(player, st);
    player.starTimer = 0;
    st.crouched = false;
    st.starGrowProgress = 0;
    st.shoryukenTimer = 0;
    st.karateKickTimer = 0;
    player.bonusTimer = 11.5;
    player.invuln = Math.max(player.invuln, 11.5);
    playMicroSfx(game, "bonusStart");
    if (game?.spawnBurst) {
      game.spawnBurst(player.x + player.w / 2, player.y + player.h / 2, "#6ed6e0", 16);
    }
  },

  onDraw(player, ctx, time) {
    const st = ensureState(player);
    const isBonus = (player.bonusTimer || 0) > 0;
    const isStar = !isBonus && (player.starTimer || 0) > 0;
    const isAir = !player.grounded;
    const isMoving = Math.abs(player.vx) > 8;
    const isCrouched = !isBonus && !isStar && !isAir && Boolean(st.crouched);

    for (const c of st.heldCarcasses) {
      drawZombie(ctx, c, time, 236, [], null, 1 / 60, 640, true);
    }

    ctx.save();
    if (isBonus && Math.sin(time * 24) < -0.55) {
      ctx.globalAlpha = 0.55;
    }

    const grow = isStar ? (st.starGrowProgress || 1) : 0;
    const scaleY = 1 + grow * 0.55;

    const baseX = Math.round(player.x);
    const baseBottomY = Math.round(player.y + player.h);
    const drawH = player.h * scaleY;
    const drawY = baseBottomY - drawH;
    const dir = player.facing || 1;

    if (isBonus) {
      const pulse = 0.35 + Math.abs(Math.sin(time * 10)) * 0.45;
      ctx.fillStyle = `rgba(110, 214, 224, ${pulse.toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(baseX + player.w / 2, drawY + drawH / 2, player.w * 0.78, drawH * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.translate(baseX + player.w / 2, drawY);
    ctx.scale(dir, scaleY);

    const w = player.w;
    const h = player.h;
    const x = -w / 2;

    if (isStar) {
      drawBlueRyu(ctx, h, st, time, isAir, isMoving);
    } else if (isCrouched) {
      // Modalità accovacciata (S): SOLO cappellino e sneakers, può camminare
      const step = isMoving ? Math.sin(st.walkPhase) * 2.2 : 0;
      const capBob = isMoving ? Math.abs(Math.sin(st.walkPhase)) * -1.0 : Math.sin(time * 4) * 0.4;

      // Sneakers bianche con swoosh rosso
      drawSneaker(ctx, x + 0.8 + step, h - 2.5, 5.2, 2.5);
      drawSneaker(ctx, x + w - 5.8 - step, h - 2.5, 5.2, 2.5);

      // Cappellino blu appoggiato direttamente sopra le sneakers
      ctx.save();
      ctx.translate(0, Math.round(capBob));
      ctx.fillStyle = "#1e40af";
      ctx.fillRect(x + 1, h - 7.8, w - 2, 4.0);
      ctx.fillStyle = "#3b82f6";
      ctx.fillRect(x + 2, h - 4.8, w + 1, 2.0);
      ctx.restore();
    } else {
      const idleWave = Math.sin(time * 3.8);
      const djBeat = Math.sin(time * 12.5);
      const djSway = Math.sin(time * 6.25);

      const upperBob = isBonus
        ? Math.abs(djBeat) * -2.2
        : isMoving && !isAir
          ? Math.abs(Math.sin(st.walkPhase)) * -1.4
          : idleWave * 1.8;

      const breathW = !isMoving && !isAir && !isBonus && idleWave > 0 ? 1 : 0;

      const step = isMoving ? Math.sin(st.walkPhase) * 2.2 : 0;
      if (isAir) {
        if ((player.vy || 0) < 0) {
          // SALTO (salita, stile Mario):
          ctx.fillStyle = "#1e3a8a";
          ctx.fillRect(x - 1, h - 5, 4, 3);
          ctx.save();
          ctx.translate(x - 2.2, h - 3.2);
          ctx.rotate(0.45);
          drawSneaker(ctx, -2.5, -1.0, 5.0, 2.5);
          ctx.restore();

          ctx.fillStyle = "#1d4ed8";
          ctx.fillRect(x + w - 5, h - 5.5, 6, 3.5);
          ctx.save();
          ctx.translate(x + w + 1.5, h - 4.8);
          ctx.rotate(-1.35);
          drawSneaker(ctx, -2.4, -1.2, 5.2, 2.6);
          ctx.restore();
        } else {
          // ATTERRAGGIO (discesa stile "jj"): bacino e gambe spinti in avanti e inclinati
          ctx.save();
          ctx.translate(2.4, h - 5.2);
          ctx.rotate(-0.28);

          ctx.fillStyle = "#1e3a8a";
          ctx.fillRect(-3.8, 0, 3.4, 4.2);
          drawSneaker(ctx, -3.9, 3.2, 5.2, 2.6);

          ctx.fillStyle = "#1d4ed8";
          ctx.fillRect(1.0, -0.2, 3.4, 4.4);
          drawSneaker(ctx, 0.9, 3.2, 5.4, 2.6);

          ctx.restore();
        }
      } else if (isBonus && !isMoving) {
        const tapL = djBeat > 0 ? -1.4 : 0;
        const tapR = djBeat < 0 ? -1.4 : 0;
        ctx.fillStyle = "#1d4ed8";
        ctx.fillRect(x + 1 + djSway * 0.8, h - 4 + tapL, 4.2, 2.6);
        ctx.fillRect(x + w - 5.8 + djSway * 0.8, h - 4 + tapR, 4.2, 2.6);
        drawSneaker(ctx, x + 0.8 + djSway * 0.8, h - 2.3 + tapL, 5.2, 2.4);
        drawSneaker(ctx, x + w - 6.0 + djSway * 0.8, h - 2.3 + tapR, 5.2, 2.4);
      } else {
        // Camminata e idle con sneakers bianche + swoosh rosso
        ctx.fillStyle = "#1e3a8a";
        ctx.fillRect(x + 1.2 + step, h - 4.2, 3.8, 2.6);
        drawSneaker(ctx, x + 0.8 + step, h - 2.4, 5.2, 2.5);

        ctx.fillStyle = "#1d4ed8";
        ctx.fillRect(x + w - 5.4 - step, h - 4.2, 3.8, 2.6);
        drawSneaker(ctx, x + w - 5.8 - step, h - 2.4, 5.2, 2.5);
      }

      const isDribbling = Boolean(st.heldBasketball && !isBonus && !isMoving && !isAir);
      const dribbleArc = isDribbling ? Math.abs(Math.sin(time * 9.5)) : 0;
      if (isDribbling) {
        const ballY = h - 3.2 - dribbleArc * 6.2;
        const onFloor = dribbleArc < 0.14;
        drawMiniBasketball(ctx, x + w + 1.5, ballY, 3.3, onFloor ? 1.18 : 1, onFloor ? 0.82 : 1);
      }

      ctx.save();
      ctx.translate(0, Math.round(upperBob));
      if (isBonus) {
        ctx.rotate(djSway * 0.14);
      }

      ctx.fillStyle = "#2563eb";
      ctx.fillRect(x + 1 - breathW * 0.5, h - 9, w - 2 + breathW, 6);
      ctx.fillStyle = "#f4c24e";
      ctx.fillRect(x + 3, h - 8, 2, 2);
      ctx.fillRect(x + w - 5, h - 8, 2, 2);

      ctx.fillStyle = player.colors.accent || "#6ed6e0";
      ctx.fillRect(x + 2, h - 12, w - 4, 3);

      ctx.fillStyle = "#f0c29e";
      ctx.fillRect(x + 2, 4, w - 4, 5);

      if (!isBonus) {
        // Occhiali da nerd con lenti trasparenti tipo 🤓 (si vede la pelle sotto)
        ctx.strokeStyle = "#0c0e16";
        ctx.lineWidth = 0.85;
        ctx.strokeRect(x + w - 8.2, 4.4, 3.2, 2.8);
        ctx.strokeRect(x + w - 4.4, 4.4, 3.2, 2.8);
        ctx.fillStyle = "#0c0e16";
        ctx.fillRect(x + w - 5.1, 5.2, 0.8, 0.8);
        ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
        ctx.fillRect(x + w - 7.8, 4.8, 2.4, 2.0);
        ctx.fillRect(x + w - 4.0, 4.8, 2.4, 2.0);
        ctx.fillStyle = "#0c0e16";
        ctx.fillRect(x + w - 6.7, 5.5, 1.0, 1.0);
        ctx.fillRect(x + w - 2.9, 5.5, 1.0, 1.0);

        // Sorriso con due dentini da nerd tipo 🤓
        ctx.fillStyle = "#0c0e16";
        ctx.fillRect(x + w - 6.2, 7.8, 4.6, 1.1);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x + w - 5.1, 7.9, 1.1, 1.3);
        ctx.fillRect(x + w - 3.6, 7.9, 1.1, 1.3);
      } else {
        ctx.fillStyle = "#0c0e16";
        ctx.fillRect(x + w - 3, 7, 3, 1.5);
      }

      ctx.fillStyle = "#1e40af";
      ctx.fillRect(x + 1, 0, w - 2, 4);
      ctx.fillStyle = "#3b82f6";
      ctx.fillRect(x + 2, 3, w + 1, 2);

      if (isBonus) {
        ctx.fillStyle = "#111827";
        ctx.fillRect(x + 2, -1.5, w - 4, 2);
        ctx.fillStyle = "#111827";
        ctx.fillRect(x + 1, 3.5, 3.5, 4.5);
        ctx.fillStyle = "#6ed6e0";
        ctx.fillRect(x + 1.8, 4.5, 1.8, 2.5);

        ctx.fillStyle = "#0c0e16";
        ctx.fillRect(x + w - 6.5, 4.8, 6, 2.4);
        ctx.fillStyle = "#6ed6e0";
        ctx.fillRect(x + w - 5, 5.2, 1.5, 1);

        ctx.fillStyle = "#f0c29e";
        ctx.fillRect(x - 1, 6, 2.5, 3);
        ctx.fillRect(x + w - 1, 8 + djBeat * 2.2, 3.5, 2.2);
      }

      if (st.heldBasketball && !isBonus) {
        if (isDribbling) {
          const handDrop = (1 - dribbleArc) * 2.4;
          ctx.fillStyle = "#f0c29e";
          ctx.fillRect(x + w - 1, h - 10 + handDrop, 3.8, 2.2);
        } else {
          drawMiniBasketball(ctx, x + w - 4.2, h - 5.5, 3.2);
          ctx.fillStyle = "#f0c29e";
          ctx.fillRect(x + w - 5.2, h - 9.2, 2.4, 4.2);
          ctx.fillRect(x + w - 3.6, h - 6.8, 2.4, 2.4);
        }
      }

      if (st.atk1AnimTimer > 0) {
        ctx.fillStyle = "#f0c29e";
        ctx.fillRect(x + w - 1, 8, 5, 2.5);
        ctx.fillRect(x + w - 1, 11, 5, 2.5);
      }

      ctx.restore();
    }

    ctx.restore();

    ctx.fillStyle = isBonus ? "#6ed6e0" : player.slot === 1 ? "#f4c24e" : "#6ed6e0";
    ctx.font = "bold 7px monospace";
    ctx.textAlign = "center";
    ctx.fillText(`P${player.slot}`, baseX + player.w / 2, isCrouched ? drawY + 6 : drawY - 3);
  }
};