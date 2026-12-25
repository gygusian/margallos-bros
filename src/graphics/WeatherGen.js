// Generatore meteo pixel-art natalizio per Margallo's Bros (60 FPS, zero blur/readback)
// Gestisce intensità variabile, vento, accumulo neve su pavimento e piattaforme,
// spazzamento graduale con spruzzo bianco che si rideposita, cali di luce e aurora leggera.

const WEATHER_MODES = [
  { id: "flurries", label: "POCHI FIOCCHI", targetIntensity: 0.24, targetWind: 10,  duration: [9, 15] },
  { id: "snow",     label: "NEVICATA",      targetIntensity: 0.68, targetWind: 28,  duration: [10, 17] },
  { id: "gust",     label: "RAFFICA",       targetIntensity: 0.88, targetWind: 68,  duration: [6, 11] },
  { id: "blizzard", label: "BUFERA",        targetIntensity: 1.0,  targetWind: 105, duration: [5, 9] }
];

const AURORA_PALETTES = [
  // Verde / azzurrino boreale
  [
    "rgba(52, 245, 185, 0.14)",
    "rgba(45, 195, 245, 0.10)",
    "rgba(120, 255, 210, 0.08)"
  ],
  // Rosso / arancione natalizio
  [
    "rgba(255, 92, 66, 0.13)",
    "rgba(245, 168, 56, 0.10)",
    "rgba(225, 58, 92, 0.08)"
  ]
];

const MAX_SNOW_SPLASHES = 56;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function randRange(min, max) {
  return min + Math.random() * (max - min);
}

export class WeatherGen {
  constructor(width, height, opts = {}) {
    this.w = width;
    this.h = height;
    this.groundY = opts.groundY ?? Math.round(height * 0.655);
    this.maxFlakes = opts.maxFlakes ?? 145;

    this.flakes = [];
    this.sparkles = [];
    this.snowSplashes = [];
    this.splashCooldowns = new Map();

    this.snowColW = 4;
    this.maxSnowDepth = 20;
    this.snowCols = [];

    this.platSnowMap = new Map();
    this.platMaxDepth = 9;
    this.lastPlatforms = [];

    this.mode = WEATHER_MODES[1];
    this.intensity = 0.68;
    this.targetIntensity = 0.68;

    this.windDir = Math.random() < 0.5 ? -1 : 1;
    this.targetWindDir = this.windDir;
    this.windSpeed = 24 * this.windDir;
    this.targetWindSpeed = this.windSpeed;

    this.shiftTimer = randRange(8, 14);
    this.gustPhase = Math.random() * Math.PI * 2;
    this.gustStrength = 0;

    this.dimPhase = randRange(0, Math.PI * 2);
    this.dimAmount = 0;

    this.auroraPhase = randRange(0, Math.PI * 2);
    this.auroraStrength = 0.45;
    this.auroraPaletteIndex = 0;
    this.auroraTimer = randRange(12, 22);

    this.initFlakes();
    this.initSparkles();
    this.initSnowCols();
  }

  initFlakes() {
    this.flakes = Array.from({ length: this.maxFlakes }, (_, i) => {
      const layerRoll = i / this.maxFlakes;
      const layer = layerRoll < 0.52 ? 0 : layerRoll < 0.86 ? 1 : 2;
      const size = layer === 0 ? 1 : layer === 1 ? 2 : 3;
      const baseFall = layer === 0 ? 20 : layer === 1 ? 35 : 56;
      const parallax = layer === 0 ? 0.55 : layer === 1 ? 0.95 : 1.35;

      return {
        x: Math.random() * this.w,
        y: Math.random() * this.groundY,
        size,
        layer,
        parallax,
        fallSpeed: baseFall * randRange(0.8, 1.25),
        phase: Math.random() * Math.PI * 2,
        wobbleAmp: layer === 2 ? randRange(8, 16) : randRange(4, 10)
      };
    });
  }

