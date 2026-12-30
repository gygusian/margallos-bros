import { PLAYER_VS_PLAYER_DAMAGE } from "../config/foodItems.js";
import { detachZombieParts, kickCarcass } from "../graphics/ZombieGen.js";
import { kickBasketball } from "./gygucyfer.js";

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
  if (!player.custom || player.custom.spinAngle === undefined) {
    player.custom = {
      flipped: false,
      jumpToggleCount: 0,
      spinAngle: 0,
      headbuttTimer: 0,
      kickAnimTimer: 0,
      wallBiteDir: 0,
      fastFallActive: false,
      sealWallDir: 0,
      sealWallClimb: 0,
      sealDetachTimer: 0,
      sealIgnoreWallDir: 0,
      sealLastDir: 1,
      walkPhase: 0
    };
  }
  if (player.custom.wallBiteDir === undefined) player.custom.wallBiteDir = 0;
  if (player.custom.fastFallActive === undefined) player.custom.fastFallActive = false;
  return player.custom;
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

function findTouchingWall(player, game, ignoreDir = 0) {
  const arena = game?.arena;
  if (!arena) return null;

  // Nessun blocco sui bordi esterni dello schermo: lascia passare il warp laterale
  for (const w of arena.walls || []) {
    const vertOverlap = player.y + player.h > w.y + 1 && player.y < w.y + w.h - 1;
    if (!vertOverlap) continue;

    if (ignoreDir !== 1 && player.x + player.w >= w.x - 2 && player.x + player.w <= w.x + 6) {
      return { dir: 1, top: w.y, bottom: w.y + w.h, wall: w };
    }
    if (ignoreDir !== -1 && player.x <= w.x + w.w + 2 && player.x >= w.x + w.w - 6) {
      return { dir: -1, top: w.y, bottom: w.y + w.h, wall: w };
    }
  }
  return null;
}

function findFloorOrBlockBelow(player, game) {
  if (player.y + player.h >= game.GROUND_Y - 2) {
    return game.GROUND_Y;
  }
  for (const w of game.arena?.walls || []) {
    const horizOverlap = player.x + player.w > w.x + 1 && player.x < w.x + w.w - 1;
    if (!horizOverlap) continue;
    if (Math.abs(player.y + player.h - w.y) <= 4) {
      return w.y;
    }
  }
  return null;
}

