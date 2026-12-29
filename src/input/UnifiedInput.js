const KEY_TO_ACTION = {
  // Player 1
  KeyA: "P1_LEFT",
  KeyD: "P1_RIGHT",
  KeyW: "P1_UP",
  KeyS: "P1_DOWN",
  KeyF: "P1_ATK1",
  KeyZ: "P1_ATK1",
  KeyG: "P1_ATK2",
  KeyX: "P1_ATK2",

  // Player 2
  ArrowLeft: "P2_LEFT",
  ArrowRight: "P2_RIGHT",
  ArrowUp: "P2_UP",
  ArrowDown: "P2_DOWN",
  KeyK: "P2_ATK1",
  KeyM: "P2_ATK1",
  KeyL: "P2_ATK2",
  Comma: "P2_ATK2",

  // Menu / Extra
  Enter: "UI_CONFIRM",
  Space: "UI_CONFIRM",
  Escape: "UI_BACK",
  Digit1: "MODE_1P",
  Digit2: "MODE_2P",
  KeyT: "DEBUG_BONUS",
  KeyY: "UI_YES",
  KeyN: "UI_NO",
  KeyR: "UI_RESTART"
};

export class UnifiedInput {
  constructor() {
    this.down = new Set();
    this.prevDown = new Set();
    this.pressed = new Set();
    this.released = new Set();
    this._bound = false;
  }