  initSparkles() {
    const colors = ["#ffe66d", "#ff4d5e", "#6ed6e0", "#fff4c2"];
    this.sparkles = Array.from({ length: 18 }, (_, i) => ({
      x: Math.random() * this.w,
      y: randRange(16, this.groundY - 22),
      phase: randRange(0, Math.PI * 2),
      speed: randRange(2.4, 5.2),
      color: colors[i % colors.length]
    }));
  }

  initSnowCols() {
    const count = Math.ceil(this.w / this.snowColW);
    this.snowCols = Array.from({ length: count }, (_, i) => {
      const edgeBias = i < 5 || i > count - 6 ? 2.0 : 0;
      return randRange(1.0, 3.0) + edgeBias;
    });
  }

  getPlatformKey(pl) {
    return `${Math.round(pl.x)}_${Math.round(pl.y)}_${Math.round(pl.w)}`;
  }

  ensurePlatformSnow(platforms) {
    if (!Array.isArray(platforms)) return;
    this.lastPlatforms = platforms;
    for (const pl of platforms) {
      if (!pl || pl.w < 8) continue;
      const key = this.getPlatformKey(pl);
      const cols = Math.max(1, Math.ceil(pl.w / this.snowColW));
      const existing = this.platSnowMap.get(key);
      if (!existing || existing.length !== cols) {
        const arr = new Float32Array(cols);
        for (let i = 0; i < cols; i++) arr[i] = randRange(0.2, 1.0);
        this.platSnowMap.set(key, arr);
      }
    }
  }

  isActivelySnowing() {
    return this.intensity >= 0.36 && this.mode?.id !== "flurries";
  }

  reset() {
    this.pickNextWeather(true);
    this.intensity = this.targetIntensity;
    this.windDir = this.targetWindDir;
    this.windSpeed = this.targetWindSpeed;
    this.gustStrength = 0;
    this.dimAmount = 0;
    this.auroraPaletteIndex = Math.random() < 0.65 ? 0 : 1;
    this.auroraStrength = randRange(0.35, 0.72);
    this.auroraTimer = randRange(12, 22);
    this.snowSplashes = [];
    this.splashCooldowns.clear();
    this.platSnowMap.clear();

    for (const f of this.flakes) {
      f.x = Math.random() * this.w;
      f.y = Math.random() * this.groundY;
    }
    this.initSnowCols();
  }

  pickNextWeather(allowCalmFlip = false) {
    const roll = Math.random();
    if (roll < 0.34) this.mode = WEATHER_MODES[0];
    else if (roll < 0.72) this.mode = WEATHER_MODES[1];
    else if (roll < 0.9) this.mode = WEATHER_MODES[2];
    else this.mode = WEATHER_MODES[3];

    const dirRoll = Math.random();
    if (dirRoll < 0.46) this.targetWindDir = -1;
    else if (dirRoll < 0.92) this.targetWindDir = 1;
    else this.targetWindDir = allowCalmFlip ? (Math.random() < 0.5 ? -1 : 1) : 0;

    const jitterIntensity = clamp(this.mode.targetIntensity + randRange(-0.08, 0.06), 0.14, 1.0);
    const jitterWind = Math.max(0, this.mode.targetWind + randRange(-8, 14));

    this.targetIntensity = jitterIntensity;
    this.targetWindSpeed = jitterWind * this.targetWindDir;
    this.shiftTimer = randRange(this.mode.duration[0], this.mode.duration[1]);
  }

  depositGroundSnow(x, amount) {
    if (!this.snowCols.length || amount <= 0) return;
    const idx = clamp(Math.floor(x / this.snowColW), 0, this.snowCols.length - 1);
    this.snowCols[idx] = clamp(this.snowCols[idx] + amount, 0, this.maxSnowDepth);
  }

