// Generatore procedurale di creature aberranti (stile metaball 2-passaggi, 60 FPS):
// - Carcasse persistenti con gravità, afflosciamento e calcio-proiettile
// - Tentacoli ridotti, asimmetrici e più slimy (con collo fuso)
// - Branchie/baffi meno rigidi e limitati ai wriggler
// - Stalker più frequente in alto con zampe articolate pendenti
// - AI roles: approach, flee, patrol, stalker + quote differenziate

const MICRO_PALETTES = [
  { name: "swamp",   dark: "#163828", mid: "#2c764a", light: "#74c256", rim: "#6ed6e0", eye: "#eef6ff" },
  { name: "abyss",   dark: "#0f2438", mid: "#2e70a8", light: "#6ed6e0", rim: "#eef6ff", eye: "#f4c24e" },
  { name: "rot",     dark: "#2d1911", mid: "#70422a", light: "#8c5636", rim: "#f4c24e", eye: "#eef6ff" },
  { name: "ecto",    dark: "#14373a", mid: "#2c764a", light: "#6ed6e0", rim: "#e83a48", eye: "#eef6ff" },
  { name: "axomint", dark: "#1b3342", mid: "#3b8c7a", light: "#8ce0b8", rim: "#f4c24e", eye: "#0c0e16" }
];

const CRAWLER_TYPES = ["blobColossus", "arachnidOcto", "axolotlWriggler"];
const SPAWN_MODES = ["right", "left", "floorHand", "skyDrop"];
const OUTLINE_PX = 2;

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function safeNum(v, fallback = 0) {
  return Number.isFinite(v) ? v : fallback;
}

function createFilament(anchorIndex, side, dirX, dirY, length, segs, width, color, phase, sliminess = 0.7) {
  return { anchorIndex, side, dirX, dirY, length, segs, width, color, phase, sliminess };
}

function buildSlimyFilamentPoints(anchorX, anchorY, dirX, dirY, length, segs, time, phase, isFlipped, sliminess = 0.7) {
  const ax = safeNum(anchorX, 0);
  const ay = safeNum(anchorY, 0);
  const pts = [{ x: ax, y: ay }];
  let x = ax;
  let y = ay;
  const step = Math.max(0.6, safeNum(length, 10)) / Math.max(1, segs);

  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const droop = t * t * (1.8 * sliminess);
    const wave =
      Math.sin(time * 3.1 + phase + t * 2.4) * (0.7 + t * 1.9) +
      Math.sin(time * 6.7 + phase * 1.7 + t * 5.1) * 0.45 * sliminess;

    const nx = x + dirX * step + (isFlipped ? wave * 0.35 : -dirY * wave * 0.18);
    const ny = isFlipped
      ? y - Math.abs(dirY || 0.7) * step + wave * 0.25
      : y + dirY * step + droop * 0.45 + wave * 0.22;

    pts.push({ x: safeNum(nx, x), y: safeNum(ny, y) });
    x = pts[i].x;
    y = pts[i].y;
  }
  return pts;
}

function drawSlimyPass(ctx, pts, baseWidth, tipWidth, extraWidth, color) {
  if (!pts || pts.length < 2) return;
  ctx.strokeStyle = color;
  for (let i = 0; i < pts.length - 1; i++) {
    const t = i / (pts.length - 1);
    const belly = Math.sin(t * Math.PI) * 0.22;
    const w = (baseWidth * (1 - t * 0.78) + tipWidth * t + belly * baseWidth) + extraWidth;
    ctx.lineWidth = Math.max(1.1, w);
    ctx.beginPath();
    ctx.moveTo(pts[i].x, pts[i].y);
    ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
    ctx.stroke();
  }
}

function solveTwoBoneJoint(ax, ay, fx, fy, len1, len2, bendDir) {
  const dx = fx - ax;
  const dy = fy - ay;
  const maxReach = Math.max(2, len1 + len2 - 0.5);
  const dist = clamp(Math.hypot(dx, dy) || 0.001, 1, maxReach);

  const cosA = clamp((len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist), -1, 1);
  const angleOffset = Math.acos(cosA) * bendDir;
  const baseAngle = Math.atan2(dy, dx);
  const jointAngle = baseAngle + angleOffset;

  return {
    jx: ax + Math.cos(jointAngle) * len1,
    jy: ay + Math.sin(jointAngle) * len1
  };
}

