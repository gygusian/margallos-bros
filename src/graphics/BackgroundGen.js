// Generatore di stanza-labirinto minimal/buia con muri a mattoni e varchi (stile reference)

export class BackgroundGen {
  constructor(width = 480, height = 270, groundY = 236) {
    this.W = width;
    this.H = height;
    this.groundY = groundY;
    this.themeIndex = 0;

    this.themes = [
      {
        bg: "#090d14",
        grid: "#111a26",
        brickDark: "#4a2319",
        brickMid: "#7d3824",
        brickLight: "#a44d31",
        mortar: "#181012",
        moss: "#2c764a",
        frost: "#6ed6e0"
      },
      {
        bg: "#070c12",
        grid: "#0f1c29",
        brickDark: "#243b4a",
        brickMid: "#395c70",
        brickLight: "#558299",
        mortar: "#0d151d",
        moss: "#2e70a8",
        frost: "#eef6ff"
      },
      {
        bg: "#0b0c10",
        grid: "#161922",
        brickDark: "#3a291e",
        brickMid: "#634532",
        brickLight: "#876046",
        mortar: "#14100e",
        moss: "#70422a",
        frost: "#f4c24e"
      }
    ];

    // Schema labirinto con varchi (in coordinate logiche 480x270)
    this.mazeBlocks = [
      // Pilastri / muri verticali a labirinto
      { x: 96,  y: 124, w: 28, h: 112 },
      { x: 212, y: 56,  w: 24, h: 88  },
      { x: 332, y: 112, w: 28, h: 124 },
      // Muri / tramezzi orizzontali con varchi
      { x: 18,  y: 164, w: 54, h: 16  },
      { x: 146, y: 144, w: 66, h: 16  },
      { x: 256, y: 176, w: 58, h: 16  },
      { x: 382, y: 152, w: 80, h: 16  }
    ];

    // Piccole "finestre" vuote dentro i muri più grandi (stile mattoni con buchi)
    this.cutouts = [
      { x: 104, y: 168, w: 12, h: 14 },
      { x: 340, y: 156, w: 12, h: 14 }
    ];
  }

  randomizeTheme() {
    this.themeIndex = (this.themeIndex + 1) % this.themes.length;
  }

  getTheme() {
    return this.themes[this.themeIndex];
  }

  // Espone i blocchi del labirinto se vuoi usarli anche per collisioni/arrampicata
  getMazeBlocks() {
    return this.mazeBlocks;
  }

  drawBrickRect(ctx, x, y, w, h, theme, withMoss = true) {
    const brickW = 12;
    const brickH = 6;

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    ctx.fillStyle = theme.mortar;
    ctx.fillRect(x, y, w, h);

    let row = 0;
    for (let by = y; by < y + h; by += brickH) {
      const offset = (row % 2) * (brickW / 2);
      for (let bx = x - offset; bx < x + w; bx += brickW) {
        const tone = ((row * 3 + Math.floor((bx + offset) / brickW)) % 5);
        ctx.fillStyle =
          tone === 0 ? theme.brickLight : tone < 3 ? theme.brickMid : theme.brickDark;
        ctx.fillRect(bx + 1, by + 1, brickW - 2, brickH - 2);

        // Evidenziazione superiore su ogni mattone
        ctx.fillStyle = theme.brickLight;
        ctx.fillRect(bx + 1, by + 1, brickW - 2, 1);
      }
      row++;
    }

    if (withMoss) {
      ctx.fillStyle = theme.moss;
      for (let mx = x; mx < x + w; mx += 14) {
        if (((mx + y) & 1) === 0) {
          ctx.fillRect(mx, y, 7, 2);
        }
      }
    }

    // Bordo sottile di lettura sul labirinto
    ctx.strokeStyle = theme.frost;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    ctx.restore();
  }

  draw(ctx, time = 0) {
    const theme = this.getTheme();

    // Sfondo buio e minimal
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, this.W, this.H);