function updateSealBonusMode(player, dt, input, game) {
  const st = ensureState(player);
  const sealSpeed = 195;
  const climbSpeed = 165;

  if (st.sealDetachTimer > 0) {
    st.sealDetachTimer = Math.max(0, st.sealDetachTimer - dt);
    if (st.sealDetachTimer === 0) st.sealIgnoreWallDir = 0;
  }

  if (input.left) {
    player.facing = -1;
    st.sealLastDir = -1;
  } else if (input.right) {
    player.facing = 1;
    st.sealLastDir = 1;
  }

  const wall = st.sealDetachTimer > 0 ? null : findTouchingWall(player, game, st.sealIgnoreWallDir);
  const surfaceY = findFloorOrBlockBelow(player, game);

  if (wall) {
    if (input.up) {
      const launchDir = -wall.dir;
      player.vx = launchDir * 115;
      player.vy = -125;
      player.facing = launchDir;
      st.sealLastDir = launchDir;
      st.sealWallDir = 0;
      st.sealWallClimb = 0;
      st.sealIgnoreWallDir = wall.dir;
      st.sealDetachTimer = 0.24;
      player.grounded = false;
      playMicroSfx(game, "jump");
    } else {
      st.sealWallDir = wall.dir;
      player.vx = wall.dir * 8;

      let desiredClimb = 0;
      if ((wall.dir === 1 && input.right) || (wall.dir === -1 && input.left)) {
        desiredClimb = -1;
      } else if ((wall.dir === 1 && input.left) || (wall.dir === -1 && input.right)) {
        desiredClimb = 1;
      } else if (st.sealWallClimb !== 0 && surfaceY === null) {
        desiredClimb = st.sealWallClimb;
      }

      st.sealWallClimb = desiredClimb;
      player.vy = desiredClimb * climbSpeed;

      if (desiredClimb === -1 && player.y <= wall.top + 2) {
        const exitDir = wall.dir;
        player.y = wall.top - player.h;
        player.x += exitDir * 6;
        player.vy = 0;
        player.vx = exitDir * sealSpeed;
        player.facing = exitDir;
        st.sealLastDir = exitDir;
        st.sealWallDir = 0;
        st.sealWallClimb = 0;
        st.sealIgnoreWallDir = wall.dir;
        st.sealDetachTimer = 0.14;
        player.grounded = true;
      }

      if (desiredClimb === 1 && player.y + player.h >= wall.bottom - 2) {
        const exitDir = input.right ? 1 : input.left ? -1 : -wall.dir;
        player.y = wall.bottom - player.h;
        player.x += exitDir * 6;
        player.vy = 0;
        player.vx = exitDir * sealSpeed;
        player.facing = exitDir;
        st.sealLastDir = exitDir;
        st.sealWallDir = 0;
        st.sealWallClimb = 0;
        st.sealIgnoreWallDir = wall.dir;
        st.sealDetachTimer = 0.18;
        player.grounded = wall.bottom >= game.GROUND_Y - 2;
      }
    }
  } else {
    st.sealWallDir = 0;
    st.sealWallClimb = 0;

    if (input.left) {
      player.vx = -sealSpeed;
    } else if (input.right) {
      player.vx = sealSpeed;
    } else if (surfaceY !== null) {
      player.vx = (st.sealLastDir || player.facing || 1) * (sealSpeed * 0.55);
    } else {
      player.vx *= Math.pow(0.28, dt);
    }

    if (surfaceY !== null && player.vy >= 0) {
      player.y = surfaceY - player.h;
      player.vy = 0;
      player.grounded = true;
    } else {
      player.vy += (game.GRAVITY ?? 640) * 0.52 * dt;
    }
  }

  player.x += player.vx * dt;
  player.y += player.vy * dt;

  // Nessun clamp su x: il warp laterale in GameLoop porta Norppa dall'altro lato dello schermo
  if (player.y < 14) {
    player.y = 14;
    if (player.vy < 0) player.vy = 0;
  }
  if (player.y + player.h > game.GROUND_Y) {
    player.y = game.GROUND_Y - player.h;
    if (player.vy > 0) player.vy = 0;
    player.grounded = true;
  }

  if ((Math.abs(player.vx) > 10 || Math.abs(player.vy) > 10) && Math.random() < 0.45 && game?.spawnBurst) {
    game.spawnBurst(
      player.x + player.w / 2,
      player.y + player.h / 2,
      Math.random() > 0.5 ? "#7b52d6" : "#3b82f6",
      1
    );
  }

  const zombies = game.zombies || [];
  for (let i = zombies.length - 1; i >= 0; i--) {
    const z = zombies[i];
    if (
      player.x - 3 < z.x + z.w &&
      player.x + player.w + 3 > z.x &&
      player.y - 3 < z.y + z.h &&
      player.y + player.h + 3 > z.y
    ) {
      player.score += 75;
      recordKill(player, z);
      detachZombieParts(z, game, 2);
      playMicroSfx(game, "hit");
      if (game?.spawnBurst) {
        game.spawnBurst(z.x + z.w / 2, z.y + z.h / 2, "#7b52d6", 8);
      }
      zombies.splice(i, 1);
    }
  }

  for (const other of game.players || []) {
    if (other === player || !other.alive) continue;
    const isStandingOnOther = player.vy >= 0 && Math.abs(player.y + player.h - other.y) <= 5;
    if (
      !isStandingOnOther &&
      player.x - 2 < other.x + other.w &&
      player.x + player.w + 2 > other.x &&
      player.y - 2 < other.y + other.h &&
      player.y + player.h + 2 > other.y
    ) {
      const pushDir = st.sealWallDir !== 0 ? -st.sealWallDir : player.facing;
      other.vx = pushDir * 320;
      other.vy = -190;
      other.launchedBySlot = player.slot;
      other.launchTimer = 1.8;
      playMicroSfx(game, "shove");
      if (other.invuln <= 0) {
        other.hp = Math.max(0, other.hp - PLAYER_VS_PLAYER_DAMAGE);
        other.invuln = 0.4;
        if (other.hp <= 0) other.alive = false;
      }
      if (game?.spawnBurst) {
        game.spawnBurst(other.x + other.w / 2, other.y + other.h / 2, "#3b82f6", 10);
      }
    }
  }
}

