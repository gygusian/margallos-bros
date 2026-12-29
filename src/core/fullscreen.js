const fsBtn = document.getElementById("btn-fullscreen");
const fsToast = document.getElementById("fs-toast");
let toastTimer = null;

function showFsToast(message, durationMs = 3600) {
  if (!fsToast) return;
  fsToast.textContent = message;
  fsToast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    fsToast.classList.remove("is-visible");
  }, durationMs);
}

function isInstalledWebApp() {
  return (
    window.navigator.standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches
  );
}

function isIosSafari() {
  const ua = navigator.userAgent;
  const isAppleTouch =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return isAppleTouch && !isInstalledWebApp();
}

function getFullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function syncFsUi() {
  const webApp = isInstalledWebApp();
  const nativeFs = Boolean(getFullscreenElement());
  const active = nativeFs || webApp || document.body.classList.contains("is-fs");

  document.body.classList.toggle("is-fs", active);

  if (!fsBtn) return;
  fsBtn.style.display = webApp ? "none" : "";
  fsBtn.textContent = active ? "⤢" : "⛶";
  fsBtn.setAttribute("aria-pressed", String(active));
  fsBtn.setAttribute("aria-label", active ? "Esci da schermo intero" : "Schermo intero");
  fsBtn.setAttribute("title", active ? "Esci da schermo intero" : "Schermo intero");
}

fsBtn?.addEventListener("click", async () => {
  const target = document.getElementById("game-shell") || document.documentElement;
  const currentFs = getFullscreenElement();

  try {
    if (currentFs) {
      await (document.exitFullscreen?.() || document.webkitExitFullscreen?.());
      document.body.classList.remove("is-fs");
      syncFsUi();
      return;
    }

    if (target.requestFullscreen) {
      await target.requestFullscreen({ navigationUI: "hide" });
      screen.orientation?.lock?.("landscape").catch(() => {});
      syncFsUi();
      return;
    }

    if (target.webkitRequestFullscreen) {
      target.webkitRequestFullscreen();
      syncFsUi();
      return;
    }
  } catch (_) {
    // Fallback sotto per Safari/iPadOS o contesti con restrizioni
  }

  const nextState = !document.body.classList.contains("is-fs");
  document.body.classList.toggle("is-fs", nextState);
  syncFsUi();

  if (nextState && isIosSafari()) {
    showFsToast("Su iPad/iPhone: Condividi → Aggiungi a Home per il vero schermo intero.");
  }
});

document.addEventListener("fullscreenchange", syncFsUi);
document.addEventListener("webkitfullscreenchange", syncFsUi);
syncFsUi();