function cloneCarcassSnapshot(zombie) {
  return {
    creatureType: zombie.creatureType,
    aiRole: zombie.aiRole,
    palette: zombie.palette,
    edgeCrispness: zombie.edgeCrispness,
    scale: zombie.scale,
    coreW: zombie.coreW,
    coreH: zombie.coreH,
    w: zombie.w,
    h: zombie.h,
    bodyColor: zombie.bodyColor,
    coreColor: zombie.coreColor,
    accentColor: zombie.accentColor,
    physCircles: (zombie.physCircles || []).map((c) => ({ ...c })),
    limbs: (zombie.limbs || []).map((l) => ({ ...l })),
    filaments: (zombie.filaments || []).map((f) => ({ ...f })),
    gills: (zombie.gills || []).map((g) => ({ ...g })),
    detachedParts: []
  };
}

function buildCreatureRig(type, pal, scale) {
  const physCircles = [];
  const limbs = [];
  const filaments = [];
  const gills = [];

  if (type === "blobColossus") {
    physCircles.push(
      { r: 6.4 * scale, restDist: 0, isCore: true },
      { r: 9.8 * scale, restDist: 6.2 * scale },
      { r: 7.2 * scale, restDist: 8.0 * scale }
    );
    filaments.push(
      createFilament(1, -0.6, -0.4, 0.85, 11 * scale, 3, 6.2 * scale, pal.mid, 0.3, 0.85),
      createFilament(2, 0.5, 0.35, 0.9, 9 * scale, 3, 5.2 * scale, pal.light, 2.1, 0.75)
    );
  } else if (type === "arachnidOcto") {
    physCircles.push(
      { r: 5.8 * scale, restDist: 0, isCore: true },
      { r: 6.6 * scale, restDist: 5.8 * scale }
    );
    filaments.push(
      createFilament(0, -1, -0.88, 0.42, 16 * scale, 4, 4.4 * scale, pal.light, 0.6, 0.9),
      createFilament(1, 1, 0.75, 0.62, 13 * scale, 4, 3.8 * scale, pal.mid, 2.7, 0.8)
    );
  } else if (type === "axolotlWriggler") {
    physCircles.push(
      { r: 5.3 * scale, restDist: 0, isCore: true },
      { r: 4.8 * scale, restDist: 7.8 * scale },
      { r: 4.0 * scale, restDist: 7.2 * scale }
    );
    gills.push(
      { side: -1, offsetY: -2, len: 4.2 * scale, tilt: -0.35, color: pal.rim },
      { side: 1, offsetY: 1, len: 3.4 * scale, tilt: 0.45, color: pal.rim }
    );
    filaments.push(
      createFilament(physCircles.length - 1, 0, -0.85, 0.35, 17 * scale, 4, 4.6 * scale, pal.mid, 1.1, 0.75)
    );
  } else {
    physCircles.push(
      { r: 6.0 * scale, restDist: 0, isCore: true },
      { r: 5.4 * scale, restDist: 6.8 * scale }
    );
    limbs.push(
      {
        anchorIndex: 0,
        side: -1,
        reach: 26,
        len1: 24,
        len2: 26,
        bendDir: -1,
        stepTimer: 0.4,
        color: pal.mid,
        phase: 0.2
      },
      {
        anchorIndex: 1,
        side: 1,
        reach: 28,
        len1: 25,
        len2: 27,
        bendDir: 1,
        stepTimer: 0.6,
        color: pal.light,
        phase: 2.2
      }
    );
    filaments.push(
      createFilament(1, 0, 0.15, 0.92, 13, 3, 3.8, pal.light, 1.4, 0.85)
    );
  }

  return { physCircles, limbs, filaments, gills };
}

function evolveCreature(z, game, time) {
  if (z.evolutionCount >= z.maxEvolutions) return;
  z.evolutionCount += 1;

  const pal = z.palette;
  const lastIdx = z.physCircles.length - 1;
  const prev = z.physCircles[lastIdx];
  const distScale = 0.65 + Math.random() * 0.65;
  const newR = clamp(prev.r * (0.76 + Math.random() * 0.24), 3.4, 11.2);

  z.physCircles.push({
    x: safeNum(prev.x, z.x + z.coreW / 2),
    y: safeNum(prev.y, z.y + z.coreH / 2),
    r: newR,
    restDist: (5.8 + Math.random() * 5.2) * distScale
  });

  if (z.filaments.length < 4 && Math.random() < 0.65) {
    const side = Math.random() > 0.5 ? 1 : -1;
    z.filaments.push(
      createFilament(
        z.physCircles.length - 1,
        side,
        side * (0.4 + Math.random() * 0.45),
        0.5 + Math.random() * 0.45,
        10 + Math.random() * 8,
        3,
        3.6 + Math.random() * 2.0,
        Math.random() > 0.5 ? pal.light : pal.mid,
        time + z.evolutionCount,
        0.85
      )
    );
  }

  if (game?.spawnBurst) {
    game.spawnBurst(prev.x, prev.y, pal.light, 5);
  }
}