function drawNorppaSeal(player, ctx, time) {
  const st = ensureState(player);
  const cx = Math.round(player.x + player.w / 2);
  const cy = Math.round(player.y + player.h / 2);
  const wiggle = Math.sin(time * 16) * 2.2;

  ctx.save();
  ctx.translate(cx, cy);

  if (st.sealWallDir !== 0) {
    ctx.rotate(st.sealWallClimb > 0 ? Math.PI / 2 : -Math.PI / 2);
    if (st.sealWallDir === -1) ctx.scale(1, -1);
  } else if (player.facing === -1) {
    ctx.scale(-1, 1);
  }

  ctx.fillStyle = "#3b1878";
  ctx.fillRect(-13, -2 + wiggle * 0.35, 5, 4);
  ctx.fillStyle = "#4c1d95";
  ctx.fillRect(-18, -1.5 + wiggle * 0.75, 6, 3);
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(-22, -1 + wiggle * 1.15, 5, 2);

  ctx.fillStyle = "#6d28d9";
  ctx.fillRect(-8, -4, 14, 8);
  ctx.fillStyle = "#3b82f6";
  ctx.fillRect(-6, 1, 11, 3);

  ctx.fillStyle = "#7c3aed";
  ctx.fillRect(4, -5, 6, 7);
  ctx.fillStyle = "#eef6ff";
  ctx.fillRect(8, -2, 2, 2);
  ctx.fillStyle = "#0c0e16";
  ctx.fillRect(7, -4, 1, 1);
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(-1, 2, 4, 3);

  ctx.restore();

  ctx.fillStyle = "#a855f7";
  ctx.font = "bold 7px monospace";
  ctx.textAlign = "center";
  ctx.fillText(`P${player.slot}`, cx, Math.round(player.y) - 4);
}

