import { $ } from "./utils";

interface WaveBatchItem {
  el: HTMLElement;
  delay: number;
  cls: "wave-lit-r" | "wave-lit-l";
}

const reducedQuery = window.matchMedia
  ? window.matchMedia("(prefers-reduced-motion: reduce)")
  : null;
let isReduced = Boolean(reducedQuery && reducedQuery.matches);
if (reducedQuery && typeof reducedQuery.addEventListener === "function") {
  reducedQuery.addEventListener("change", (e) => {
    isReduced = Boolean(e.matches);
  });
}

let lastWaveTime = 0;
let activeRings = 0;
let waveToken = 0;

function isBlocked(): boolean {
  if (isReduced) return true;
  if (document.querySelector("dialog[open]")) return true;
  const sp = $("splashScreen");
  const kn = $("keynoteOverlay");
  if (sp && !sp.hidden) return true;
  if (kn && !kn.hidden) return true;
  return false;
}

function spawnOriginRing(x: number, y: number): void {
  if (activeRings >= 2) return;
  activeRings++;
  const ring = document.createElement("span");
  ring.className = "ripple-ring";
  ring.style.left = x + "px";
  ring.style.top = y + "px";
  document.body.appendChild(ring);

  let cleaned = false;
  function cleanup(): void {
    if (cleaned) return;
    cleaned = true;
    activeRings = Math.max(0, activeRings - 1);
    ring.remove();
  }
  ring.addEventListener("animationend", cleanup, { once: true });
  setTimeout(cleanup, 800);
}

function triggerShockwave(x: number, y: number): void {
  const now = performance.now();
  if (now - lastWaveTime < 260) return;
  lastWaveTime = now;

  spawnOriginRing(x, y);

  const targets = document.querySelectorAll<HTMLElement>(
    "#island, .appnav button:not([hidden]), " +
      "#scheduleView:not([hidden]) .hero, #scheduleView:not([hidden]) .b, " +
      "#homeworkView:not([hidden]) .hwcard, " +
      "#gradesView:not([hidden]) .grade-stat, " +
      "#lifeHabitsView:not([hidden]) .hwcard, " +
      "#lifeStatsView:not([hidden]) .grade-stat"
  );
  if (!targets.length) return;

  const vh = window.innerHeight || 800;
  const vw = window.innerWidth || 1200;
  const token = ++waveToken;
  const batch: WaveBatchItem[] = [];

  /* Passe 1 : lecture géométrique groupée (zéro layout thrashing) */
  for (let i = 0; i < targets.length; i++) {
    const el = targets[i];
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) continue;

    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const dist = Math.hypot(cx - x, cy - y);
    const delay = Math.min(520, Math.round(dist * 0.28));
    const cls = cx >= x ? "wave-lit-r" : "wave-lit-l";
    batch.push({ el, delay, cls });
  }

  if (!batch.length) return;

  /* Passe 2 : retrait propre puis ré-application au frame suivant */
  batch.forEach((item) => {
    item.el.classList.remove("wave-lit-r", "wave-lit-l");
  });

  requestAnimationFrame(() => {
    if (token !== waveToken) return;
    batch.forEach((item) => {
      item.el.style.setProperty("--wd", item.delay + "ms");
      item.el.classList.add(item.cls);
      setTimeout(() => {
        if (token === waveToken) {
          item.el.classList.remove("wave-lit-r", "wave-lit-l");
        }
      }, item.delay + 800);
    });
  });
}

export function setupShockwaveRipple(): void {
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button && e.button !== 0) return;
      if (isBlocked()) return;
      triggerShockwave(e.clientX, e.clientY);
    },
    { passive: true }
  );
}