  depositPlatformSnow(pl, x, amount) {
    if (amount <= 0) return;
    const key = this.getPlatformKey(pl);
    const arr = this.platSnowMap.get(key);
    if (!arr) return;
    const idx = clamp(Math.floor((x - pl.x) / this.snowColW), 0, arr.length - 1);
    arr[idx] = clamp(arr[idx] + amount, 0, this.platMaxDepth);
  }

  spawnSnowSplash(x, y, moveDir, speed, count = 2) {
    const safeCount = Math.min(count, 3);
    for (let i = 0; i < safeCount; i++) {
      if (this.snowSplashes.length >= MAX_SNOW_SPLASHES) {
        this.snowSplashes.shift();
      }
      const dir = moveDir || (Math.random() < 0.5 ? -1 : 1);
      this.snowSplashes.push({
        x: x + randRange(-4, 4),
        y: y - randRange(1, 3),
        vx: dir * randRange(26, 68 + speed * 0.25) + randRange(-14, 14),
        vy: -randRange(34, 78),
        size: Math.random() < 0.55 ? 2 : 1,
        life: randRange(0.32, 0.58),
        maxLife: 0.58,
        depositAmt: randRange(0.28, 0.52)
      });
    }
  }

  sweepSnowWithPlayers(players, dt) {
    if (!Array.isArray(players) || !players.length) return;

    for (const [key, cd] of this.splashCooldowns.entries()) {
      const next = cd - dt;
      if (next <= 0) this.splashCooldowns.delete(key);
      else this.splashCooldowns.set(key, next);
    }

    for (let pIdx = 0; pIdx < players.length; pIdx++) {
      const p = players[pIdx];
      if (!p || !p.alive) continue;
      const feetY = p.y + p.h;
      const vx = p.vx || 0;
      const vy = p.vy || 0;
      const speed = Math.hypot(vx, vy);
      const moveDir = Math.abs(vx) > 8 ? Math.sign(vx) : (Math.random() < 0.5 ? -1 : 1);

      // Spazzamento lento: servono più passaggi per ripulire un cumulo
      const moveFactor = clamp(0.25 + speed / 240, 0.25, 1.15);
      const sweepAmount = moveFactor * dt * 2.8;

      let sweptAny = false;
      let splashY = feetY;

      if (Math.abs(feetY - this.groundY) <= 4 && this.snowCols.length) {
        const startIdx = clamp(Math.floor(p.x / this.snowColW), 0, this.snowCols.length - 1);
        const endIdx = clamp(Math.floor((p.x + p.w) / this.snowColW), 0, this.snowCols.length - 1);

        for (let i = startIdx; i <= endIdx; i++) {
          if (this.snowCols[i] > 0.6) sweptAny = true;
          const removed = Math.min(this.snowCols[i], sweepAmount);
          this.snowCols[i] -= removed;

          const sideIdx = clamp(i + moveDir, 0, this.snowCols.length - 1);
          if (sideIdx < startIdx || sideIdx > endIdx) {
            this.snowCols[sideIdx] = clamp(this.snowCols[sideIdx] + removed * 0.45, 0, this.maxSnowDepth);
          }
        }
        splashY = this.groundY;
      }

      for (const pl of this.lastPlatforms) {
        if (!pl || pl.w < 8) continue;
        const overlapsX = p.x + p.w > pl.x && p.x < pl.x + pl.w;
        if (!overlapsX || Math.abs(feetY - pl.y) > 4) continue;

        const key = this.getPlatformKey(pl);
        const arr = this.platSnowMap.get(key);
        if (!arr) continue;

        const startIdx = clamp(Math.floor((p.x - pl.x) / this.snowColW), 0, arr.length - 1);
        const endIdx = clamp(Math.floor((p.x + p.w - pl.x) / this.snowColW), 0, arr.length - 1);
        for (let i = startIdx; i <= endIdx; i++) {
          if (arr[i] > 0.6) sweptAny = true;
          arr[i] = Math.max(0, arr[i] - sweepAmount);
        }
        splashY = pl.y;
      }

      const slotKey = p.slot ?? pIdx;
      const cd = this.splashCooldowns.get(slotKey) || 0;
      if (sweptAny && speed > 18 && cd <= 0) {
        this.spawnSnowSplash(p.x + p.w / 2, splashY, moveDir, speed, speed > 90 ? 3 : 2);
        this.splashCooldowns.set(slotKey, 0.11);
      }
    }
  }

