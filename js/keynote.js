import { $ } from "./utils.js";
import { SoundEngine } from "./audio.js";

export var APP_MAJOR_VERSION = "2.4.0";
var MAJOR_VERSION_KEY = "edt-major-version";
var SCENE_DURATION_MS = 6200;

var SCENES = [
 {
  theme: "theme-light",
  kicker: "Bumball Studios Craft · Présentation officielle",
  title: "Pas un simple emploi du temps. Un copilote de semaine.",
  sub: "My EDT réunit votre rythme scolaire, vos périodes d’examen et votre vie quotidienne dans une interface fluide, conçue pour décider vite et respirer mieux.",
  html:
   "<div class='kn-stage-hero'>" +
   "<div class='kn-pill-badge'>✨ Édition " + APP_MAJOR_VERSION + " · Architecture double univers</div>" +
   "<div class='kn-bento kn-bento-lg'>" +
   "<div class='kn-card kn-card-featured'><span>🎯</span><strong>Zéro friction au quotidien</strong><p>Visualisez l’instant présent, anticipez la suite et gardez la main sur vos priorités sans multiplier les outils.</p></div>" +
   "<div class='kn-card'><span>⚡</span><strong>Réactif &amp; hors ligne</strong><p>Pensé comme une vraie PWA rapide, lisible et fiable même sans connexion.</p></div>" +
   "<div class='kn-card'><span>🔒</span><strong>100 % sur votre appareil</strong><p>Vos horaires, devoirs et notes restent chez vous, sans transfert serveur.</p></div>" +
   "</div>" +
   "</div>"
 },
 {
  theme: "theme-green",
  kicker: "Capsule Dynamic Island & Bascule d’univers",
  title: "Un geste pour lire l’instant, un appui pour changer d’air.",
  sub: "Votre capsule centrale agit comme un poste de commande : un tap déplie l’essentiel, un appui long bascule entre l’univers Scolaire et l’univers Libre & Habitudes.",
  html:
   "<div class='kn-live-pill' aria-hidden='true'><span class='kn-live-dot'></span><span>🎓 Scolaire · En cours</span><span class='kn-live-sep'>|</span><span>Appui long → 🌿 Libre 7j</span></div>" +
   "<div class='kn-bento kn-bento-lg'>" +
   "<div class='kn-card kn-card-featured'><span>🏝️</span><strong>Capsule d’état vivante</strong><p>Cours ou activité en cours, compte à rebours précis et alerte prioritaire accessible en un clic.</p></div>" +
   "<div class='kn-card'><span>🎓 ↔ 🌿</span><strong>Deux univers dédiés</strong><p>Passez du cadre des cours au planning 7 jours avec vos habitudes et séries 🔥.</p></div>" +
   "<div class='kn-card'><span>🌊</span><strong>Transition fluide</strong><p>Un changement d’univers net qui marque la rupture mentale entre travail et respiration.</p></div>" +
   "</div>"
 },
 {
  theme: "theme-amoled",
  kicker: "Périodes datées & Guideline intelligente",
  title: "Quand la semaine change de visage, votre planning s’adapte.",
  sub: "Congés, semaines de devoirs sur table calées du Lundi au Jeudi et interrogations pressenties génèrent une feuille de route sur vos vrais créneaux libres.",
  html:
   "<div class='kn-bento kn-bento-lg'>" +
   "<div class='kn-card kn-card-featured'><span>📝</span><strong>Mode Compositions (Lun → Jeu)</strong><p>Suspendez la grille standard pour les 4 jours d’épreuves et injectez vos blocs de révision en 1 clic dans le Planning 7j.</p></div>" +
   "<div class='kn-card'><span>🏖️</span><strong>Mode Congés &amp; Reprise</strong><p>Mettez l’école en pause, neutralisez les fausses alertes et suivez le décompte exact avant la reprise.</p></div>" +
   "<div class='kn-card'><span>⚡</span><strong>Interrogations pressenties</strong><p>Badge de vigilance sur la grille et créneau rapide de 45 min placé automatiquement la veille.</p></div>" +
   "</div>"
 },
 {
  theme: "theme-amoled",
  kicker: "Pilotage académique & Équilibre de charge",
  title: "Anticipez vos résultats avant la fin du semestre.",
  sub: "Croisez vos interrogations, vos 2 devoirs et vos coefficients avec la formule (Coef × Fragilité) ÷ Proximité, tout en surveillant votre charge mentale.",
  html:
   "<div class='kn-metric-row'>" +
   "<div class='kn-counter' id='knCounter'>00,00/20</div>" +
   "<div class='kn-metric-caption'>Moyenne pondérée · (Moy. Interros + Devoir 1 + Devoir 2) / 3 × Coef.</div>" +
   "</div>" +
   "<div class='kn-bento kn-bento-lg'>" +
   "<div class='kn-card'><span>🔧 / 📏</span><strong>TP &amp; MEL distincts</strong><p>Un suivi séparé et clair pour des notes, coefficients et devoirs vraiment lisibles.</p></div>" +
   "<div class='kn-card'><span>⏳</span><strong>Mise en attente honnête</strong><p>Tant qu’un cycle n’est pas complet, pas de fausse moyenne : uniquement des repères fiables.</p></div>" +
   "<div class='kn-card kn-card-featured'><span>🧠</span><strong>Radar surcharge U1 × U2</strong><p>Détecte quand le cumul cours, devoirs urgents et activités libres pèse trop lourd.</p></div>" +
   "</div>"
 },
 {
  theme: "",
  kicker: "Bumball Studios Craft · Prêt à démarrer",
  title: "Moins de dispersion. Plus de maîtrise.",
  sub: "Un copilote pensé pour les étudiants et créateurs qui veulent garder le cap semaine après semaine.",
  html:
   "<div class='kn-bento kn-bento-lg'>" +
   "<div class='kn-card'><span>🔔</span><strong>Rappels avec rattrapage</strong><p>Veille à 18 h et jour J à 7 h : aucune échéance perdue même si l’app était fermée.</p></div>" +
   "<div class='kn-card'><span>🔊</span><strong>Design sonore doux</strong><p>Signature cristalline ou marimba/bois selon l’univers, sans fatigue auditive.</p></div>" +
   "<div class='kn-card kn-card-featured'><span>🚀</span><strong>Prêt pour votre semaine</strong><p>Entrez dans My EDT 2.1 et façonnez votre rythme à votre image.</p></div>" +
   "</div>"
 }
];

