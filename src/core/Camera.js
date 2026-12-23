export class Camera {
  constructor({ viewWidth = 480, viewHeight = 360 } = {}) {
    this.viewWidth = viewWidth;
    this.viewHeight = viewHeight;
    this.x = 0;
    this.y = 0;
    this.mode = "fixed"; // "fixed" | "follow" | "tether" | "split-x"
    this.bounds = { width: viewWidth, height: viewHeight };
    this.smoothing = 0.14;
  }

  configure(cameraConfig = {}, bounds = {}) {
    this.mode = cameraConfig.mode || "fixed";
    this.smoothing = cameraConfig.smoothing ?? 0.14;
    this.bounds = {
      width: bounds.width ?? this.viewWidth,
      height: bounds.height ?? this.viewHeight
    };
    this.x = 0;
    this.y = 0;
  }

  update(targets = []) {
    if (this.mode === "fixed" || targets.length === 0) {
      this.x = 0;
      this.y = 0;
      return;
    }

    let targetX = 0;
    let targetY = 0;

    if (this.mode === "follow" || targets.length === 1) {
      targetX = targets[0].x;
      targetY = targets[0].y;
    } else if (this.mode === "tether") {
      targetX = targets.reduce((sum, t) => sum + t.x, 0) / targets.length;
      targetY = targets.reduce((sum, t) => sum + t.y, 0) / targets.length;
    }

    const desiredX = targetX - this.viewWidth / 2;
    const desiredY = targetY - this.viewHeight / 2;

    this.x += (desiredX - this.x) * this.smoothing;
    this.y += (desiredY - this.y) * this.smoothing;

    const maxX = Math.max(0, this.bounds.width - this.viewWidth);
    const maxY = Math.max(0, this.bounds.height - this.viewHeight);
    this.x = Math.max(0, Math.min(maxX, this.x));
    this.y = Math.max(0, Math.min(maxY, this.y));
  }

  apply(ctx) {
    ctx.save();
    ctx.translate(-Math.round(this.x), -Math.round(this.y));
  }

  reset(ctx) {
    ctx.restore();
  }
}