    // Griglia debolissima stile schema tecnico
    ctx.strokeStyle = theme.grid;
    ctx.lineWidth = 1;
    for (let x = 0; x < this.W; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, this.groundY);
      ctx.stroke();
    }
    for (let y = 0; y < this.groundY; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(this.W, y + 0.5);
      ctx.stroke();
    }

    // Muri del labirinto con mattoni
    for (const blk of this.mazeBlocks) {
      this.drawBrickRect(ctx, blk.x, blk.y, blk.w, blk.h, theme, true);
    }

    // Varchi / finestre scavate nei muri per dare respiro visivo
    for (const hole of this.cutouts) {
      ctx.fillStyle = theme.bg;
      ctx.fillRect(hole.x, hole.y, hole.w, hole.h);
      ctx.strokeStyle = theme.brickDark;
      ctx.lineWidth = 1;
      ctx.strokeRect(hole.x + 0.5, hole.y + 0.5, hole.w - 1, hole.h - 1);
    }

    // Pavimento a mattoni in basso
    this.drawBrickRect(ctx, 0, this.groundY, this.W, this.H - this.groundY, theme, true);

    // Sottile linea di luce/brina sul pavimento
    const pulse = 0.35 + Math.sin(time * 2) * 0.1;
    ctx.fillStyle = theme.frost;
    ctx.globalAlpha = pulse;
    ctx.fillRect(0, this.groundY, this.W, 1);
    ctx.globalAlpha = 1;
  }
}

