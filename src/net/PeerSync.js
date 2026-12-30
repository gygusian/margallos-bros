export class PeerSync {
  constructor({ onSnapshot, onRemoteInput, onStatus } = {}) {
    this.peer = null;
    this.conn = null;
    this.role = "local"; // "local" | "host" | "guest"
    this.roomId = null;
    this.connected = false;

    this.onSnapshot = onSnapshot || (() => {});
    this.onRemoteInput = onRemoteInput || (() => {});
    this.onStatus = onStatus || (() => {});

    this.remoteInput = {
      left: false,
      right: false,
      up: false,
      down: false,
      atk1JustPressed: false,
      atk2Down: false,
      atk2JustReleased: false
    };
  }

  _generateRoomId() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "MB-";
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  hostRoom() {
    if (typeof window.Peer === "undefined") {
      this.onStatus("PeerJS non caricato");
      return null;
    }
    this.disconnect();
    this.role = "host";
    this.roomId = this._generateRoomId();
    this.onStatus(`Creazione stanza ${this.roomId}...`);

    this.peer = new window.Peer(this.roomId);
    this.peer.on("open", (id) => {
      this.onStatus(`Stanza: ${id} (in attesa di P2)`);
    });
    this.peer.on("connection", (conn) => {
      this.conn = conn;
      this._bindConnection(conn);
    });
    this.peer.on("error", (err) => {
      this.onStatus(`Errore Host: ${err.type || err.message}`);
    });

    return this.roomId;
  }

  joinRoom(roomId) {
    if (typeof window.Peer === "undefined") {
      this.onStatus("PeerJS non caricato");
      return;
    }
    this.disconnect();
    this.role = "guest";
    this.roomId = String(roomId || "").trim().toUpperCase();
    this.onStatus(`Connessione a ${this.roomId}...`);

    this.peer = new window.Peer();
    this.peer.on("open", () => {
      const conn = this.peer.connect(this.roomId, { reliable: false });
      this.conn = conn;
      this._bindConnection(conn);
    });
    this.peer.on("error", (err) => {
      this.onStatus(`Errore Guest: ${err.type || err.message}`);
    });
  }

  _bindConnection(conn) {
    conn.on("open", () => {
      this.connected = true;
      this.onStatus(this.role === "host" ? "P2 connesso!" : `Connesso a ${this.roomId}!`);
    });

    conn.on("data", (msg) => {
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "input" && this.role === "host") {
        this.remoteInput = { ...this.remoteInput, ...msg.data };
        this.onRemoteInput(this.remoteInput);
      } else if (msg.type === "snapshot" && this.role === "guest") {
        this.onSnapshot(msg.data);
      }
    });

    conn.on("close", () => {
      this.connected = false;
      this.onStatus("Connessione chiusa");
    });
  }

  sendSnapshot(snapshot) {
    if (this.role !== "host" || !this.connected || !this.conn) return;
    this.conn.send({ type: "snapshot", data: snapshot });
  }

  sendInput(inputState) {
    if (this.role !== "guest" || !this.connected || !this.conn) return;
    this.conn.send({ type: "input", data: inputState });
  }

  consumeRemoteTriggers() {
    const out = { ...this.remoteInput };
    this.remoteInput.atk1JustPressed = false;
    this.remoteInput.atk2JustReleased = false;
    return out;
  }

  disconnect() {
    try { this.conn?.close(); } catch (_) {}
    try { this.peer?.destroy(); } catch (_) {}
    this.conn = null;
    this.peer = null;
    this.connected = false;
    this.role = "local";
    this.roomId = null;
  }
}