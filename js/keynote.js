import { $ } from "./utils.js";
import { SoundEngine } from "./audio.js";

export var APP_MAJOR_VERSION = "2.0.0";
var MAJOR_VERSION_KEY = "edt-major-version";

var SCENES = [
 {
  theme: "theme-light",
  kicker: "Bumball Studios Craft présente",
  title: "My EDT 2.0",
  sub: "Une nouvelle génération : deux univers, une capsule Dynamic Island et des analyses en temps réel.",
  html:
   "<div class='kn-mock-pill'><span>🎓</span><span>Nouveautés majeures · v" + APP_MAJOR_VERSION + "</span><span class='kn-cursor'>👆</span></div>"
 },
 {
  theme: "theme-green",
  kicker: "Inspiré du geste naturel",
  title: "Capsule Dynamic Island",
  sub: "Appui court pour voir ton cours actif et la priorité du moment. Appui long pour basculer avec effet glitch vers l’univers Libre & Habitudes.",
  html:
   "<div class='kn-bento'>" +
   "<div class='kn-card' style='animation-delay:.05s'><span>👆</span><strong>Tap court</strong><small>Infos &amp; recommandation</small></div>" +
   "<div class='kn-card' style='animation-delay:.15s'><span>⚡</span><strong>Appui long</strong><small>Glitch zoom-in</small></div>" +
   "<div class='kn-card' style='animation-delay:.25s'><span>🌿</span><strong>7 jours</strong><small>Habitudes &amp; séries</small></div>" +
   "</div>"
 },
 {
  theme: "",
  kicker: "Organisation augmentée",
  title: "6 jours Scolaire · TP & MEL séparés",
  sub: "Planifie tes TD du Samedi d’un simple clic, et suis TP et MEL séparément dans tes devoirs, notes et recommandations.",
  html:
   "<div class='kn-bento'>" +
   "<div class='kn-card' style='animation-delay:.05s'><span>📅</span><strong>Lundi → Samedi</strong><small>Ajout direct au clic</small></div>" +
   "<div class='kn-card' style='animation-delay:.15s'><span>🔧 / 📏</span><strong>TP &amp; MEL</strong><small>Notes &amp; devoirs distincts</small></div>" +
   "<div class='kn-card' style='animation-delay:.25s'><span>📲</span><strong>PWA + MàJ</strong><small>Install &amp; mise à jour 1 clic</small></div>" +
   "</div>"
 },
 {
  theme: "theme-amoled",
  kicker: "Moteur semestriel & charge mentale",
  title: "Diagnostic dès la 1re note",
  sub: "Formule (MoyInterros + Devoir 1 + Devoir 2) / 3 × Coef., trajectoire interros/devoirs et alerte surcharge Univers 1 × Univers 2.",
  html:
   "<div class='kn-counter' id='knCounter'>00,00/20</div>" +
   "<div class='kn-bento'>" +
   "<div class='kn-card' style='animation-delay:.1s'><span>📝</span><strong>Interros</strong><small>Moyenne auto illimitée</small></div>" +
   "<div class='kn-card' style='animation-delay:.2s'><span>2️⃣</span><strong>2 Devoirs max</strong><small>Mise en attente fiable</small></div>" +
   "<div class='kn-card' style='animation-delay:.3s'><span>🧠</span><strong>Charge U1×U2</strong><small>Équilibre scolaire / vie</small></div>" +
   "</div>"
 },
 {
  theme: "theme-amoled",
  kicker: "Tout est prêt",
  title: "Maîtrise ta semaine.",
  sub: "Tes données restent 100 % privées sur cet appareil. Bonne réussite avec My EDT par Bumball Studios Craft !",
  html:
   "<div class='kn-mock-pill' style='background:#F5B301;color:#3a2a00;border-color:#F5B301'><span>✨</span><span>Version " + APP_MAJOR_VERSION + " prête</span></div>"
 }
];

var idx = 0, paused = false, timer = null, counterRaf = null, activeResolve = null;

function markMajorSeen() {
 try { localStorage.setItem(MAJOR_VERSION_KEY, APP_MAJOR_VERSION); } catch (e) {}
}

function animateCounter(el, target) {
 if (!el) return;
 if (counterRaf) cancelAnimationFrame(counterRaf);
 var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
 if (reduced) { el.textContent = target.toFixed(2).replace(".", ",") + "/20"; return; }
 var start = performance.now(), durMs = 1500;
 function step(now) {
  var p = Math.min(1, (now - start) / durMs);
  var eased = 1 - Math.pow(1 - p, 3);
  el.textContent = (target * eased).toFixed(2).replace(".", ",") + "/20";
  if (p < 1) counterRaf = requestAnimationFrame(step);
 }
 counterRaf = requestAnimationFrame(step);
}

function renderScene() {
 var ov = $("keynoteOverlay"), stage = $("knStage"), bars = $("knBars");
 if (!ov || !stage || !bars) return;
 var sc = SCENES[idx];
 ov.className = "keynote" + (sc.theme ? " " + sc.theme : "");
 stage.innerHTML =
  "<div class='kn-scene'>" +
  "<div class='kn-kicker'>" + sc.kicker + "</div>" +
  "<h2 class='kn-title' id='knTitle'>" + sc.title + "</h2>" +
  "<p class='kn-sub'>" + sc.sub + "</p>" +
  sc.html +
  "</div>";

 [].forEach.call(bars.children, function (bar, i) {
  bar.className = i < idx ? "done" : "";
  if (i === idx && !paused) {
   void bar.offsetWidth;
   bar.className = "active";
  }
 });

 $("knPrev").disabled = idx === 0;
 $("knNext").textContent = idx === SCENES.length - 1 ? "Commencer ✓" : "Suivant →";
 $("knPause").textContent = paused ? "▶ Reprendre" : "⏸ Pause";

 if (idx === 3) animateCounter($("knCounter"), 15.5);
 SoundEngine.keynote(idx);
 scheduleNext();
}

function scheduleNext() {
 if (timer) { clearTimeout(timer); timer = null; }
 if (paused) return;
 var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
 if (reduced) return;
 timer = setTimeout(function () {
  if (idx < SCENES.length - 1) { idx++; renderScene(); }
  else closeKeynote();
 }, 5200);
}

export function closeKeynote() {
 if (timer) { clearTimeout(timer); timer = null; }
 if (counterRaf) { cancelAnimationFrame(counterRaf); counterRaf = null; }
 var ov = $("keynoteOverlay");
 if (ov) ov.hidden = true;
 markMajorSeen();
 if (activeResolve) {
  var res = activeResolve;
  activeResolve = null;
  res();
 }
}

export function openKeynote() {
 return new Promise(function (resolve) {
  var ov = $("keynoteOverlay");
  if (!ov) { resolve(); return; }
  activeResolve = resolve;
  idx = 0;
  paused = false;
  ov.hidden = false;
  renderScene();
 });
}

export function maybeShowMajorKeynote() {
 var seen = null;
 try { seen = localStorage.getItem(MAJOR_VERSION_KEY); } catch (e) {}
 if (seen === APP_MAJOR_VERSION) return Promise.resolve();
 return openKeynote();
}

export function setupKeynoteControls() {
 $("knSkip").onclick = function () { SoundEngine.click(); closeKeynote(); };
 $("knPrev").onclick = function () { if (idx > 0) { SoundEngine.click(); idx--; renderScene(); } };
 $("knNext").onclick = function () { SoundEngine.click(); if (idx < SCENES.length - 1) { idx++; renderScene(); } else closeKeynote(); };
 $("knPause").onclick = function () { SoundEngine.click(); paused = !paused; renderScene(); };
}
