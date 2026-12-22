// Palette Master + generatore di varianti cromatiche procedurali
export const BASE_PALETTE = [
  [12, 14, 22],     // 0: nero / outline
  [36, 43, 58],     // 1: grigio scuro
  [88, 102, 124],   // 2: grigio medio
  [164, 182, 206],  // 3: ghiaccio / ombra neve
  [238, 246, 255],  // 4: bianco neve
  [19, 46, 68],     // 5: notte profonda
  [31, 82, 112],    // 6: cielo notturno
  [158, 28, 42],    // 7: rosso natalizio scuro
  [232, 58, 72],    // 8: rosso X-mas brillante
  [244, 194, 78],   // 9: oro / stelle
  [242, 198, 162],  // 10: carnagione chiara
  [196, 138, 98],   // 11: marrone caldo
  [112, 66, 42],    // 12: marrone terra
  [62, 36, 24],     // 13: marrone scuro
  [44, 118, 74],    // 14: verde abete / zombie verdone scuro
  [116, 194, 86],   // 15: verde acido / zombie verdone
  [46, 112, 168],   // 16: zombie blu
  [110, 214, 224],  // 17: ciano / acido
  [214, 78, 182],   // 18: magenta
  [255, 136, 56]    // 19: arancione / fiamme
];

export const PALETTE = BASE_PALETTE;

// Genera una palette derivata (es. shift di hue o variazione luminosità)
export function createProceduralPalette(hueShiftDeg = 0, brightnessScale = 1) {
  const rad = (hueShiftDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  return BASE_PALETTE.map(([r, g, b], idx) => {
    if (idx === 0 || idx === 4) return [r, g, b];

    const nr = r * (0.213 + cos * 0.787 - sin * 0.213)
             + g * (0.715 - cos * 0.715 - sin * 0.715)
             + b * (0.072 - cos * 0.072 + sin * 0.928);
    const ng = r * (0.213 - cos * 0.213 + sin * 0.143)
             + g * (0.715 + cos * 0.285 + sin * 0.140)
             + b * (0.072 - cos * 0.072 - sin * 0.283);
    const nb = r * (0.213 - cos * 0.213 - sin * 0.787)
             + g * (0.715 - cos * 0.715 + sin * 0.715)
             + b * (0.072 + cos * 0.928 + sin * 0.072);

    return [
      Math.min(255, Math.max(0, Math.round(nr * brightnessScale))),
      Math.min(255, Math.max(0, Math.round(ng * brightnessScale))),
      Math.min(255, Math.max(0, Math.round(nb * brightnessScale)))
    ];
  });
}

function colorDistanceSq(a, b) {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

export function nearestPaletteColor(rgb, customPalette = PALETTE) {
  let best = customPalette[0];
  let bestDist = Infinity;
  for (let i = 0; i < customPalette.length; i++) {
    const d = colorDistanceSq(rgb, customPalette[i]);
    if (d < bestDist) {
      bestDist = d;
      best = customPalette[i];
    }
  }
  return best;
}