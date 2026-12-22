const KEY_MAP = {
  KeyA: "P1_LEFT", KeyD: "P1_RIGHT", KeyW: "P1_UP", KeyS: "P1_DOWN",
  KeyF: "P1_ATK1", KeyG: "P1_ATK2",
  ArrowLeft: "P2_LEFT", ArrowRight: "P2_RIGHT", ArrowUp: "P2_UP", ArrowDown: "P2_DOWN",
  KeyK: "P2_ATK1", KeyL: "P2_ATK2",
  Enter: "START", Space: "START", Escape: "BACK", Digit1: "MODE_1P", Digit2: "MODE_2P"
};

export class InputManager {
  constructor({ onPress, onRelease } = {}) {
    this.state = new Set();
    this.onPress = onPress;
    this.onRelease = onRelease;
    this._bindKeyboard();
  }

  setAction(action, pressed) {
    if (!action) return;
    const wasDown = this.state.has(action);
    if (pressed && !wasDown) {
      this.state.add(action);
      this.onPress?.(action);
    } else if (!pressed && wasDown) {
      this.state.delete(action);
      this.onRelease?.(action);
    }
  }

  isDown(action) { return this.state.has(action); }

  bindActionButtons(root = document) {
    root.querySelectorAll("[data-action]").forEach((el) => {
      const action = el.dataset.action;
      const down = (e) => { e.preventDefault(); el.classList.add("is-active"); this.setAction(action, true); };
      const up = (e) => { e.preventDefault(); el.classList.remove("is-active"); this.setAction(action, false); };
      el.addEventListener("pointerdown", down);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
      el.addEventListener("pointerleave", up);
    });
  }

  _bindKeyboard() {
    window.addEventListener("keydown", (e) => {
      const action = KEY_MAP[e.code];
      if (!action) return;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
      this.setAction(action, true);
    });
    window.addEventListener("keyup", (e) => {
      const action = KEY_MAP[e.code];
      if (action) this.setAction(action, false);
    });
  }
}