export const norppaKidAbility = {
  dimensions: { w: 10, h: 14 },

  init(player) {
    ensureState(player);
  },

  getSpeedMultiplier(player) {
    return (player.starTimer || 0) > 0 ? 1.38 : 1.0;
  },

  canHeadCrushZombie(player) {
    if ((player.bonusTimer || 0) > 0) return true;
    const st = ensureState(player);
    return Boolean(st.flipped);
  },

  onZombieCrushed(player, zombie, game) {
    player.score += 65;
    playMicroSfx(game, "hit");
    if ((player.bonusTimer || 0) <= 0) {
      player.vy = Math.min(player.vy, -145);
    }
    if (game?.spawnBurst) {
      game.spawnBurst(zombie.x + zombie.w / 2, zombie.y + zombie.h / 2, zombie.coreColor, 10);
    }
  },

  onJump(player, game) {
    const st = ensureState(player);

    if (player.bonusTimer > 0) {
      return true;
    }

    // Se è attaccato alla parete coi denti, il salto lo stacca spingendolo via
    if (st.wallBiteDir !== 0) {
      const pushDir = -st.wallBiteDir;
      player.vx = pushDir * 165;
      player.vy = -215;
      player.facing = pushDir;
      st.wallBiteDir = 0;
      st.flipped = false;
      st.spinAngle = 0;
      player.grounded = false;
      playMicroSfx(game, "jump");
      if (game?.spawnBurst) {
        game.spawnBurst(player.x + player.w / 2, player.y + player.h / 2, "#eef6ff", 5);
      }
      return true;
    }

    const fromGround = Boolean(player.grounded);
    const starBoost = player.starTimer > 0 ? 1.12 : 1.0;

    if (fromGround && !st.flipped) {
      st.flipped = false;
      st.spinAngle = 0;
      st.jumpToggleCount = 1;
      player.vy = -220 * starBoost;
      player.grounded = false;
    } else {
      st.flipped = !st.flipped;
      st.spinAngle = st.flipped ? Math.PI : 0;
      st.jumpToggleCount += 1;

      const fatigue = fromGround
        ? 1.0
        : Math.max(0.58, 0.85 - (st.jumpToggleCount - 2) * 0.08);
      player.vy = -220 * fatigue * starBoost;
      player.grounded = false;
    }

    playMicroSfx(game, "jump");
    if (game?.spawnBurst) {
      game.spawnBurst(player.x + player.w / 2, player.y + player.h, "#eef6ff", 4);
    }
    return true;
  },

  getGravityScale(player) {
    const st = ensureState(player);
    if (st.wallBiteDir !== 0) return 0;
    if (st.fastFallActive && !player.grounded) return 2.2;
    if (!player.grounded && st.flipped) {
      return player.starTimer > 0 ? 0.56 : 0.76;
    }
    return 1.0;
  },

  onUpdate(player, dt, input, game) {
    const st = ensureState(player);
    if (st.headbuttTimer > 0) st.headbuttTimer = Math.max(0, st.headbuttTimer - dt);
    if (st.kickAnimTimer > 0) st.kickAnimTimer = Math.max(0, st.kickAnimTimer - dt);

    const rageMult = player.starTimer > 0 ? 1.65 : 1.0;
    if (Math.abs(player.vx) > 8) {
      st.walkPhase += Math.abs(player.vx) * dt * 0.24 * rageMult;
    }

    if (player.bonusTimer > 0) {
      st.wallBiteDir = 0;
      st.fastFallActive = false;
      updateSealBonusMode(player, dt, input, game);
      return true;
    }

    st.sealWallDir = 0;
    st.sealWallClimb = 0;
    st.sealDetachTimer = 0;
    st.sealIgnoreWallDir = 0;
    st.spinAngle = st.flipped ? Math.PI : 0;

    // Presa coi denti sulla parete: tieni premuto verso la parete per restare attaccato
    const touchingWall = !player.grounded ? findTouchingWall(player, game) : null;
    const holdingTowardWall =
      touchingWall &&
      ((touchingWall.dir === 1 && input?.right) || (touchingWall.dir === -1 && input?.left));

    if (holdingTowardWall) {
      st.wallBiteDir = touchingWall.dir;
      st.fastFallActive = false;
      player.facing = touchingWall.dir;
      player.vy = 0;
      player.vx = 0;
    } else {
      st.wallBiteDir = 0;
    }

    // Discesa rapida con S (input.down) per smashare i nemici con la capoccia
    if (!player.grounded && st.wallBiteDir === 0 && input?.down) {
      st.fastFallActive = true;
      player.vy = Math.max(player.vy, 360);
      if (Math.random() < 0.65 && game?.spawnBurst) {
        game.spawnBurst(player.x + player.w / 2, player.y + 2, "#6ed6e0", 2);
      }
    } else {
      st.fastFallActive = false;
    }

    for (const other of game.players || []) {
      if (other === player || !other.alive) continue;
      const horizOverlap = player.x + player.w > other.x + 2 && player.x < other.x + other.w - 2;
      if (horizOverlap && player.vy >= 0 && Math.abs(player.y + player.h - other.y) <= 5) {
        player.y = other.y - player.h;
        player.vy = 0;
        player.grounded = true;
        st.jumpToggleCount = 0;
      }
    }

    return false;
  },

  onAttack1(player, game) {
    const st = ensureState(player);
    const rageMult = player.starTimer > 0 ? 1.25 : 1.0;
    const range = Math.round(18 * rageMult);
    const hitX = player.facing === 1 ? player.x + player.w : player.x - range;
    const hitY = player.y - 2;
    const hitH = player.h + 2;

    player.vx = player.facing * (125 * rageMult);
    st.headbuttTimer = 0.24;
    playMicroSfx(game, "headbutt");

    if (game?.spawnBurst) {
      game.spawnBurst(hitX + range / 2, player.y + 4, "#f4c24e", 6);
    }

    const zombies = game.zombies || [];
    for (let i = zombies.length - 1; i >= 0; i--) {
      const z = zombies[i];
      if (z.emergingTimer > 0) continue;
      if (hitX < z.x + z.w && hitX + range > z.x && hitY < z.y + z.h && hitY + hitH > z.y) {
        player.score += 60;
        recordKill(player, z);
        detachZombieParts(z, game, 2);
        playMicroSfx(game, "hit");
        if (game?.spawnBurst) {
          game.spawnBurst(z.x + z.w / 2, z.y + z.h / 2, z.coreColor || "#74c256", 9);
        }
        zombies.splice(i, 1);
      }
    }

    for (const other of game.players || []) {
      if (other === player || !other.alive) continue;
      if (
        hitX < other.x + other.w &&
        hitX + range > other.x &&
        hitY < other.y + other.h &&
        hitY + hitH > other.y
      ) {
        other.vx = player.facing * (140 * rageMult);
        other.vy = -75;
        other.launchedBySlot = player.slot;
        other.launchTimer = 1.0;
        playMicroSfx(game, "shove");
        if (other.invuln <= 0) {
          other.hp = Math.max(0, other.hp - PLAYER_VS_PLAYER_DAMAGE);
          other.invuln = 0.35;
          game.spawnBurst(other.x + other.w / 2, other.y + other.h / 2, "#e83a48", 6);
          if (other.hp <= 0) other.alive = false;
        }
      }
    }
  },

  onAttack2Release(player, chargeRatio = 0, game) {
    const st = ensureState(player);
    const rageMult = player.starTimer > 0 ? 1.25 : 1.0;
    const power = (1.0 + Math.min(1, chargeRatio) * 0.55) * rageMult;
    const range = 22;
    const hitX = player.facing === 1 ? player.x + player.w - 2 : player.x - range + 2;
    const hitY = player.y - 2;
    const hitH = player.h + 6;

    st.kickAnimTimer = 0.24;
    playMicroSfx(game, "kick");

    if (game?.spawnBurst) {
      game.spawnBurst(hitX + range / 2, player.y + player.h - 2, "#6ed6e0", 8);
    }

    // Calcia la palla da basket di Gygucyfer
    for (const b of game.basketballs || []) {
      if (b.heldBySlot) continue;
      if (hitX < b.x + b.w && hitX + range > b.x && hitY < b.y + b.h && hitY + hitH > b.y) {
        kickBasketball(b, player, chargeRatio);
        playMicroSfx(game, "hit");
        if (game?.spawnBurst) {
          game.spawnBurst(b.x + b.w / 2, b.y + b.h / 2, "#f97316", 9);
        }
      }
    }

    for (const z of game.zombies || []) {
      if (!z.isCarcass) continue;
      if (hitX < z.x + z.w && hitX + range > z.x && hitY < z.y + z.h && hitY + hitH > z.y) {
        kickCarcass(z, player, chargeRatio, rageMult);
        playMicroSfx(game, "hit");
        if (game?.spawnBurst) {
          game.spawnBurst(z.x + z.w / 2, z.y + z.h / 2, "#6ed6e0", 8);
        }
      }
    }

    for (const z of game.zombies || []) {
      if (z.isCarcass || z.emergingTimer > 0) continue;
      if (hitX < z.x + z.w && hitX + range > z.x && hitY < z.y + z.h && hitY + hitH > z.y) {
        z.vx = player.facing * (285 * power);
        z.vy = -(165 * power);
        z.flyingFromKick = true;
        z.kickedByPlayer = player;
        z.stunTimer = 2.8;
        z.bouncesLeft = 2;
        z.flipped90 = false;
        detachZombieParts(z, game, 1);
        playMicroSfx(game, "hit");
        game.spawnBurst(z.x + z.w / 2, z.y + z.h / 2, "#eef6ff", 8);
      }
    }

    for (const other of game.players || []) {
      if (other === player || !other.alive) continue;
      if (
        hitX < other.x + other.w &&
        hitX + range > other.x &&
        hitY < other.y + other.h &&
        hitY + hitH > other.y
      ) {
        other.vx = player.facing * (260 * power);
        other.vy = -(145 * power);
        other.launchedBySlot = player.slot;
        other.launchTimer = 1.6;
        playMicroSfx(game, "shove");
        if (other.invuln <= 0) {
          other.hp = Math.max(0, other.hp - PLAYER_VS_PLAYER_DAMAGE);
          other.invuln = 0.35;
          if (other.hp <= 0) other.alive = false;
        }
        game.spawnBurst(other.x + other.w / 2, other.y + other.h / 2, "#f4c24e", 8);
      }
    }
  },

  onStarActivate(player, game) {
    player.starTimer = 9.5;
    player.invuln = 9.5;
    playMicroSfx(game, "starStart");
    if (game?.spawnBurst) {
      game.spawnBurst(player.x + player.w / 2, player.y + player.h / 2, "#e83a48", 12);
    }
  },

  onBonusActivate(player, game) {
    const st = ensureState(player);
    player.bonusTimer = 11.5;
    player.invuln = Math.max(player.invuln, 11.5);
    st.wallBiteDir = 0;
    st.fastFallActive = false;
    st.sealWallDir = 0;
    st.sealWallClimb = 0;
    st.sealDetachTimer = 0;
    st.sealIgnoreWallDir = 0;
    playMicroSfx(game, "bonusStart");
    if (game?.spawnBurst) {
      game.spawnBurst(player.x + player.w / 2, player.y + player.h / 2, "#7b52d6", 16);
      game.spawnBurst(player.x + player.w / 2, player.y + player.h / 2, "#3b82f6", 12);
    }
  },

  onDraw(player, ctx, time) {
    if (player.bonusTimer > 0) {
      drawNorppaSeal(player, ctx, time);
      return;
    }

    const st = ensureState(player);
    const cx = Math.round(player.x + player.w / 2);
    const cy = Math.round(player.y + player.h / 2);
    const isStarRage = player.starTimer > 0;
    const isBiting = st.wallBiteDir !== 0;
    const isMoving = !isBiting && (Math.abs(player.vx) > 8 || isStarRage);

    const idleWave = Math.sin(time * 3.8);
    const headBob = isBiting
      ? 0
      : isMoving
        ? Math.abs(Math.sin(st.walkPhase)) * -1.4
        : idleWave * 1.8;
    const breathW = isMoving || isBiting ? 0 : idleWave > 0 ? 2 : 0;

    const swingFreq = isStarRage ? st.walkPhase * 1.7 + time * 14 : st.walkPhase;
    const swing = isMoving ? Math.sin(swingFreq) : 0;
    const leg1X = Math.round(-3 + swing * 2.4);
    const leg2X = Math.round(1 - swing * 2.4);
    const leg1Y = isMoving && swing > 0 ? 3.5 : 5;
    const leg2Y = isMoving && swing < 0 ? 3.5 : 5;

    ctx.save();
    ctx.translate(cx, cy);

    if (player.chargingAtk2) {
      const ratio = Math.min(1, player.atk2ChargeTime / 0.65);
      ctx.fillStyle = "#6ed6e0";
      ctx.fillRect(-5, 9, Math.round(10 * ratio), 2);
    }

    // Scia molto più accentuata quando scende veloce con S
    if (st.fastFallActive && !player.grounded) {
      ctx.fillStyle = "rgba(110, 214, 224, 0.35)";
      ctx.fillRect(-7, -28, 14, 24);
      ctx.fillStyle = "rgba(110, 214, 224, 0.65)";
      ctx.fillRect(-5, -22, 10, 18);
      ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
      ctx.fillRect(-6, -18, 2, 12);
      ctx.fillRect(4, -20, 2, 14);
      ctx.fillRect(-1, -24, 2, 14);
    }

    if (!isBiting && st.spinAngle) {
      ctx.rotate(st.spinAngle);
    }

    ctx.fillStyle = player.colors.accent;
    ctx.fillRect(-3 - Math.floor(breathW / 2), 2, 6 + breathW, 3);

    ctx.fillStyle = isStarRage ? "#e83a48" : player.colors.primary;
    if (isBiting) {
      // Piedini rannicchiati appoggiati contro la parete
      ctx.fillRect(st.wallBiteDir > 0 ? 2 : -4, 4, 2, 2);
      ctx.fillRect(st.wallBiteDir > 0 ? 0 : -2, 5, 2, 2);
    } else if (st.kickAnimTimer > 0) {
      ctx.fillRect(-2, 5, 2, 2);
      ctx.fillRect(player.facing > 0 ? 2 : -5, 3, 4, 2);
    } else {
      ctx.fillRect(leg1X, leg1Y, 2, 2);
      ctx.fillRect(leg2X, leg2Y, 2, 2);
    }

    ctx.save();
    ctx.translate(0, Math.round(headBob));
    if (isBiting) {
      ctx.translate(st.wallBiteDir * 1.5, -0.5);
      ctx.rotate(st.wallBiteDir * 0.2);
    } else if (isStarRage) {
      ctx.rotate(Math.sin(time * 22) * 0.32);
    }
    if (!isBiting && st.headbuttTimer > 0) {
      ctx.translate(player.facing * 2.5, 0.5);
      ctx.rotate(player.facing * 0.42);
    }

    const headW = isStarRage ? 13 : 10;
    const headH = isStarRage ? 11 : 9;
    ctx.fillStyle = isStarRage ? "#e83a48" : player.colors.primary;
    ctx.fillRect(-headW / 2, -7 - (isStarRage ? 2 : 0), headW, headH);

    // Bocca gigante coi denti stile Bonk (doppio dei denti) quando è attaccato alla parete
    if (isBiting) {
      const mouthW = 7.5;
      const mouthH = 5.6;
      const mouthX = st.wallBiteDir > 0 ? headW / 2 - 5.5 : -headW / 2 - 2.0;
      const mouthY = -2.2 - (isStarRage ? 1 : 0);

      // Interno bocca
      ctx.fillStyle = "#0c0e16";
      ctx.fillRect(mouthX, mouthY, mouthW, mouthH);

      // 4 denti superiori
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(mouthX + 0.5, mouthY, 1.1, 1.5);
      ctx.fillRect(mouthX + 2.3, mouthY, 1.1, 1.6);
      ctx.fillRect(mouthX + 4.1, mouthY, 1.1, 1.6);
      ctx.fillRect(mouthX + 5.9, mouthY, 1.1, 1.4);

      // 4 denti inferiori leggermente sfalsati
      ctx.fillRect(mouthX + 1.0, mouthY + mouthH - 1.5, 1.1, 1.5);
      ctx.fillRect(mouthX + 2.8, mouthY + mouthH - 1.6, 1.1, 1.6);
      ctx.fillRect(mouthX + 4.6, mouthY + mouthH - 1.6, 1.1, 1.6);
      ctx.fillRect(mouthX + 6.2, mouthY + mouthH - 1.4, 1.0, 1.4);
    }

    ctx.fillStyle = "#0c0e16";
    const eyeShift = player.facing === 1 ? 1.5 : -1.5;
    const eyeY = isStarRage ? -4.5 : isBiting ? -4.5 : -3;
    ctx.fillRect(-2 + eyeShift, eyeY, 1.5, 2);
    ctx.fillRect(1 + eyeShift, eyeY, 1.5, 2);
    ctx.restore();

    ctx.restore();

    ctx.fillStyle = isStarRage ? "#e83a48" : player.slot === 1 ? "#f4c24e" : "#6ed6e0";
    ctx.font = "bold 7px monospace";
    ctx.textAlign = "center";
    ctx.fillText(`P${player.slot}`, cx, Math.round(player.y) - 4);
  }
};