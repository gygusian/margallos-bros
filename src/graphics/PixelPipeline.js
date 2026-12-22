import { PALETTE, nearestPaletteColor } from "../config/palette.js";

// Matrice Bayer 2x2 per un dithering leggero stile 16-bit
const BAYER_2X2 = [
  [0, 2],
  [3, 1]
];

/**
 * Converte un'immagine (HTMLImageElement o HTMLCanvasElement) in uno sprite pixelato
 * e quantizzato sulla PALETTE master, restituendo un <canvas> pronto all'uso.
 *
 * @param {HTMLImageElement|HTMLCanvasElement} sourceImg
 * @param {Object} opts
 * @param {number} opts.targetWidth - larghezza in pixel logici (es. 32, 48, 64)
 * @param {number} opts.targetHeight - altezza in pixel logici (se omessa, mantiene il rapporto)
 * @param {boolean} opts.useDithering - attiva il dithering Bayer 2x2
 * @param {number} opts.ditherStrength - intensità del dithering (default 18)
 * @param {number} opts.alphaThreshold - soglia alpha per tagliare bordi semi-trasparenti AI (0-255)
 */
export function pixelizeToPalette(sourceImg, opts = {}) {
  const {
    targetWidth = 48,
    targetHeight = null,
    useDithering = true,
    ditherStrength = 18,
    alphaThreshold = 128
  } = opts;

  const srcW = sourceImg.naturalWidth || sourceImg.width;
  const srcH = sourceImg.naturalHeight || sourceImg.height;
  const aspect = srcH / srcW;

  const w = Math.max(8, Math.round(targetWidth));
  const h = Math.max(8, Math.round(targetHeight ?? w * aspect));

  const workCanvas = document.createElement("canvas");
  workCanvas.width = w;
  workCanvas.height = h;
  const ctx = workCanvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(sourceImg, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const a = data[idx + 3];

      if (a < alphaThreshold) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
        continue;
      }

      let r = data[idx];
      let g = data[idx + 1];
      let b = data[idx + 2];

      if (useDithering) {
        const bayerVal = (BAYER_2X2[y & 1][x & 1] / 4 - 0.375) * ditherStrength;
        r = Math.min(255, Math.max(0, r + bayerVal));
        g = Math.min(255, Math.max(0, g + bayerVal));
        b = Math.min(255, Math.max(0, b + bayerVal));
      }

      const [pr, pg, pb] = nearestPaletteColor([r, g, b], PALETTE);
      data[idx] = pr;
      data[idx + 1] = pg;
      data[idx + 2] = pb;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return workCanvas;
}