function updatePhysicsCircles(z, dt, gravity, groundY, platforms, arena, time) {
  const circles = z.physCircles;
  if (!circles || circles.length < 2) return;

  const c0 = circles[0];
  c0.x = safeNum(z.x, 0) + z.coreW / 2;
  c0.y = safeNum(z.y, 0) + z.coreH / 2;

  const isFlipped = z.isCrushedPickup || z.isCarcass || z.flipped90;
  const isEvolving = (z.evolvingWindupTimer || 0) > 0;
  const dirSign = Math.sign(z.vx || -1);
  const damp = Math.pow(0.08, dt);

  for (let i = 1; i < circles.length; i++) {
    const prev = circles[i - 1];
    const curr = circles[i];

    if (!Number.isFinite(curr.x) || !Number.isFinite(curr.y)) {
      curr.x = prev.x - dirSign * curr.restDist;
      curr.y = prev.y + 4;
    }

    let angle;
    if (isFlipped) {
      angle = -Math.PI / 2 + Math.sin(time * 7 + z.bobPhase + i) * 0.16;
    } else if (isEvolving) {
      angle = Math.PI * 0.5 + Math.sin(time * 18 + i * 1.7) * 0.6;
    } else if (z.creatureType === "axolotlWriggler") {
      angle = Math.PI - (dirSign > 0 ? 0 : Math.PI) + Math.sin(time * 4.6 + z.bobPhase + i * 0.85) * 0.35;
    } else if (z.creatureType === "blobColossus") {
      angle = Math.PI * 0.5 + (i % 2 === 0 ? -0.45 : 0.45) + Math.sin(time * 3.0 + i) * 0.15;
    } else {
      angle = Math.PI * 0.5 - dirSign * 0.35 + Math.sin(time * 4.0 + z.bobPhase + i) * 0.18;
    }

    const tx = prev.x + Math.cos(angle) * curr.restDist;
    const ty = prev.y + Math.sin(angle) * curr.restDist;

    curr.vx = safeNum(curr.vx, 0) + (tx - curr.x) * 24 * dt;
    curr.vy = safeNum(curr.vy, 0) + (ty - curr.y) * 24 * dt;
    if (!isFlipped && z.creatureType !== "axolotlWriggler" && z.aiRole !== "stalker") {
      curr.vy += gravity * 0.15 * dt;
    }
    curr.vx *= damp;
    curr.vy *= damp;
    curr.x += curr.vx * dt;
    curr.y += curr.vy * dt;

    const dx = curr.x - prev.x;
    const dy = curr.y - prev.y;
    const dist = Math.hypot(dx, dy) || 0.001;
    const minD = curr.restDist * 0.62;
    const maxD = curr.restDist * 1.32;
    if (dist > maxD) {
      curr.x = prev.x + (dx / dist) * maxD;
      curr.y = prev.y + (dy / dist) * maxD;
    } else if (dist < minD) {
      curr.x = prev.x + (dx / dist) * minD;
      curr.y = prev.y + (dy / dist) * minD;
    }

    if (!isFlipped && z.aiRole !== "stalker" && curr.y + curr.r > groundY) {
      curr.y = groundY - curr.r;
      curr.vy = 0;
    }
  }

  for (const limb of z.limbs || []) {
    const anchor = circles[Math.min(limb.anchorIndex || 0, circles.length - 1)];
    let wantX = anchor.x + limb.side * limb.reach * (0.5 + 0.35 * Math.cos(time * 3.4 + limb.phase));
    let wantY = isFlipped ? anchor.y - limb.reach * 0.55 : Math.min(groundY, anchor.y + limb.reach * 0.85);

    if (!isFlipped && platforms && platforms.length > 0) {
      for (const pl of platforms) {
        if (wantX >= pl.x && wantX <= pl.x + pl.w && pl.y >= anchor.y && pl.y - anchor.y < limb.reach + 14) {
          wantY = Math.min(wantY, pl.y);
        }
      }
    }

    if (!isFlipped && arena) {
      wantX = clamp(wantX, arena.wallLeft, arena.wallRight);
    }

    limb.stepTimer = safeNum(limb.stepTimer, 0.35) - dt;
    if (limb.stepTimer <= 0 || !Number.isFinite(limb.footX) || !Number.isFinite(limb.footY)) {
      limb.stepTimer = 0.45 + Math.random() * 0.35;
      limb.footX = wantX;
      limb.footY = wantY;
    }
    const lerp = Math.min(1, dt * 7.5);
    limb.curFootX = safeNum(limb.curFootX, wantX) + (limb.footX - safeNum(limb.curFootX, wantX)) * lerp;
    limb.curFootY = safeNum(limb.curFootY, wantY) + (limb.footY - safeNum(limb.curFootY, wantY)) * lerp;
  }
}