var idx = 0, paused = false, timer = null, counterRaf = null, activeResolve = null;
var parallaxBound = false, parallaxRaf = null;

function markMajorSeen() {
 try { localStorage.setItem(MAJOR_VERSION_KEY, APP_MAJOR_VERSION); } catch (e) {}
}

function animateCounter(el, target) {
 if (!el) return;
 if (counterRaf) cancelAnimationFrame(counterRaf);
 var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
 if (reduced) { el.textContent = target.toFixed(2).replace(".", ",") + "/20"; return; }
 var start = performance.now(), durMs = 1700;
 function step(now) {
  var p = Math.min(1, (now - start) / durMs);
  var eased = 1 - Math.pow(1 - p, 3);
  el.textContent = (target * eased).toFixed(2).replace(".", ",") + "/20";
  if (p < 1) counterRaf = requestAnimationFrame(step);
 }
 counterRaf = requestAnimationFrame(step);
}

function bindParallaxAndAudioUnlock() {
 if (parallaxBound) return;
 parallaxBound = true;
 var ov = $("keynoteOverlay");
 if (!ov) return;

 /* Démarre l'ambiance dès le premier geste si le keynote s'est lancé avant interaction */
 ov.addEventListener("pointerdown", function () {
  if (!ov.hidden && !paused) SoundEngine.startKeynoteAmbience();
 }, { passive: true });

 ov.addEventListener("pointermove", function (e) {
  if (ov.hidden || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
  if (parallaxRaf) return;
  var x = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 18;
  var y = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 12;
  parallaxRaf = requestAnimationFrame(function () {
   parallaxRaf = null;
   ov.style.setProperty("--kx", x.toFixed(1) + "px");
   ov.style.setProperty("--ky", y.toFixed(1) + "px");
  });
 }, { passive: true });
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

 if (idx === 3) animateCounter($("knCounter"), 16.25);
 SoundEngine.setKeynoteScene(idx);
 scheduleNext();
}

function scheduleNext() {
 if (timer) { clearTimeout(timer); timer = null; }
 if (paused) return;
 var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
 if (reduced) return;
 timer = setTimeout(function () {
  if (idx < SCENES.length - 1) { idx++; renderScene(); }
  else { SoundEngine.success("school"); closeKeynote(); }
 }, SCENE_DURATION_MS);
}

export function closeKeynote() {
 if (timer) { clearTimeout(timer); timer = null; }
 if (counterRaf) { cancelAnimationFrame(counterRaf); counterRaf = null; }
 SoundEngine.stopKeynoteAmbience();
 var ov = $("keynoteOverlay");
 if (ov) {
  ov.hidden = true;
  ov.style.removeProperty("--kx");
  ov.style.removeProperty("--ky");
 }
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
  bindParallaxAndAudioUnlock();
  activeResolve = resolve;
  idx = 0;
  paused = false;
  ov.hidden = false;
  SoundEngine.startKeynoteAmbience();
  renderScene();
 });
}

export function needsMajorKeynote() {
 var seen = null;
 try { seen = localStorage.getItem(MAJOR_VERSION_KEY); } catch (e) {}
 return seen !== APP_MAJOR_VERSION;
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
 $("knNext").onclick = function () {
  if (idx < SCENES.length - 1) { SoundEngine.click(); idx++; renderScene(); }
  else { SoundEngine.success("school"); closeKeynote(); }
 };
 $("knPause").onclick = function () {
  SoundEngine.click();
  paused = !paused;
  SoundEngine.setKeynotePaused(paused);
  renderScene();
 };
}