export function drawFoodItem(ctx, item, x, y, time = 0) {
  if (!item) return;

  const id = String(item.id || item.label || item.shape || "").toLowerCase();
  const bob = Math.round(Math.sin(time * 5 + x * 0.1) * 1.5);
  const px = Math.round(x);
  const py = Math.round(y) + bob;

  ctx.save();

  // Ombra morbida sotto il pickup
  ctx.fillStyle = "rgba(12, 14, 22, 0.45)";
  ctx.fillRect(px + 1, py + 10, 9, 2);

  if (id.includes("burger") || id.includes("hamburger")) {
    ctx.fillStyle = "#0c0e16";
    ctx.fillRect(px, py + 1, 11, 9);
    ctx.fillStyle = "#e59a3c";
    ctx.fillRect(px + 1, py + 2, 9, 3);
    ctx.fillStyle = "#fff1c2";
    ctx.fillRect(px + 3, py + 3, 1, 1);
    ctx.fillRect(px + 7, py + 3, 1, 1);

    ctx.fillStyle = "#52b74a";
    ctx.fillRect(px + 1, py + 5, 9, 1);
    ctx.fillStyle = "#f7d046";
    ctx.fillRect(px + 1, py + 6, 9, 1);

    ctx.fillStyle = "#5c2b1a";
    ctx.fillRect(px + 1, py + 7, 9, 2);

    ctx.fillStyle = "#c97a2b";
    ctx.fillRect(px + 1, py + 8, 9, 2);
  } else if (id.includes("sword") || id.includes("pesce") || id.includes("fish") || id === "fin") {
    // Fetta di pesce spada a sezione (stile bistecca) con carne rosa/salmone e osso bianco
    ctx.fillStyle = "#0c0e16";
    ctx.fillRect(px, py + 1, 12, 9);
    ctx.fillRect(px + 1, py, 10, 11);

    ctx.fillStyle = "#e88b84";
    ctx.fillRect(px + 1, py + 1, 10, 9);
    ctx.fillStyle = "#f7b5ad";
    ctx.fillRect(px + 2, py + 2, 8, 6);

    ctx.fillStyle = "#cf6760";
    ctx.fillRect(px + 2, py + 4, 2, 1);
    ctx.fillRect(px + 8, py + 6, 2, 1);

    ctx.fillStyle = "#2b475c";
    ctx.fillRect(px + 1, py + 1, 1, 9);
    ctx.fillRect(px + 10, py + 1, 1, 9);
    ctx.fillRect(px + 2, py + 9, 8, 1);

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(px + 5, py + 2, 2, 7);
    ctx.fillRect(px + 4, py + 4, 4, 3);
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(px + 5, py + 5, 2, 1);
  } else if (id.includes("milk") || id.includes("latte") || id === "bottle") {
    ctx.fillStyle = "#0c0e16";
    ctx.fillRect(px + 1, py, 8, 11);

    ctx.fillStyle = "#d9e4f0";
    ctx.fillRect(px + 2, py + 1, 6, 2);
    ctx.fillStyle = "#4da3e0";
    ctx.fillRect(px + 4, py + 1, 2, 2);

    ctx.fillStyle = "#f7fbff";
    ctx.fillRect(px + 2, py + 3, 6, 7);

    ctx.fillStyle = "#3b82f6";
    ctx.fillRect(px + 2, py + 5, 6, 3);
    ctx.fillStyle = "#eef6ff";
    ctx.fillRect(px + 3, py + 6, 4, 1);
  } else if (id.includes("cola") || id.includes("coke") || id.includes("soda")) {
    ctx.fillStyle = "#0c0e16";
    ctx.fillRect(px + 1, py, 9, 11);
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(px + 2, py + 1, 7, 1);
    ctx.fillStyle = "#d91c24";
    ctx.fillRect(px + 2, py + 2, 7, 7);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(px + 2, py + 5, 7, 2);
    ctx.fillStyle = "#d91c24";
    ctx.fillRect(px + 3, py + 5, 5, 1);
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(px + 2, py + 9, 7, 1);
  } else if (id.includes("chicken") || id.includes("pollo") || id.includes("drumstick")) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(px, py + 6, 4, 3);
    ctx.fillStyle = "#0c0e16";
    ctx.fillRect(px + 2, py + 1, 9, 9);
    ctx.fillStyle = "#c86d24";
    ctx.fillRect(px + 3, py + 2, 7, 7);
    ctx.fillStyle = "#f2a948";
    ctx.fillRect(px + 4, py + 3, 5, 3);
    ctx.fillStyle = "#8a4214";
    ctx.fillRect(px + 4, py + 7, 5, 2);
  } else if (id.includes("cucumber") || id.includes("cetriolo")) {
    ctx.fillStyle = "#0c0e16";
    ctx.fillRect(px, py + 3, 12, 6);
    ctx.fillStyle = "#4ea846";
    ctx.fillRect(px + 1, py + 4, 10, 4);
    ctx.fillStyle = "#74c256";
    ctx.fillRect(px + 2, py + 4, 8, 2);
    ctx.fillStyle = "#2c764a";
    ctx.fillRect(px + 4, py + 6, 1, 2);
    ctx.fillRect(px + 8, py + 6, 1, 2);
  } else if (id.includes("egg") || id.includes("uovo") || id.includes("tegamino")) {
    ctx.fillStyle = "#0c0e16";
    ctx.fillRect(px + 1, py + 2, 10, 8);
    ctx.fillStyle = "#f7fbff";
    ctx.fillRect(px + 2, py + 3, 8, 6);
    ctx.fillStyle = "#dce8f5";
    ctx.fillRect(px + 3, py + 7, 6, 2);
    ctx.fillStyle = "#f4c24e";
    ctx.fillRect(px + 4, py + 4, 4, 4);
    ctx.fillStyle = "#fff1c2";
    ctx.fillRect(px + 5, py + 5, 1, 1);
  } else {
    ctx.fillStyle = "#0c0e16";
    ctx.fillRect(px - 1, py - 1, 12, 12);
    ctx.fillStyle = item.color || "#74c256";
    ctx.fillRect(px, py, 10, 10);
    ctx.fillStyle = item.accentColor || "#f4c24e";
    ctx.fillRect(px + 2, py + 2, 6, 4);
  }

  ctx.restore();
}