export function updateZombieBehaviors(z, dt, game, time) {
  if (z.isCarcass) {
    z.carcassLife = (z.carcassLife ?? 7.5) - dt;
    if ((z.carcassHitCooldown || 0) > 0) {
      z.carcassHitCooldown = Math.max(0, z.carcassHitCooldown - dt);
    }
    if (!z.carcassFlying) {
      z.carcassSquash = Math.min(1, (z.carcassSquash ?? 0) + dt * 2.6);
    }
    return;
  }
  if (z.isCrushedPickup || z.emergingTimer > 0 || z.stunTimer > 0) return;

  const players = (game?.players || []).filter((p) => p.alive);
  if (players.length > 0 && z.aiRole && z.aiRole !== "stalker") {
    let nearest = players[0];
    let bestDist = Infinity;
    for (const p of players) {
      const d = Math.hypot(p.x - z.x, p.y - z.y);
      if (d < bestDist) {
        bestDist = d;
        nearest = p;
      }
    }
    const dirToPlayer = nearest.x + nearest.w / 2 >= z.x + z.w / 2 ? 1 : -1;

    if (z.aiRole === "approach" && bestDist < 190) {
      const slowApproach = z.baseSpeed * 0.65;
      z.vx += (dirToPlayer * slowApproach - z.vx) * Math.min(1, dt * 2.2);
    } else if (z.aiRole === "flee" && bestDist < 95) {
      const fleeSpeed = z.baseSpeed * 1.15;
      z.vx += (-dirToPlayer * fleeSpeed - z.vx) * Math.min(1, dt * 4.5);
    }
  }

  if (z.targetAltitudeY !== undefined && !z.flyingFromKick && z.aiRole !== "stalker") {
    const diffY = z.targetAltitudeY - z.y;
    if (Math.abs(diffY) > 6) {
      z.vy = clamp(diffY * 1.4, -26, 26);
      z.y += z.vy * dt;
    }
  }

  if ((z.evolvingWindupTimer || 0) > 0) {
    z.evolvingWindupTimer -= dt;
    z.savedVx = z.savedVx ?? z.vx;
    z.vx = 0;
    if (z.evolvingWindupTimer <= 0) {
      evolveCreature(z, game, time);
      z.vx = z.savedVx ?? -z.baseSpeed;
      z.savedVx = null;
      z.evolutionTimer = 8.5 + Math.random() * 4.5;
    }
  } else if (z.evolutionTimer !== undefined) {
    z.evolutionTimer -= dt;
    if (z.evolutionTimer <= 0 && z.evolutionCount < z.maxEvolutions) {
      z.evolvingWindupTimer = 1.0;
      z.savedVx = z.vx;
    }
  }

  if (z.canVomit && game?.spawnVomitBarrage) {
    z.vomitCooldown -= dt;
    if (z.vomitCooldown <= 0 && z.x > 50 && z.x < game.W - 50) {
      z.vomitCooldown = 12.5 + Math.random() * 6.5;
      const count = 5 + (Math.random() < 0.5 ? 1 : 0);
      const zombieEggCount = 1;
      game.spawnVomitBarrage(z, count, zombieEggCount);
    }
  }
}