  settleArray(arr, maxDepth, dt, windDir, sweepStrength) {
    const len = arr.length;
    if (len === 0) return;

    for (let i = 0; i < len; i++) {
      const cur = arr[i];
      if (cur > 1.2) {
        const neighborIdx = clamp(i + (windDir >= 0 ? 1 : -1), 0, len - 1);
        if (neighborIdx !== i && arr[neighborIdx] < cur - 1.2) {
          const transfer = Math.min((cur - arr[neighborIdx]) * 0.18, dt * 1.4);
          arr[i] -= transfer;
          arr[neighborIdx] += transfer;
        }
      }
      if (sweepStrength > 0) {
        arr[i] = clamp(arr[i] - sweepStrength * dt, 0, maxDepth);
      }
    }
  }

  update(dt, ctxInfo = null) {
    const safeDt = clamp(dt, 0.001, 0.05);
    if (ctxInfo) {
      if (Number.isFinite(ctxInfo.groundY)) this.groundY = ctxInfo.groundY;
      if (Array.isArray(ctxInfo.platforms)) this.ensurePlatformSnow(ctxInfo.platforms);
    }

    this.shiftTimer -= safeDt;
    if (this.shiftTimer <= 0) {
      this.pickNextWeather(false);
    }

    this.auroraTimer -= safeDt;
    if (this.auroraTimer <= 0) {
      this.auroraPaletteIndex = (this.auroraPaletteIndex + 1) % AURORA_PALETTES.length;
      this.auroraTimer = randRange(13, 24);
    }
    this.auroraPhase += safeDt * 0.55;
    const targetAurora = 0.28 + 0.52 * (0.5 + 0.5 * Math.sin(this.auroraPhase * 0.7));
    this.auroraStrength += (targetAurora - this.auroraStrength) * Math.min(1, safeDt * 0.8);

    const blend = Math.min(1, safeDt * 0.95);
    this.intensity += (this.targetIntensity - this.intensity) * blend;
    this.windSpeed += (this.targetWindSpeed - this.windSpeed) * blend;

    this.gustPhase += safeDt * (1.2 + this.intensity * 2.1);
    const targetGust = Math.sin(this.gustPhase) * (6 + this.intensity * 24);
    this.gustStrength += (targetGust - this.gustStrength) * Math.min(1, safeDt * 2.5);

    this.dimPhase += safeDt * 0.34;
    const wave = Math.max(0, Math.sin(this.dimPhase));
    const targetDim = Math.pow(wave, 2.2) * (0.12 + this.intensity * 0.14);
    this.dimAmount += (targetDim - this.dimAmount) * Math.min(1, safeDt * 1.4);

    const effectiveWind = this.windSpeed + this.gustStrength;
    const fallBoost = 0.65 + this.intensity * 0.75;
    const canAccumulate = this.isActivelySnowing();

    for (const f of this.flakes) {
      const prevY = f.y;
      const sway = Math.cos(this.gustPhase * 1.4 + f.phase) * f.wobbleAmp * 0.35;
      f.x += (effectiveWind * f.parallax + sway) * safeDt;
      f.y += f.fallSpeed * fallBoost * safeDt;

      if (f.x < -6) f.x = this.w + 6;
      else if (f.x > this.w + 6) f.x = -6;

      let landedOnPlatform = false;
      if (f.fallSpeed * fallBoost >= 0) {
        for (const pl of this.lastPlatforms) {
          if (!pl || pl.w < 8) continue;
          if (f.x >= pl.x && f.x <= pl.x + pl.w && prevY <= pl.y + 3 && f.y >= pl.y) {
            if (canAccumulate) {
              const depositAmt = (0.18 + this.intensity * 0.25 + f.layer * 0.06) * 0.65;
              this.depositPlatformSnow(pl, f.x, depositAmt);
            }
            f.y = -4;
            f.x = Math.random() * this.w;
            landedOnPlatform = true;
            break;
          }
        }
      }
      if (landedOnPlatform) continue;

      if (f.y >= this.groundY - 1) {
        if (canAccumulate) {
          const depositAmt = 0.24 + this.intensity * 0.32 + f.layer * 0.08;
          this.depositGroundSnow(f.x, depositAmt);
        }
        f.y = -4;
        f.x = Math.random() * this.w;
      }
    }

    if (ctxInfo?.players) {
      this.sweepSnowWithPlayers(ctxInfo.players, safeDt);
    }

    // Spruzzi bianchi che ricadono e si ridepositano
    for (let i = this.snowSplashes.length - 1; i >= 0; i--) {
      const sp = this.snowSplashes[i];
      const prevY = sp.y;
      sp.x += (sp.vx + effectiveWind * 0.2) * safeDt;
      sp.y += sp.vy * safeDt;
      sp.vy += 210 * safeDt;
      sp.life -= safeDt;

      if (sp.x < 0) sp.x = 0;
      else if (sp.x > this.w) sp.x = this.w;

      let redeposited = false;
      if (sp.vy > 0) {
        for (const pl of this.lastPlatforms) {
          if (!pl || pl.w < 8) continue;
          if (sp.x >= pl.x && sp.x <= pl.x + pl.w && prevY <= pl.y + 3 && sp.y >= pl.y) {
            this.depositPlatformSnow(pl, sp.x, sp.depositAmt);
            redeposited = true;
            break;
          }
        }
      }

      if (!redeposited && sp.y >= this.groundY - 1) {
        this.depositGroundSnow(sp.x, sp.depositAmt);
        redeposited = true;
      }

      if (redeposited || sp.life <= 0) {
        this.snowSplashes.splice(i, 1);
      }
    }

    const windDir = effectiveWind >= 0 ? 1 : -1;
    const sweepStrength = Math.abs(effectiveWind) > 78 ? 0.28 : 0;

    this.settleArray(this.snowCols, this.maxSnowDepth, safeDt, windDir, sweepStrength);
    for (const arr of this.platSnowMap.values()) {
      this.settleArray(arr, this.platMaxDepth, safeDt, windDir, sweepStrength * 1.35);
    }

    for (const s of this.sparkles) {
      s.phase += safeDt * s.speed;
    }
  }

