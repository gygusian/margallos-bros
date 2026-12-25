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
    });

    const activePointers = new Map();
    root.querySelectorAll("[data-action]").forEach((btn) => {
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