import { CHARACTERS } from "../config/characters.js";
import { FOOD_ITEMS } from "../config/foodItems.js";
import { Player } from "../entities/Player.js";

const r1 = (n) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : 0);

export function exportSnapshot(ctx) {
  return {
    s: ctx.state,
    m: ctx.modePlayers,
    t: r1(ctx.worldTime),
    sc: ctx.stageCleared ? 1 : 0,
    sv: ctx.survivorTriggered ? 1 : 0,
    wi: ctx.currentWaveIndex,
    wk: ctx.waveKills,
    bn: ctx.bannerTimer > 0
      ? { t: r1(ctx.bannerTimer), h: ctx.bannerTitle, sub: ctx.bannerSubtitle, c: ctx.bannerAccent }
      : null,
    p: (ctx.players || []).map((p) => ({
      id: p.char?.id,
      sl: p.slot,
      x: r1(p.x),
      y: r1(p.y),
      vx: r1(p.vx),
      vy: r1(p.vy),
      f: p.facing,
      g: p.grounded ? 1 : 0,
      hp: Math.round(p.hp),
      mhp: p.maxHp,
      a: p.alive ? 1 : 0,
      sc: Math.round(p.score),
      sv: Math.floor(p.survived),
      iv: r1(p.invuln),
      st: r1(p.starTimer),
      bt: r1(p.bonusTimer),
      c2: p.chargingAtk2 ? 1 : 0,
      ct: r1(p.atk2ChargeTime),
      wp: r1(p.walkPhase),
      cu: p.custom ? {
        flipped: !!p.custom.flipped,
        spinAngle: r1(p.custom.spinAngle),
        headbuttTimer: r1(p.custom.headbuttTimer),
        kickAnimTimer: r1(p.custom.kickAnimTimer),
        sealWallDir: p.custom.sealWallDir || 0,
        sealWallClimb: p.custom.sealWallClimb || 0,
        atk1AnimTimer: r1(p.custom.atk1AnimTimer),
        karateKickTimer: r1(p.custom.karateKickTimer),
        shoryukenTimer: r1(p.custom.shoryukenTimer),
        starGrowProgress: r1(p.custom.starGrowProgress),
        walkPhase: r1(p.custom.walkPhase)
      } : {}
    })),
    z: (ctx.zombies || []).map((z) => ({
      x: r1(z.x),
      y: r1(z.y),
      w: z.w,
      h: z.h,
      cw: z.coreW,
      ch: z.coreH,
      vx: r1(z.vx),
      vy: r1(z.vy),
      cc: z.coreColor,
      ct: z.creatureType,
      ic: z.isCarcass ? 1 : 0,
      f90: z.flipped90 ? 1 : 0,
      em: r1(z.emergingTimer),
      st: r1(z.stunTimer),
      hl: z.hyperspaceLaunch ? 1 : 0
    })),
    b: (ctx.basketballs || []).filter((b) => !b.heldBySlot).map((b) => ({
      x: r1(b.x), y: r1(b.y), w: b.w, h: b.h, r: b.r, sp: r1(b.spin),
      rs: b.resting ? 1 : 0, hm: b.harmlessToPlayers ? 1 : 0
    })),
    v: (ctx.vinylDiscs || []).map((d) => ({
      x: r1(d.x), y: r1(d.y), w: d.w, h: d.h, tl: r1(d.tilt), sp: r1(d.spin)
    })),
    vb: (ctx.vomitBlobs || []).map((vb) => ({
      x: r1(vb.x), y: r1(vb.y), w: vb.w, h: vb.h, eg: vb.hatchesIntoZombie ? 1 : 0
    })),
    pr: (ctx.projectiles || []).map((pr) => ({
      x: r1(pr.x), y: r1(pr.y), c: pr.color
    })),
    f: (ctx.foodPickups || []).map((f) => ({
      id: f.item?.id, x: r1(f.x), y: r1(f.y)
    })),
    st: (ctx.starPickups || []).map((s) => ({
      k: s.kind, x: r1(s.x), y: r1(s.y)
    }))
  };
}

export function applySnapshot(snap, target) {
  if (!snap) return;

  target.state = snap.s;
  target.modePlayers = snap.m;
  target.worldTime = snap.t;
  target.stageCleared = !!snap.sc;
  target.survivorTriggered = !!snap.sv;
  target.currentWaveIndex = snap.wi || 0;
  target.waveKills = snap.wk || 0;

  if (snap.bn) {
    target.bannerTimer = snap.bn.t;
    target.bannerTitle = snap.bn.h;
    target.bannerSubtitle = snap.bn.sub;
    target.bannerAccent = snap.bn.c;
  } else {
    target.bannerTimer = 0;
  }

  // Riusa le istanze Player così le ability.onDraw funzionano normalmente
  const nextPlayers = [];
  for (let i = 0; i < (snap.p || []).length; i++) {
    const sp = snap.p[i];
    let p = target.players[i];
    if (!p || p.char?.id !== sp.id || p.slot !== sp.sl) {
      const ch = CHARACTERS.find((c) => c.id === sp.id) || CHARACTERS[0];
      p = new Player(ch, sp.sl, sp.x, sp.y, snap.p.length === 2 && snap.p[0].id === snap.p[1].id);
    }
    p.x = sp.x;
    p.y = sp.y;
    p.vx = sp.vx;
    p.vy = sp.vy;
    p.facing = sp.f;
    p.grounded = !!sp.g;
    p.hp = sp.hp;
    p.maxHp = sp.mhp;
    p.alive = !!sp.a;
    p.score = sp.sc;
    p.survived = sp.sv;
    p.invuln = sp.iv;
    p.starTimer = sp.st;
    p.bonusTimer = sp.bt;
    p.chargingAtk2 = !!sp.c2;
    p.atk2ChargeTime = sp.ct;
    p.walkPhase = sp.wp;
    p.custom = { ...(p.custom || {}), ...(sp.cu || {}) };
    nextPlayers.push(p);
  }
  target.players = nextPlayers;

  target.zombies = (snap.z || []).map((z) => ({
    x: z.x, y: z.y, w: z.w, h: z.h,
    coreW: z.cw, coreH: z.ch, vx: z.vx, vy: z.vy,
    coreColor: z.cc, creatureType: z.ct,
    isCarcass: !!z.ic, flipped90: !!z.f90,
    emergingTimer: z.em, stunTimer: z.st,
    hyperspaceLaunch: !!z.hl
  }));

  target.basketballs = (snap.b || []).map((b) => ({
    x: b.x, y: b.y, w: b.w, h: b.h, r: b.r, spin: b.sp,
    resting: !!b.rs, harmlessToPlayers: !!b.hm
  }));

  target.vinylDiscs = (snap.v || []).map((d) => ({
    x: d.x, y: d.y, w: d.w, h: d.h, tilt: d.tl, spin: d.sp
  }));

  target.vomitBlobs = (snap.vb || []).map((vb) => ({
    x: vb.x, y: vb.y, w: vb.w, h: vb.h, hatchesIntoZombie: !!vb.eg
  }));

  target.projectiles = (snap.pr || []).map((pr) => ({
    x: pr.x, y: pr.y, color: pr.c
  }));

  target.foodPickups = (snap.f || []).map((f) => ({
    item: FOOD_ITEMS.find((it) => it.id === f.id) || FOOD_ITEMS[0],
    x: f.x, y: f.y
  }));

  target.starPickups = (snap.st || []).map((s) => ({
    kind: s.k, x: s.x, y: s.y
  }));
}