  drawAurora(ctx, worldTime = 0) {
    const pal = AURORA_PALETTES[this.auroraPaletteIndex] || AURORA_PALETTES[0];
    const alphaScale = clamp(this.auroraStrength * (0.75 + (1 - this.intensity * 0.4) * 0.45), 0.15, 1.15);

    ctx.save();
    ctx.globalAlpha = alphaScale;

    const step = 24;
    for (let band = 0; band < pal.length; band++) {
      // Deriva verticale lenta per fascia
      const verticalDrift = Math.sin(worldTime * (0.14 + band * 0.035) + band * 1.9) * 20;
      const bandTop = 22 + band * 20 + verticalDrift;
      const bandH = 34 + band * 8;

      ctx.fillStyle = pal[band];
      for (let x = 0; x < this.w; x += step) {
        const wave = Math.sin(x * 0.025 + worldTime * (0.38 + band * 0.1) + band * 1.3) * 12;
        const y = Math.round(bandTop + wave);
        const h = Math.max(8, Math.round(bandH + Math.cos(x * 0.03 + worldTime * 0.5) * 6));
        ctx.fillRect(x, y, step, Math.min(h, this.groundY - y - 16));
      }
    }

    ctx.restore();
  }

  drawSnowArray(ctx, arr, originX, baseY, maxDepth, isGround) {
    if (!arr || arr.length === 0) return;

    for (let i = 0; i < arr.length; i++) {
      const depth = Math.max(0, Math.min(maxDepth, arr[i]));
      if (depth < 0.45) continue;

      const h = Math.max(1, Math.round(depth));
      const x = Math.round(originX + i * this.snowColW);
      const y = Math.round(baseY - h);

      ctx.fillStyle = isGround ? "rgba(128, 178, 224, 0.85)" : "rgba(142, 190, 232, 0.82)";
      ctx.fillRect(x, baseY - Math.max(1, Math.floor(h * 0.5)), this.snowColW, Math.max(1, Math.floor(h * 0.5)));

      ctx.fillStyle = "rgba(245, 251, 255, 0.96)";
      ctx.fillRect(x, y, this.snowColW, Math.max(1, Math.ceil(h * 0.68)));

      if (h >= (isGround ? 6 : 3)) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x, y - 1, this.snowColW, 1);
      }
    }
  }

  drawSnowAccumulation(ctx) {
    ctx.save();

    for (const pl of this.lastPlatforms) {
      if (!pl || pl.w < 8) continue;
      const key = this.getPlatformKey(pl);
      const arr = this.platSnowMap.get(key);
      if (arr) {
        this.drawSnowArray(ctx, arr, pl.x, pl.y, this.platMaxDepth, false);
      }
    }

    this.drawSnowArray(ctx, this.snowCols, 0, this.groundY, this.maxSnowDepth, true);

    ctx.restore();
  }

  draw(ctx, worldTime = 0) {
    const activeCount = Math.max(6, Math.round(this.flakes.length * this.intensity));

    ctx.save();

    // 1. Aurora leggera (senza composite "lighter" né micro-rettangoli)
    this.drawAurora(ctx, worldTime);

    // 2. Calo di luce periodico
    if (this.dimAmount > 0.01) {
      ctx.fillStyle = `rgba(6, 10, 24, ${this.dimAmount.toFixed(3)})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }

    // 3. Neve accumulata
    this.drawSnowAccumulation(ctx);

    // 4. Fiocchi
    for (let i = 0; i < activeCount; i++) {
      const f = this.flakes[i];
      const x = Math.round(f.x);
      const y = Math.round(f.y);

      const alpha =
        f.layer === 0
          ? 0.32 + this.intensity * 0.25
          : f.layer === 1
            ? 0.55 + this.intensity * 0.3
            : 0.78 + this.intensity * 0.2;

      ctx.fillStyle = `rgba(238, 246, 255, ${clamp(alpha, 0.2, 0.96).toFixed(2)})`;

      if (Math.abs(this.windSpeed) > 65 && f.layer >= 1) {
        const streakW = f.size + 2;
        ctx.fillRect(x, y, streakW, Math.max(1, f.size - 1));
      } else {
        ctx.fillRect(x, y, f.size, f.size);
      }
    }

    // 5. Spruzzi di neve bianco puro
    for (const sp of this.snowSplashes) {
      const alpha = clamp(sp.life / sp.maxLife, 0, 1);
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
      ctx.fillRect(Math.round(sp.x), Math.round(sp.y), sp.size, sp.size);
    }

    // 6. Scintille festive
    for (const s of this.sparkles) {
      const pulse = 0.5 + 0.5 * Math.sin(s.phase);
      if (pulse < 0.72) continue;
      ctx.globalAlpha = ((pulse - 0.72) / 0.28) * 0.85;
      ctx.fillStyle = s.color;
      ctx.fillRect(Math.round(s.x), Math.round(s.y), 2, 2);
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }
}