export function spawnZombie(canvasW, groundY, platforms = [], arena = null, difficulty = 0, existingZombies = []) {
  const hasActiveStalker = (existingZombies || []).some(
    (ez) => ez && !ez.isCarcass && !ez.isCrushedPickup && ez.creatureType === "walkerAbomination"
  );

  const allowStalker = !hasActiveStalker && Math.random() < 0.24;
  const creatureType = allowStalker ? "walkerAbomination" : pick(CRAWLER_TYPES);

  const spawnMode = creatureType === "walkerAbomination" ? "skyDrop" : pick(SPAWN_MODES);
  const pal = pick(MICRO_PALETTES);

  const scale =
    creatureType === "blobColossus"
      ? 1.15 + Math.random() * 0.65
      : creatureType === "walkerAbomination"
        ? 0.95
        : 0.8 + Math.random() * 0.65;

  const coreW = 10;
  const coreH = 10;
  const w = coreW;
  const h = coreH;
  const edgeCrispness = Math.random();

  const speedScale = 0.48 + Math.min(0.55, difficulty * 0.01);
  let archetype = "slow";
  let baseSpeed = (14 + Math.random() * 8) * speedScale;
  if (creatureType === "arachnidOcto" || creatureType === "walkerAbomination") {
    archetype = "aggressive";
    baseSpeed = (22 + Math.random() * 8) * speedScale;
  } else if (creatureType === "blobColossus") {
    archetype = "spitter";
    baseSpeed = (11 + Math.random() * 5) * speedScale;
  }

  let aiRole = "patrol";
  if (creatureType === "walkerAbomination") {
    aiRole = "stalker";
  } else {
    const r = Math.random();
    if (r < 0.42) aiRole = "approach";
    else if (r < 0.68) aiRole = "flee";
  }

  const wallL = arena?.wallLeft ?? 18;
  const wallR = arena?.wallRight ?? canvasW - 18;

  let x = wallR - w - 6;
  let y = groundY - h;
  let vx = -baseSpeed;
  let vy = 0;
  let emergingTimer = 0;
  let targetAltitudeY;

  if (creatureType === "walkerAbomination") {
    x = wallL + 40 + Math.random() * Math.max(40, wallR - wallL - 100);
    y = 42 + Math.random() * 44;
    vx = (Math.random() > 0.5 ? 1 : -1) * (baseSpeed * 0.75);
    targetAltitudeY = y;
  } else if (spawnMode === "left") {
    x = wallL + 6;
    vx = baseSpeed;
  } else if (spawnMode === "floorHand") {
    x = wallL + 36 + Math.random() * Math.max(40, wallR - wallL - 96);
    y = groundY - h;
    vx = (Math.random() > 0.5 ? 1 : -1) * baseSpeed;
    emergingTimer = 1.35;
  } else if (spawnMode === "skyDrop") {
    if (platforms.length > 0 && Math.random() > 0.35) {
      const pl = pick(platforms);
      x = pl.x + Math.max(4, Math.random() * Math.max(8, pl.w - w));
      y = Math.max(36, pl.y - h - 2);
      targetAltitudeY = y;
    } else {
      x = wallL + 30 + Math.random() * Math.max(40, wallR - wallL - 80);
      y = -h - Math.random() * 24;
    }
    vx = (Math.random() > 0.5 ? 1 : -1) * (baseSpeed * 0.65);
    vy = 18;
  }

  if (creatureType !== "walkerAbomination" && targetAltitudeY === undefined && Math.random() < 0.28) {
    targetAltitudeY = groundY - 36 - Math.random() * 68;
  }

  const rig = buildCreatureRig(creatureType, pal, scale);
  const canVomit = creatureType === "blobColossus" && Math.random() < 0.3;

  return {
    x,
    y,
    w,
    h,
    coreW,
    coreH,
    scale,
    edgeCrispness,
    creatureType,
    aiRole,
    targetAltitudeY,
    palette: pal,
    physCircles: rig.physCircles,
    limbs: rig.limbs,
    filaments: rig.filaments,
    gills: rig.gills,
    detachedParts: [],
    vx,
    vy,
    baseSpeed,
    archetype,
    spawnMode,
    climbingWall: false,
    emergingTimer,
    emergingMaxTimer: emergingTimer || 1.35,
    bodyColor: pal.mid,
    coreColor: pal.mid,
    accentColor: pal.light,
    spitCooldown: 4.2 + Math.random() * 2.5,
    canVomit,
    vomitCooldown: 9.5 + Math.random() * 5.0,
    bobPhase: Math.random() * Math.PI * 2,
    evolutionTimer: 7.5 + Math.random() * 4.0,
    evolvingWindupTimer: 0,
    evolutionCount: 0,
    maxEvolutions: 3,
    stunTimer: 0,
    flyingFromKick: false,
    kickedByPlayer: null,
    bouncesLeft: 1,
    flipped90: false,
    isCrushedPickup: false,
    isCarcass: false,
    carcassFlying: false,
    carcassKickedBy: null,
    carcassHitCooldown: 0,
    carcassSquash: 0.2,
    carcassLife: 0,
    pickupLife: 0
  };
}

