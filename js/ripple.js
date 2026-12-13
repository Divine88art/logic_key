import { $ } from "./utils.js";

var reducedQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
var isReduced = !!(reducedQuery && reducedQuery.matches);
if (reducedQuery) {
 var onRm = function (e) { isReduced = !!e.matches; };
 if (reducedQuery.addEventListener) reducedQuery.addEventListener("change", onRm);
 else if (reducedQuery.addListener) reducedQuery.addListener(onRm);
}

var lastWaveTime = 0;
var activeRings = 0;
var waveToken = 0;

function isBlocked() {
 if (isReduced) return true;
 if (document.querySelector("dialog[open]")) return true;
 var sp = $("splashScreen"), kn = $("keynoteOverlay");
 if (sp && !sp.hidden) return true;
 if (kn && !kn.hidden) return true;
 return false;
}

function spawnOriginRing(x, y) {
 if (activeRings >= 2) return;
 activeRings++;
 var ring = document.createElement("span");
 ring.className = "ripple-ring";
 ring.style.left = x + "px";
 ring.style.top = y + "px";
 document.body.appendChild(ring);

 var cleaned = false;
 function cleanup() {
  if (cleaned) return;
  cleaned = true;
  activeRings = Math.max(0, activeRings - 1);
  ring.remove();
 }
 ring.addEventListener("animationend", cleanup, { once: true });
 setTimeout(cleanup, 800);
}

function triggerShockwave(x, y) {
 var now = performance.now();
 if (now - lastWaveTime < 260) return;
 lastWaveTime = now;

 spawnOriginRing(x, y);

 var targets = document.querySelectorAll(
  "#island, .appnav button:not([hidden]), " +
  "#scheduleView:not([hidden]) .hero, #scheduleView:not([hidden]) .b, " +
  "#homeworkView:not([hidden]) .hwcard, " +
  "#gradesView:not([hidden]) .grade-stat, " +
  "#lifeHabitsView:not([hidden]) .hwcard, " +
  "#lifeStatsView:not([hidden]) .grade-stat"
 );
 if (!targets.length) return;

 var vh = window.innerHeight || 800;
 var vw = window.innerWidth || 1200;
 var token = ++waveToken;
 var batch = [];

 /* Passe 1 : lecture géométrique groupée (zéro layout thrashing) */
 for (var i = 0; i < targets.length; i++) {
  var el = targets[i];
  var rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) continue;
  if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) continue;

  var cx = rect.left + rect.width * 0.5;
  var cy = rect.top + rect.height * 0.5;
  var dist = Math.hypot(cx - x, cy - y);
  var delay = Math.min(520, Math.round(dist * 0.28));
  var cls = cx >= x ? "wave-lit-r" : "wave-lit-l";
  batch.push({ el: el, delay: delay, cls: cls });
 }

 if (!batch.length) return;

 /* Passe 2 : retrait propre puis ré-application au frame suivant */
 batch.forEach(function (item) {
  item.el.classList.remove("wave-lit-r", "wave-lit-l");
 });

 requestAnimationFrame(function () {
  if (token !== waveToken) return;
  batch.forEach(function (item) {
   item.el.style.setProperty("--wd", item.delay + "ms");
   item.el.classList.add(item.cls);
   setTimeout(function () {
    if (token === waveToken) {
     item.el.classList.remove("wave-lit-r", "wave-lit-l");
    }
   }, item.delay + 800);
  });
 });
}

export function setupShockwaveRipple() {
 document.addEventListener("pointerdown", function (e) {
  if (e.button && e.button !== 0) return;
  if (isBlocked()) return;
  triggerShockwave(e.clientX, e.clientY);
 }, { passive: true });
}
