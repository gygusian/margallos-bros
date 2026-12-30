const NORMAL_W = 8;
const NORMAL_H = 56;
const CHICKEN_W = 14;
const CHICKEN_H = 16;

const WALK_SPEED = 55;     // ~metà di Norppa/Gyg
const CHICKEN_SPEED = 205; // velocissimo in forma gallina (Stella Blu)
const LOW_JUMP_VY = -125;  // solo un saltino di pochi pixel in forma normale

const TOP_WALL_LEAN = 1.42; // ~81° (quasi 90°) quando arriva in cima al muro
const SLEEP_IDLE_SECONDS = 15.0;

function updateSwordfish(player, dt, gameCtx) {
  const sf = player.custom.swordfish;
  if (!sf) return;

  sf.x += sf.vx * dt;
  sf.y += sf.vy * dt;

  // Uscito dallo schermo: ora può lanciarne un altro
  if (sf.x + sf.w < -20 || sf.x > gameCtx.W + 20 || sf.y + sf.h < -24 || sf.y > gameCtx.H + 24) {
    player.custom.swordfish = null;
    return;
  }

  // Collisione con gli slug: 1 kill e il pesce spada sparisce
  for (let i = gameCtx.zombies.length - 1; i >= 0; i--) {
    const z = gameCtx.zombies[i];
    if (z.emergingTimer > 0 || z.hyperspaceLaunch) continue;
    if (
      sf.x < z.x + z.w &&
      sf.x + sf.w > z.x &&
      sf.y < z.y + z.h &&
      sf.y + sf.h > z.y
    ) {
      player.score += 80;
      gameCtx.sfx?.hit?.();
      gameCtx.spawnBurst(z.x + z.w / 2, z.y + z.h / 2, "#6ed6e0", 10);
      gameCtx.zombies.splice(i, 1);
      player.custom.swordfish = null;
      return;
    }
  }

  // Deviazione in diagonale alto da parte di altri player se lo calciano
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
  } else {
    c.idleTimer = (c.idleTimer || 0) + dt;
    if (c.idleTimer >= SLEEP_IDLE_SECONDS) {
      c.sleeping = true;
    }
  }

  if (!c.sleeping) {
    c.sleepPushVx = (c.sleepPushVx || 0) * 0.5;
    if (Math.abs(c.sleepPushVx) < 1) c.sleepPushVx = 0;
    return;
  }

  // Gli slug non possono fargli nulla mentre dorme
  player.invuln = Math.max(player.invuln || 0, 0.25);

  // Gli altri player possono spostarlo a calci e testate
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

  // Applica scivolamento/spostamento sul pavimento entro i bordi dell'arena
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
      tpIndex: 0,
      onWall: false,
      climbPhase: 0,
      climbLean: 0,
      idleTimer: 0,
      sleeping: false,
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
    gameCtx.sfx?.bonusStart?.();
    gameCtx.spawnBurst(player.x + player.w / 2, player.y + player.h / 2, "#f8fafc", 10);
  },

  onJump(player, gameCtx) {
    player.custom.sleeping = false;
    player.custom.idleTimer = 0;

    if ((player.bonusTimer || 0) > 0) {
      player.vy = -210;
      player.grounded = false;
      gameCtx.sfx?.flutter?.();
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

    // Stella Gialla: teletrasporto in posizione perfetta per la beccata a 120°
    if ((player.starTimer || 0) > 0) {
      const targets = [
        ...gameCtx.zombies.filter((z) => !z.isCarcass && !z.hyperspaceLaunch),
        ...gameCtx.players.filter((p) => p !== player && p.alive)
      ];
      if (targets.length === 0) return;

      const idx = player.custom.tpIndex % targets.length;
      player.custom.tpIndex = (idx + 1) % targets.length;
      const t = targets[idx];

      gameCtx.spawnBurst(player.x + player.w / 2, player.y + player.h / 2, "#f4c24e", 6);

      const peckOffset = 20;
      const targetCenterX = t.x + (t.w || 14) / 2;
      let faceDir = player.facing || 1;
      let desiredX = targetCenterX - faceDir * peckOffset - player.w / 2;

      if (desiredX < 18 || desiredX > gameCtx.W - player.w - 18) {
        faceDir = -faceDir;
        desiredX = targetCenterX - faceDir * peckOffset - player.w / 2;
      }

      player.x = Math.max(16, Math.min(gameCtx.W - player.w - 16, desiredX));
      player.y = Math.min(gameCtx.GROUND_Y - player.h, t.y + (t.h || 14) - player.h);
      player.facing = faceDir;
      player.vx = 0;
      player.vy = 0;
      gameCtx.sfx?.warp?.();
      gameCtx.spawnBurst(player.x + player.w / 2, player.y + player.h / 2, "#ffe66d", 8);
      return;
    }

    // Normale: sberlone che rende carcasse gli slug e scaraventa l'altro player in orizzontale
    player.custom.slapTimer = 0.24;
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

    // Stella Gialla: beccata inclinando solo il busto di 120° (letale sugli slug, hitbox ampia sull'arco)
    if ((player.starTimer || 0) > 0) {
      player.custom.peckTimer = 0.28;
      gameCtx.sfx?.headbutt?.();

      const reach = 56;
      const centerX = player.x + player.w / 2;
      const hitX = player.facing === 1 ? centerX - 10 : centerX - reach + 10;
      const hitY = player.y - 6;
      const hitH = player.h + 18;

      for (let i = gameCtx.zombies.length - 1; i >= 0; i--) {
        const z = gameCtx.zombies[i];
        if (z.hyperspaceLaunch) continue;
        if (hitX < z.x + z.w && hitX + reach > z.x && hitY < z.y + z.h && hitY + hitH > z.y) {
          player.score += 90;
          gameCtx.sfx?.hit?.();
          gameCtx.spawnBurst(z.x + z.w / 2, z.y + z.h / 2, "#f4c24e", 12);
          gameCtx.zombies.splice(i, 1);
        }
      }

      for (const other of gameCtx.players) {
        if (other === player || !other.alive) continue;
        if (hitX < other.x + other.w && hitX + reach > other.x && hitY < other.y + other.h && hitY + hitH > other.y) {
          other.vx = player.facing * 110;
          other.vy = -55;
          if (other.invuln <= 0) {
            other.hp = Math.max(1, other.hp - 4);
            other.invuln = 0.35;
          }
          gameCtx.spawnBurst(other.x + other.w / 2, other.y + other.h / 2, "#ffe66d", 6);
        }
      }
      return;
    }

    // Normale: lancia un pesce spada grande in orizzontale (1 attivo alla volta)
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
    gameCtx.sfx?.throw?.();
  },

  onUpdate(player, dt, input, gameCtx) {
    if (player.custom.slapTimer > 0) player.custom.slapTimer = Math.max(0, player.custom.slapTimer - dt);
    if (player.custom.peckTimer > 0) player.custom.peckTimer = Math.max(0, player.custom.peckTimer - dt);

    const isChicken = (player.bonusTimer || 0) > 0;

    if (isChicken && !player.custom.wasChicken) {
      player.y += player.h - CHICKEN_H;
      player.w = CHICKEN_W;
      player.h = CHICKEN_H;
      player.custom.wasChicken = true;
    } else if (!isChicken && player.custom.wasChicken) {
      player.y -= NORMAL_H - player.h;
      player.w = NORMAL_W;
      player.h = NORMAL_H;
      player.custom.wasChicken = false;
    }

    const speed = isChicken ? CHICKEN_SPEED : WALK_SPEED;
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
    const isIdle = !isChicken && !player.custom.onWall && player.grounded && Math.abs(player.vx || 0) < 2;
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
        if (player.x < z.x + z.w && player.x + player.w > z.x && player.y < z.y + z.h && player.y + player.h > z.y) {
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
          gameCtx.spawnBurst(z.x + z.w / 2, z.y + z.h / 2, "#f8fafc", 6);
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
    const isIdle = Math.abs(player.vx || 0) < 2 && player.grounded && !isClimbing && !isSleeping;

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

    // 3. Forma Stella Blu: gallina compatta senza aura (lascia piume)
    if (isChicken) {
      ctx.save();
      ctx.translate(x + player.w / 2, y + player.h / 2);
      ctx.scale(f, 1);
      const bob = Math.sin(time * 22) * 1.4;
      ctx.translate(0, bob);

      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(-6, -4, 12, 9);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(-3, -1, 5, 4);
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(-8, -6, 3, 4);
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

    // 4. Forma sdraiata a dormire (dopo 15s in idle)
    if (isSleeping) {
      const w = player.w;
      const bodyLen = 44;
      const floorY = y + player.h;

      ctx.save();
      ctx.translate(x + w / 2, floorY);
      ctx.scale(f, 1);

      // Gambe distese a terra
      ctx.fillStyle = "#f1c29b";
      ctx.fillRect(-bodyLen / 2, -4, 18, 2);
      ctx.fillStyle = "#e3ae85";
      ctx.fillRect(-bodyLen / 2, -2, 18, 2);

      // Slip bianco minimal
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-6, -6, 7, 5);
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(-6, -6, 7, 1);

      // Torso sdraiato
      ctx.fillStyle = "#f1c29b";
      ctx.fillRect(1, -6, 15, 5);

      // Testa + capelli grigi + occhiali
      ctx.fillStyle = "#f1c29b";
      ctx.fillRect(16, -7, 8, 6);
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(16, -8, 8, 2);
      ctx.fillStyle = "#6b3e26";
      ctx.fillRect(19, -5, 4, 2);

      ctx.restore();
      drawSleepZzz(ctx, x + w / 2 + f * 12, floorY - 10, time);
      return;
    }

    // 5. Forma Normale / Stella Gialla (gambe fisse fino al bacino, busto inclinabile)
    ctx.save();
    const pivotX = x + player.w / 2;
    const pivotY = y + player.h;
    ctx.translate(pivotX, pivotY);
    ctx.scale(f, 1);

    const w = player.w;
    const left = -w / 2;
    const waistY = -28;

    // --- GAMBE + SLIP MINIMAL ---
    if (isClimbing) {
      const phase = player.custom.climbPhase || 0;
      const liftBack = (Math.sin(phase) + 1) * 0.5;
      const liftFront = (Math.sin(phase + Math.PI) + 1) * 0.5;
      drawProfileClimbLeg(ctx, -1, waistY + 6, liftBack, "#d69e74");
      drawProfileClimbLeg(ctx, 1, waistY + 6, liftFront, "#f1c29b");
    } else {
      const walkSwing = isIdle ? 0 : Math.sin(time * 10) * 2;
      ctx.fillStyle = "#f1c29b";
      ctx.fillRect(left + 1, waistY + 6, 2, 22 + walkSwing * 0.3);
      ctx.fillRect(left + 5, waistY + 6, 2, 22 - walkSwing * 0.3);
    }

    // Slip bianco minimal (elastico sottile + triangolino centrale)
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
      ctx.rotate((120 * Math.PI) / 180);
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