export function makeZombieCarcass(zombie, duration = 7.5) {
  const snap = cloneCarcassSnapshot(zombie);
  return {
    ...zombie,
    ...snap,
    isCarcass: true,
    isCrushedPickup: true,
    flipped90: true,
    flyingFromKick: false,
    carcassFlying: false,
    carcassKickedBy: null,
    carcassHitCooldown: 0,
    carcassSquash: 0.25,
    emergingTimer: 0,
    stunTimer: duration,
    carcassLife: duration,
    pickupLife: duration,
    vx: (zombie.vx || 0) * 0.25,
    vy: Math.max(20, zombie.vy || 0)
  };
}

export function kickCarcass(carcass, kicker, chargeRatio = 0, bonusMult = 1.0) {
  if (!carcass) return;
  const power = (1.0 + Math.min(1, chargeRatio) * 0.55) * bonusMult;
  carcass.isCarcass = true;
  carcass.carcassFlying = true;
  carcass.carcassKickedBy = kicker;
  carcass.carcassHitCooldown = 0.06;
  carcass.carcassSquash = 0;
  carcass.flipped90 = false;
  carcass.vx = kicker.facing * (330 * power);
  carcass.vy = -(135 * power);
  carcass.bouncesLeft = 2;
  carcass.carcassLife = Math.max(carcass.carcassLife || 0, 3.2);
}

export function detachZombieParts(zombie, game, count = 1) {
  if (!zombie.filaments || zombie.filaments.length === 0) return;
  const take = Math.min(count, zombie.filaments.length);
  for (let i = 0; i < take; i++) {
    const idx = Math.floor(Math.random() * zombie.filaments.length);
    const [removed] = zombie.filaments.splice(idx, 1);
    zombie.detachedParts.push({
      x: zombie.x + zombie.w / 2,
      y: zombie.y + zombie.h / 2,
      vx: (Math.random() - 0.5) * 160,
      vy: -(75 + Math.random() * 95),
      r: 3.0,
      color: removed.color,
      life: 0.75
    });
  }
  if (game?.spawnBurst) {
    game.spawnBurst(zombie.x + zombie.w / 2, zombie.y + zombie.h / 2, zombie.accentColor, 5);
  }
}

export function updateDetachedParts(zombie, dt, gravity = 720) {
  if (!zombie.detachedParts || zombie.detachedParts.length === 0) return;
  for (let i = zombie.detachedParts.length - 1; i >= 0; i--) {
    const dp = zombie.detachedParts[i];
    dp.x += dp.vx * dt;
    dp.y += dp.vy * dt;
    dp.vy += gravity * 0.75 * dt;
    dp.life -= dt;
    if (dp.life <= 0) zombie.detachedParts.splice(i, 1);
  }
}