  bind(root = document) {
    if (this._bound) return;
    this._bound = true;

    const setBtnActive = (action, isActive) => {
      root.querySelectorAll(`[data-action="${action}"]`).forEach((b) => {
        b.classList.toggle("is-active", isActive);
      });
    };

    window.addEventListener("keydown", (e) => {
      const action = KEY_TO_ACTION[e.code];
      if (!action) return;
      e.preventDefault();
      this.down.add(action);
      setBtnActive(action, true);
    });

    window.addEventListener("keyup", (e) => {
      const action = KEY_TO_ACTION[e.code];
      if (!action) return;
      this.down.delete(action);
      setBtnActive(action, false);
    });

    window.addEventListener("blur", () => {
      this.down.clear();
      root.querySelectorAll("[data-action].is-active").forEach((b) => {
        b.classList.remove("is-active");
      });
      root.querySelectorAll(".dpad.is-dragging").forEach((d) => {
        d.classList.remove("is-dragging");
        d.style.removeProperty("--stick-x");
      });
      root.querySelectorAll(".player-pad.is-moving-pad").forEach((pad) => {
        pad.classList.remove("is-moving-pad");
      });
    });

    // Pulsanti normali (esclusi quelli dentro .dpad e la maniglia .pad-handle)
    const activePointers = new Map();
    root.querySelectorAll("[data-action]").forEach((btn) => {
      if (btn.closest(".dpad") || btn.classList.contains("pad-handle")) return;
      const action = btn.dataset.action;
      if (!action) return;

      const onDown = (e) => {
        e.preventDefault();
        try {
          btn.setPointerCapture?.(e.pointerId);
        } catch (_) {}
        if (!activePointers.has(e.pointerId)) {
          activePointers.set(e.pointerId, { btn, action });
          btn.classList.add("is-active");
          this.down.add(action);
        }
      };

      const onUp = (e) => {
        const entry = activePointers.get(e.pointerId);
        if (!entry) return;
        activePointers.delete(e.pointerId);
        entry.btn.classList.remove("is-active");
        this.down.delete(entry.action);
      };

      btn.addEventListener("pointerdown", onDown);
      btn.addEventListener("pointerup", onUp);
      btn.addEventListener("pointercancel", onUp);
      btn.addEventListener("lostpointercapture", onUp);
    });

    // Drag della leva rossa dentro ogni .dpad
    root.querySelectorAll(".dpad").forEach((dpad) => {
      const leftBtn = dpad.querySelector("button:first-of-type");
      const rightBtn = dpad.querySelector("button:last-of-type");
      const leftAction = leftBtn?.dataset.action;
      const rightAction = rightBtn?.dataset.action;
      if (!leftAction || !rightAction) return;

      let pointerId = null;
      let startX = 0;

      const updateStick = (clientX) => {
        const rect = dpad.getBoundingClientRect();
        const maxTravel = Math.max(12, rect.width * 0.22);
        const dx = Math.max(-maxTravel, Math.min(maxTravel, clientX - startX));
        const deadzone = Math.max(6, maxTravel * 0.25);

        dpad.style.setProperty("--stick-x", `${dx.toFixed(1)}px`);

        const goLeft = dx < -deadzone;
        const goRight = dx > deadzone;

        leftBtn.classList.toggle("is-active", goLeft);
        rightBtn.classList.toggle("is-active", goRight);

        if (goLeft) this.down.add(leftAction);
        else this.down.delete(leftAction);

        if (goRight) this.down.add(rightAction);
        else this.down.delete(rightAction);
      };

      const releaseStick = () => {
        pointerId = null;
        dpad.classList.remove("is-dragging");
        dpad.style.removeProperty("--stick-x");
        leftBtn.classList.remove("is-active");
        rightBtn.classList.remove("is-active");
        this.down.delete(leftAction);
        this.down.delete(rightAction);
      };

      dpad.addEventListener("pointerdown", (e) => {
        if (pointerId !== null) return;
        e.preventDefault();
        pointerId = e.pointerId;
        const rect = dpad.getBoundingClientRect();
        startX = rect.left + rect.width / 2;
        dpad.classList.add("is-dragging");
        try {
          dpad.setPointerCapture?.(e.pointerId);
        } catch (_) {}
        updateStick(e.clientX);
      });

      dpad.addEventListener("pointermove", (e) => {
        if (e.pointerId !== pointerId) return;
        updateStick(e.clientX);
      });

      const onUp = (e) => {
        if (e.pointerId === pointerId) releaseStick();
      };

      dpad.addEventListener("pointerup", onUp);
      dpad.addEventListener("pointercancel", onUp);
      dpad.addEventListener("lostpointercapture", onUp);
    });

    // Drag della plancia tramite micro-maniglia .pad-handle (con clamp dentro il viewport)
    root.querySelectorAll(".player-pad").forEach((pad) => {
      const handle = pad.querySelector(".pad-handle");
      if (!handle) return;

      let dragId = null;
      let startX = 0;
      let startY = 0;
      let baseX = 0;
      let baseY = 0;
      let curX = 0;
      let curY = 0;

      const clampPadPosition = (dx, dy) => {
        const rect = pad.getBoundingClientRect();
        const padW = rect.width || 180;
        const padH = rect.height || 80;
        const margin = 8;
        const minX = margin - (rect.left - curX);
        const maxX = window.innerWidth - margin - padW - (rect.left - curX);
        const minY = margin - (rect.top - curY);
        const maxY = window.innerHeight - margin - padH - (rect.top - curY);

        return {
          x: Math.max(minX, Math.min(maxX, dx)),
          y: Math.max(minY, Math.min(maxY, dy))
        };
      };

      handle.addEventListener("pointerdown", (e) => {
        if (dragId !== null) return;
        e.preventDefault();
        e.stopPropagation();
        dragId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        baseX = curX;
        baseY = curY;
        pad.classList.add("is-moving-pad");
        try {
          handle.setPointerCapture?.(e.pointerId);
        } catch (_) {}
      });

      handle.addEventListener("pointermove", (e) => {
        if (e.pointerId !== dragId) return;
        const rawX = baseX + (e.clientX - startX);
        const rawY = baseY + (e.clientY - startY);
        const clamped = clampPadPosition(rawX, rawY);
        curX = clamped.x;
        curY = clamped.y;
        pad.style.setProperty("--pad-x", `${curX.toFixed(1)}px`);
        pad.style.setProperty("--pad-y", `${curY.toFixed(1)}px`);
      });

      const stopPadDrag = (e) => {
        if (e.pointerId !== dragId) return;
        dragId = null;
        pad.classList.remove("is-moving-pad");
      };

      handle.addEventListener("pointerup", stopPadDrag);
      handle.addEventListener("pointercancel", stopPadDrag);
      handle.addEventListener("lostpointercapture", stopPadDrag);
    });
  }

  update() {
    this.pressed.clear();
    this.released.clear();

    for (const action of this.down) {
      if (!this.prevDown.has(action)) this.pressed.add(action);
    }
    for (const action of this.prevDown) {
      if (!this.down.has(action)) this.released.add(action);
    }

    this.prevDown = new Set(this.down);
  }

  isDown(action) {
    return this.down.has(action);
  }

  justPressed(action) {
    return this.pressed.has(action);
  }

  justReleased(action) {
    return this.released.has(action);
  }
}