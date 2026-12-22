// Generatore meteo pixel-art per Margallo's Bros (60 FPS, zero blur/readback)
// Gestisce intensità variabile (da pochi fiocchi a bufera), cambio vento e raffiche.

const WEATHER_MODES = [
  { id: "flurries", label: "POCHI FIOCCHI", targetIntensity: 0.24, targetWind: 10,  duration: [9, 15] },
  { id: "snow",     label: "NEVICATA",      targetIntensity: 0.62, targetWind: 28,  duration: [10, 17] },
  { id: "gust",     label: "RAFFICA",       targetIntensity: 0.85, targetWind: 68,  duration: [6, 11] },
  { id: "blizzard", label: "BUFERA",        targetIntensity: 1.0,  targetWind: 105, duration: [5, 9] }
];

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
    this.maxFlakes = opts.maxFlakes ?? 130;

    this.flakes = [];
    this.mode = WEATHER_MODES[1];
    this.intensity = 0.62;
    this.targetIntensity = 0.62;

    this.windDir = Math.random() < 0.5 ? -1 : 1;
    this.targetWindDir = this.windDir;
    this.windSpeed = 24 * this.windDir;
    this.targetWindSpeed = this.windSpeed;

    this.shiftTimer = randRange(8, 14);
    this.gustPhase = Math.random() * Math.PI * 2;
    this.gustStrength = 0;

    this.initFlakes();
  }

  initFlakes() {
    this.flakes = Array.from({ length: this.maxFlakes }, (_, i) => {
      const layerRoll = i / this.maxFlakes;
      const layer = layerRoll < 0.55 ? 0 : layerRoll < 0.88 ? 1 : 2;
      const size = layer === 0 ? 1 : layer === 1 ? 2 : 3;
      const baseFall = layer === 0 ? 18 : layer === 1 ? 32 : 52;
      const parallax = layer === 0 ? 0.55 : layer === 1 ? 0.95 : 1.35;

      return {
        x: Math.random() * this.w,
        y: Math.random() * this.h,
        size,
        layer,
        parallax,
        fallSpeed: baseFall * randRange(0.8, 1.25),
        phase: Math.random() * Math.PI * 2,
        wobbleAmp: layer === 2 ? randRange(8, 16) : randRange(4, 10)
      };
    });
  }

  reset() {
    this.pickNextWeather(true);
    this.intensity = this.targetIntensity;
    this.windDir = this.targetWindDir;
    this.windSpeed = this.targetWindSpeed;
    this.gustStrength = 0;
    for (const f of this.flakes) {
      f.x = Math.random() * this.w;
      f.y = Math.random() * this.h;
    }
  }

  setMode(modeId) {
    const found = WEATHER_MODES.find((m) => m.id === modeId);
    if (!found) return;
    this.mode = found;
    this.targetIntensity = found.targetIntensity;
    this.targetWindSpeed = found.targetWind * this.windDir;
    this.shiftTimer = randRange(found.duration[0], found.duration[1]);
  }

  pickNextWeather(allowCalmFlip = false) {
    // Peso maggiore a fiocchi leggeri e neve media, così la bufera resta un picco
    const roll = Math.random();
    if (roll < 0.34) this.mode = WEATHER_MODES[0];
    else if (roll < 0.72) this.mode = WEATHER_MODES[1];
    else if (roll < 0.9) this.mode = WEATHER_MODES[2];
    else this.mode = WEATHER_MODES[3];

    // Cambio di direzione del vento (con possibile inversione netta o calma)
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

  update(dt) {
    const safeDt = clamp(dt, 0.001, 0.05);
    this.shiftTimer -= safeDt;
    if (this.shiftTimer <= 0) {
      this.pickNextWeather(false);
    }

    // Transizione graduale di intensità e vento
    const blend = Math.min(1, safeDt * 0.95);
    this.intensity += (this.targetIntensity - this.intensity) * blend;
    this.windSpeed += (this.targetWindSpeed - this.windSpeed) * blend;

    // Onda di raffica legata all'intensità corrente
    this.gustPhase += safeDt * (1.2 + this.intensity * 2.1);
    const targetGust = Math.sin(this.gustPhase) * (6 + this.intensity * 24);
    this.gustStrength += (targetGust - this.gustStrength) * Math.min(1, safeDt * 2.5);

    const effectiveWind = this.windSpeed + this.gustStrength;
    const fallBoost = 0.65 + this.intensity * 0.75;

    for (const f of this.flakes) {
      const sway = Math.cos(this.gustPhase * 1.4 + f.phase) * f.wobbleAmp * 0.35;
      f.x += (effectiveWind * f.parallax + sway) * safeDt;
      f.y += f.fallSpeed * fallBoost * safeDt;

      if (f.x < -6) f.x = this.w + 6;
      else if (f.x > this.w + 6) f.x = -6;

      if (f.y > this.h + 4) {
        f.y = -4;
        f.x = Math.random() * this.w;
      }
    }
  }

  draw(ctx) {
    const activeCount = Math.max(6, Math.round(this.flakes.length * this.intensity));
    const isBlizzard = this.intensity > 0.78;

    ctx.save();

    // Leggero velo atmosferico solo durante le raffiche/bufere più forti
    if (isBlizzard) {
      const veilAlpha = (this.intensity - 0.78) * 0.45;
      ctx.fillStyle = `rgba(210, 232, 255, ${veilAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }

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
        // Piccola scia diagonale quando il vento è forte
        const streakW = f.size + 2;
        ctx.fillRect(x, y, streakW, Math.max(1, f.size - 1));
      } else {
        ctx.fillRect(x, y, f.size, f.size);
      }
    }

    ctx.restore();
  }

  getDebugState() {
    return {
      mode: this.mode.id,
      intensity: Number(this.intensity.toFixed(2)),
      windSpeed: Math.round(this.windSpeed + this.gustStrength),
      nextShiftIn: Number(this.shiftTimer.toFixed(1))
    };
  }
}