export function drawDetachedParts(ctx, zombie) {
  if (!zombie.detachedParts) return;
  for (const dp of zombie.detachedParts) {
    ctx.fillStyle = dp.color;
    ctx.beginPath();
    ctx.arc(Math.round(dp.x), Math.round(dp.y), dp.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function applyKickToZombie(zombie, kickerPlayer, game) {
  const dirX = Math.random() > 0.25 ? kickerPlayer.facing : -kickerPlayer.facing;
  zombie.vx = (145 + Math.random() * 95) * dirX;
  zombie.vy = -(135 + Math.random() * 90);
  zombie.flyingFromKick = true;
  zombie.kickedByPlayer = kickerPlayer;
  zombie.stunTimer = 2.2;
  zombie.bouncesLeft = 1;
  zombie.flipped90 = false;
  detachZombieParts(zombie, game, 1);
}

export function makeZombieCrushedPickup(zombie, duration = 7.5) {
  return makeZombieCarcass(zombie, duration);
}

function drawFastMetaballBody(ctx, cleanCircles, filamentSets, pal, wobbleX, wobbleY, isBlob, time, phase) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const pulse = isBlob ? Math.sin(time * 5 + phase) * 0.65 : 0;

  for (const { f, pts } of filamentSets) {
    drawSlimyPass(ctx, pts, f.width, 1.4, OUTLINE_PX * 2, pal.dark);
  }

  if (cleanCircles.length > 1) {
    ctx.strokeStyle = pal.dark;
    ctx.lineWidth = Math.max(5, (cleanCircles[0].r + cleanCircles[1].r) * 0.88) + OUTLINE_PX * 2;
    ctx.beginPath();
    ctx.moveTo(cleanCircles[0].x + wobbleX, cleanCircles[0].y + wobbleY);
    for (let i = 1; i < cleanCircles.length; i++) {
      ctx.lineTo(cleanCircles[i].x + wobbleX, cleanCircles[i].y + wobbleY);
    }
    ctx.stroke();
  }

  ctx.fillStyle = pal.dark;
  for (let i = 0; i < cleanCircles.length; i++) {
    const pt = cleanCircles[i];
    const r = pt.r + OUTLINE_PX + (i === 1 ? pulse : 0);
    ctx.beginPath();
    ctx.arc(pt.x + wobbleX, pt.y + wobbleY, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const { f, pts } of filamentSets) {
    drawSlimyPass(ctx, pts, f.width, 1.4, 0, f.color || pal.mid);
  }

  if (cleanCircles.length > 1) {
    ctx.strokeStyle = pal.mid;
    ctx.lineWidth = Math.max(5, (cleanCircles[0].r + cleanCircles[1].r) * 0.88);
    ctx.beginPath();
    ctx.moveTo(cleanCircles[0].x + wobbleX, cleanCircles[0].y + wobbleY);
    for (let i = 1; i < cleanCircles.length; i++) {
      ctx.lineTo(cleanCircles[i].x + wobbleX, cleanCircles[i].y + wobbleY);
    }
    ctx.stroke();
  }

  ctx.fillStyle = pal.mid;
  for (let i = 0; i < cleanCircles.length; i++) {
    const pt = cleanCircles[i];
    const r = pt.r + (i === 1 ? pulse : 0);
    ctx.beginPath();
    ctx.arc(pt.x + wobbleX, pt.y + wobbleY, r, 0, Math.PI * 2);
    ctx.fill();
  }

  if (isBlob && cleanCircles.length > 1) {
    ctx.fillStyle = pal.light;
    const b1 = cleanCircles[1];
    ctx.beginPath();
    ctx.arc(b1.x + wobbleX - b1.r * 0.25, b1.y + wobbleY - b1.r * 0.25, Math.max(1.8, b1.r * 0.34), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function drawZombie(
  ctx,
  z,
  time,
  groundY = 236,
  platforms = [],
  arena = null,
  dt = 1 / 60,
  gravity = 720,
  updatePhysics = true
) {
  drawDetachedParts(ctx, z);

  if (z.isCarcass && (z.carcassLife ?? 0) < 2.0 && Math.floor(time * 14) % 2 === 0) {
    return;
  }

  const pal = z.palette || MICRO_PALETTES[0];
  const zx = safeNum(Math.round(z.x), 0);
  const zy = safeNum(Math.round(z.y), 0);

  if (z.emergingTimer > 0) {
    const progress = 1 - z.emergingTimer / (z.emergingMaxTimer || 1.35);
    const tentLen = 10 + progress * 24;
    const baseX = zx + z.coreW / 2;
    const pts = buildSlimyFilamentPoints(baseX, groundY, 0, -1, tentLen, 4, time, z.bobPhase, false, 0.8);

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    drawSlimyPass(ctx, pts, 11, 4, 4, pal.dark);
    drawSlimyPass(ctx, pts, 11, 4, 0, pal.mid);
    ctx.restore();
    return;
  }

  if (updatePhysics) {
    updatePhysicsCircles(z, dt, gravity, groundY, platforms, arena, time);
  }

  const isFlipped = z.isCrushedPickup || z.isCarcass || z.flipped90;
  const isEvolving = (z.evolvingWindupTimer || 0) > 0;
  const circles = z.physCircles || [];
  const fallbackX = zx + z.coreW / 2;
  const fallbackY = zy + z.coreH / 2;
  const c0 = {
    x: safeNum(circles[0]?.x, fallbackX),
    y: safeNum(circles[0]?.y, fallbackY),
    r: safeNum(circles[0]?.r, 5.5)
  };

  const wobbleX = isEvolving ? Math.sin(time * 36) * 2.0 : 0;
  const wobbleY = isEvolving ? Math.cos(time * 32) * 1.2 : 0;

  // Afflosciamento visivo quando la carcassa è a riposo
  ctx.save();
  if (z.isCarcass && !z.carcassFlying) {
    const sq = clamp(z.carcassSquash ?? 0, 0, 1);
    const sx = 1 + sq * 0.28;
    const sy = 1 - sq * 0.35;
    ctx.translate(c0.x, c0.y + 2);
    ctx.scale(sx, sy);
    ctx.translate(-c0.x, -(c0.y + 2));
  }

  for (const limb of z.limbs || []) {
    const rawAnchor = circles[Math.min(limb.anchorIndex || 0, Math.max(0, circles.length - 1))] || c0;
    const ax = safeNum(rawAnchor.x, c0.x) + wobbleX;
    const ay = safeNum(rawAnchor.y, c0.y) + wobbleY;
    const footX = safeNum(limb.curFootX, ax + limb.side * limb.reach) + wobbleX * 0.4;
    const footY = safeNum(limb.curFootY, isFlipped ? ay - limb.reach * 0.55 : Math.min(groundY, ay + limb.reach * 0.85));

    const joint = solveTwoBoneJoint(
      ax,
      ay,
      footX,
      footY,
      safeNum(limb.len1, 24),
      safeNum(limb.len2, 26),
      limb.bendDir || limb.side || 1
    );

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = pal.dark;
    ctx.lineWidth = 2.0 + OUTLINE_PX * 2;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(joint.jx, joint.jy);
    ctx.lineTo(footX, footY);
    ctx.stroke();

    ctx.strokeStyle = limb.color;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(joint.jx, joint.jy);
    ctx.lineTo(footX, footY);
    ctx.stroke();

    ctx.fillStyle = pal.rim;
    ctx.beginPath();
    ctx.arc(joint.jx, joint.jy, 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const cleanCircles = circles.map((pt) => ({
    x: safeNum(pt.x, c0.x),
    y: safeNum(pt.y, c0.y),
    r: clamp(safeNum(pt.r, 5), 2, 20)
  }));

  const filamentSets = [];
  for (const f of z.filaments || []) {
    const anchor = cleanCircles[Math.min(f.anchorIndex || 0, Math.max(0, cleanCircles.length - 1))] || c0;
    const pts = buildSlimyFilamentPoints(
      anchor.x + f.side * 3 + wobbleX,
      anchor.y + wobbleY,
      f.dirX,
      f.dirY,
      f.length,
      f.segs,
      time,
      f.phase,
      isFlipped,
      f.sliminess ?? 0.75
    );
    filamentSets.push({ f, pts });
  }

  drawFastMetaballBody(
    ctx,
    cleanCircles,
    filamentSets,
    pal,
    wobbleX,
    wobbleY,
    z.creatureType === "blobColossus",
    time,
    z.bobPhase || 0
  );

  for (const g of z.gills || []) {
    const wave = Math.sin(time * 6 + g.offsetY) * 1.1;
    ctx.save();
    ctx.strokeStyle = g.color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(c0.x + g.side * 3.5 + wobbleX, c0.y + g.offsetY + wobbleY);
    ctx.lineTo(
      c0.x + g.side * (3.5 + g.len) + wobbleX,
      c0.y + g.offsetY + g.tilt * 4 + wave + wobbleY
    );
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.fillStyle = pal.light;
  ctx.beginPath();
  ctx.arc(c0.x + wobbleX, c0.y + wobbleY, c0.r * 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  const eyeX = c0.x + wobbleX + Math.sign(z.vx || -1) * 1.3;
  ctx.fillStyle = z.isCarcass ? "#a4b6ce" : z.stunTimer > 0 ? "#f4c24e" : pal.eye;
  ctx.beginPath();
  ctx.arc(eyeX, c0.y + wobbleY, 1.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#0c0e16";
  ctx.fillRect(Math.round(eyeX - 0.5), Math.round(c0.y + wobbleY - 0.5), 1, 1);
  ctx.restore();

  ctx.restore();
}