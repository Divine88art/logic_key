import { $ } from "./utils.js";
import { SoundEngine } from "./audio.js";

var SCENE_DURATION_MS = 6500;

var SCENES = [
 {
  kicker: "Bumball Studios Craft · 100 % Local-First",
  title: "My EDT 2.4 — Votre temps, 100 % chez vous.",
  sub: "Allumage contextuel avec morphing vers la capsule, zéro serveur et sauvegarde JSON portable sur votre appareil.",
  tags: ["✨ Morphing Splash → Island", "🔊 Audio FM / Marimba", "📤 Export / Import JSON"],
  camPos: { x: 0, y: 0.4, z: 5.8 },
  lookAt: { x: 0, y: -0.35, z: 0 }
 },
 {
  kicker: "Double Univers & Interface Épurée",
  title: "Deux univers, un tiroir élastique fluide.",
  sub: "Basculez en appui long entre Scolaire (6j) et Libre & Habitudes (7j), et tirez le tiroir latéral depuis le bord gauche.",
  tags: ["🎓 Scolaire 6j ↔ 🌿 Libre 7j", "🧲 Tiroir élastique gauche", "⏱️ Créneaux 15–30 min nets"],
  camPos: { x: 4.6, y: 0.85, z: 4.4 },
  lookAt: { x: 0, y: -0.25, z: 0 }
 },
 {
  kicker: "E-Dynamic Spot Island & Alertes intelligentes",
  title: "Votre copilote réactif au toucher.",
  sub: "Validez une activité terminée depuis la capsule, ressentez l’onde de choc lumineuse au tap et dosez chaque notification.",
  tags: ["🌊 Onde de choc radiale", "✅ Validation 1 clic & fin d’activité", "🔔 Préférences -30/-15/-5 min"],
  camPos: { x: 0, y: -1.1, z: 5.0 },
  lookAt: { x: 0, y: 0.45, z: 0 }
 },
 {
  kicker: "Notes, Copilote 4j & Export Papier",
  title: "Prêt pour chaque échéance.",
  sub: "Saisie rapide des notes en 1 ligne, TP & MEL distincts, Mode Compositions 4j avec Guideline et impression A4 dédiée.",
  tags: ["📊 Notes en 1 ligne + TP/MEL", "🗺️ Guideline & Congés", "🖨️ PDF A4 · 🎄 Édition Fêtes"],
  camPos: { x: -1.2, y: 1.4, z: 8.2 },
  lookAt: { x: 0, y: -0.45, z: 0.4 }
 }
];

var EASINGS = {
 power3InOut: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
 power2InOut: function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; },
 expoOut: function (t) { return t === 1 ? 1 : 1 - Math.pow(2, -10 * t); }
};

var activeTweens = [];
function tweenObj(target, props, durSec, easeName) {
 var startVals = {}, keys = Object.keys(props);
 keys.forEach(function (k) { startVals[k] = target[k]; });
 activeTweens = activeTweens.filter(function (tw) { return tw.target !== target; });
 activeTweens.push({
  target: target,
  startVals: startVals,
  endVals: props,
  keys: keys,
  start: performance.now(),
  durMs: Math.max(10, durSec * 1000),
  ease: EASINGS[easeName] || EASINGS.power3InOut
 });
}

function stepTweens(now) {
 for (var i = activeTweens.length - 1; i >= 0; i--) {
  var tw = activeTweens[i];
  var p = Math.min(1, (now - tw.start) / tw.durMs);
  var e = tw.ease(p);
  for (var j = 0; j < tw.keys.length; j++) {
   var k = tw.keys[j];
   tw.target[k] = tw.startVals[k] + (tw.endVals[k] - tw.startVals[k]) * e;
  }
  if (p >= 1) activeTweens.splice(i, 1);
 }
}

async function loadThreeIfAvailable() {
 var paths = ["./vendor/three.esm.min.js", "./vendor/three.module.min.js"];
 for (var i = 0; i < paths.length; i++) {
  try {
   var mod = await import(paths[i]);
   if (mod && mod.WebGLRenderer) return mod;
  } catch (e) {}
 }
 return null;
}

var rafId = null, autoTimer = null, isDestroyed = false;
var renderer = null, scene = null, camera = null;
var cleanupListeners = [];

export function destroyKeynote() {
 isDestroyed = true;
 activeTweens = [];
 if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
 if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }

 cleanupListeners.forEach(function (fn) { try { fn(); } catch (e) {} });
 cleanupListeners = [];

 SoundEngine.stopKeynoteAmbience();

 if (scene) {
  scene.traverse(function (obj) {
   if (obj.geometry) obj.geometry.dispose();
   if (obj.material) {
    if (Array.isArray(obj.material)) obj.material.forEach(function (m) { m.dispose(); });
    else obj.material.dispose();
   }
  });
  scene = null;
 }
 if (renderer) {
  renderer.dispose();
  renderer = null;
 }
 camera = null;

 var ov = $("keynoteOverlay");
 if (ov) {
  ov.hidden = true;
  ov.classList.remove("is-3d");
 }
}

function createFallback3DDriver(canvas, camState, lookState, reducedMotion, lowEnd) {
 var c2d = canvas.getContext("2d");
 var pts = [], count = lowEnd ? 70 : 140;
 for (var i = 0; i < count; i++) {
  pts.push({
   x: (Math.random() - 0.5) * 12,
   y: (Math.random() - 0.5) * 8,
   z: (Math.random() - 0.5) * 10,
   c: i % 3 === 0 ? "#2563EB" : "#F5B301",
   r: 1.3 + Math.random() * 1.8
  });
 }

 function resize() {
  var dpr = lowEnd ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  if (c2d) c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
 }
 resize();

 function project(px, py, pz, w, h) {
  var dx = px - camState.x, dy = py - camState.y, dz = pz - camState.z;
  var yaw = Math.atan2(lookState.x - camState.x, lookState.z - camState.z);
  var cosY = Math.cos(yaw), sinY = Math.sin(yaw);
  var rx = dx * cosY - dz * sinY;
  var rz = dx * sinY + dz * cosY;
  var depth = Math.max(0.4, -rz);
  var fov = Math.min(w, h) * 0.95;
  return { x: w * 0.5 + (rx / depth) * fov, y: h * 0.4 - (dy / depth) * fov, s: fov / depth, z: depth };
 }

 return {
  resize: resize,
  render: function (tSec, pointer) {
   if (!c2d) return;
   var w = window.innerWidth, h = window.innerHeight;
   c2d.fillStyle = "#080B12";
   c2d.fillRect(0, 0, w, h);

   var g1 = c2d.createRadialGradient(w * 0.65, h * 0.35, 10, w * 0.65, h * 0.35, Math.max(w, h) * 0.55);
   g1.addColorStop(0, "rgba(245, 179, 1, 0.16)");
   g1.addColorStop(1, "transparent");
   c2d.fillStyle = g1;
   c2d.fillRect(0, 0, w, h);

   var g2 = c2d.createRadialGradient(w * 0.3, h * 0.5, 10, w * 0.3, h * 0.5, Math.max(w, h) * 0.5);
   g2.addColorStop(0, "rgba(37, 99, 235, 0.18)");
   g2.addColorStop(1, "transparent");
   c2d.fillStyle = g2;
   c2d.fillRect(0, 0, w, h);

   var rot = reducedMotion ? 0.3 : tSec * 0.35;
   var pxOff = pointer.x * 0.4, pyOff = pointer.y * 0.3;

   /* Grille sol perspective 3D */
   c2d.strokeStyle = "rgba(56, 189, 248, 0.14)";
   c2d.lineWidth = 1;
   for (var gz = -5; gz <= 5; gz++) {
    var a = project(-6, -1.5, gz, w, h), b = project(6, -1.5, gz, w, h);
    c2d.beginPath(); c2d.moveTo(a.x, a.y); c2d.lineTo(b.x, b.y); c2d.stroke();
   }
   for (var gx = -5; gx <= 5; gx++) {
    var c = project(gx, -1.5, -5, w, h), d = project(gx, -1.5, 5, w, h);
    c2d.beginPath(); c2d.moveTo(c.x, c.y); c2d.lineTo(d.x, d.y); c2d.stroke();
   }

   for (var i = 0; i < pts.length; i++) {
    var pt = pts[i];
    var rx = pt.x * Math.cos(rot * 0.35) - pt.z * Math.sin(rot * 0.35);
    var rz = pt.x * Math.sin(rot * 0.35) + pt.z * Math.cos(rot * 0.35);
    var pr = project(rx + pxOff * 0.3, pt.y + pyOff * 0.3, rz, w, h);
    if (pr.z > 0.5 && pr.z < 16) {
     c2d.globalAlpha = Math.max(0.15, Math.min(0.85, 1 - pr.z / 16));
     c2d.fillStyle = pt.c;
     c2d.beginPath();
     c2d.arc(pr.x, pr.y, Math.max(0.8, pt.r * (pr.s / 240)), 0, Math.PI * 2);
     c2d.fill();
    }
   }
   c2d.globalAlpha = 1;

   var cProj = project(pxOff * 0.5, 0.3 + pyOff * 0.5, 0, w, h);
   c2d.strokeStyle = "rgba(147, 197, 253, 0.72)";
   c2d.lineWidth = 3;
   c2d.beginPath();
   c2d.ellipse(cProj.x, cProj.y, cProj.s * 1.25, cProj.s * (0.48 + 0.25 * Math.sin(rot)), rot * 0.6, 0, Math.PI * 2);
   c2d.stroke();

   c2d.fillStyle = "rgba(245, 179, 1, 0.9)";
   c2d.beginPath();
   c2d.arc(cProj.x, cProj.y, Math.max(12, cProj.s * 0.38), 0, Math.PI * 2);
   c2d.fill();

   var sBlue = project(-1.8 + Math.cos(rot) * 0.25, 0.5, -0.5 + Math.sin(rot) * 0.25, w, h);
   var sGold = project(1.8 - Math.cos(rot) * 0.25, -0.1, 0.5 - Math.sin(rot) * 0.25, w, h);
   c2d.strokeStyle = "rgba(59, 130, 246, 0.9)";
   c2d.lineWidth = 2;
   c2d.beginPath(); c2d.arc(sBlue.x, sBlue.y, Math.max(8, sBlue.s * 0.45), 0, Math.PI * 2); c2d.stroke();
   c2d.fillStyle = "rgba(16, 185, 129, 0.85)";
   c2d.beginPath(); c2d.arc(sGold.x, sGold.y, Math.max(8, sGold.s * 0.42), 0, Math.PI * 2); c2d.fill();

   var cap = project(0, 1.5, 0, w, h);
   var cw = Math.max(70, cap.s * 1.4), ch = Math.max(20, cap.s * 0.38);
   c2d.fillStyle = "rgba(15, 23, 42, 0.92)";
   c2d.strokeStyle = "rgba(245, 179, 1, 0.85)";
   c2d.lineWidth = 2;
   c2d.beginPath(); c2d.roundRect(cap.x - cw / 2, cap.y - ch / 2, cw, ch, ch / 2); c2d.fill(); c2d.stroke();

   for (var pIdx = 0; pIdx < 4; pIdx++) {
    var colH = 0.8 + pIdx * 0.3;
    var pPos = project((pIdx - 1.5) * 0.82, -1.1 + colH / 2, 1.5, w, h);
    var pw = Math.max(12, pPos.s * 0.3), ph = Math.max(22, pPos.s * colH);
    c2d.fillStyle = pIdx < 2 ? "rgba(245, 179, 1, 0.55)" : "rgba(37, 99, 235, 0.52)";
    c2d.strokeStyle = "rgba(255,255,255,0.5)";
    c2d.fillRect(pPos.x - pw / 2, pPos.y - ph / 2, pw, ph);
    c2d.strokeRect(pPos.x - pw / 2, pPos.y - ph / 2, pw, ph);
   }
  }
 };
}

export async function initKeynote3D(opts) {
 var options = opts || {};
 var ov = $("keynoteOverlay"), canvas = $("keynoteCanvas");
 if (!ov || !canvas) return;

 destroyKeynote();
 isDestroyed = false;
 ov.hidden = false;
 ov.classList.add("is-3d");

 var reducedMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
 var lowEnd = (navigator.hardwareConcurrency || 4) <= 4;

 var camState = { x: 0, y: 1.8, z: 9.5 };
 var lookState = { x: 0, y: -0.35, z: 0 };
 var pointer = { x: 0, y: 0 };

 var THREE = await loadThreeIfAvailable();
 var driver = null;

 if (THREE) {
  try {
   renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: !lowEnd, powerPreference: "high-performance" });
   renderer.setPixelRatio(lowEnd ? 1 : Math.min(window.devicePixelRatio || 1, 2));
   renderer.setSize(window.innerWidth, window.innerHeight);
   renderer.toneMapping = THREE.ACESFilmicToneMapping;
   renderer.toneMappingExposure = 1.2;

   scene = new THREE.Scene();
   scene.background = new THREE.Color(0x080B12);
   scene.fog = new THREE.FogExp2(0x080B12, 0.042);

   camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 100);
   camera.position.set(camState.x, camState.y, camState.z);

   scene.add(new THREE.AmbientLight(0xdbeafe, 0.85));
   var goldLight = new THREE.PointLight(0xF5B301, 18, 28);
   goldLight.position.set(3.5, 3.5, 4.5);
   var blueLight = new THREE.PointLight(0x3B82F6, 18, 28);
   blueLight.position.set(-3.5, -1.5, 4.5);
   var rimLight = new THREE.DirectionalLight(0xffffff, 1.4);
   rimLight.position.set(0, 6, 4);
   scene.add(goldLight, blueLight, rimLight);

   /* Grille 3D perspective au sol pour accentuer la profondeur lors des travellings */
   var grid = new THREE.GridHelper(26, 26, 0x2563EB, 0x1e293b);
   grid.position.y = -1.75;
   if (Array.isArray(grid.material)) {
    grid.material.forEach(function (m) { m.transparent = true; m.opacity = 0.35; });
   } else {
    grid.material.transparent = true;
    grid.material.opacity = 0.35;
   }
   scene.add(grid);

   var group = new THREE.Group();
   scene.add(group);

   /* Scène 1 : Anneau verre lumineux + halo wireframe + noyau octaédrique Or */
   var glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x93c5fd, emissive: 0x1e3a8a, emissiveIntensity: 0.45,
    roughness: 0.15, metalness: 0.35, clearcoat: 1.0, transparent: true, opacity: 0.78
   });
   var torus = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.17, 24, 64), glassMat);
   torus.position.y = 0.25;
   var haloRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.72, 0.025, 12, 64),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 })
   );
   haloRing.position.y = 0.25;
   var core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.64, 0),
    new THREE.MeshStandardMaterial({ color: 0xF5B301, emissive: 0x78350f, emissiveIntensity: 0.4, metalness: 0.65, roughness: 0.18 })
   );
   core.position.y = 0.25;
   group.add(torus, haloRing, core);

   /* Scène 2 : Double Univers */
   var schoolSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.58, 22, 22),
    new THREE.MeshStandardMaterial({ color: 0x3B82F6, emissive: 0x1d4ed8, emissiveIntensity: 0.5, wireframe: true })
   );
   schoolSphere.position.set(-1.95, 0.45, -0.4);
   var lifeSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.54, 28, 28),
    new THREE.MeshStandardMaterial({ color: 0x10B981, emissive: 0x047857, emissiveIntensity: 0.45, roughness: 0.22, metalness: 0.3 })
   );
   lifeSphere.position.set(1.95, -0.1, 0.5);
   group.add(schoolSphere, lifeSphere);

   /* Scène 3 : E-Dynamic Spot Island 3D + 3 sphères flottantes */
   var islandGroup = new THREE.Group();
   islandGroup.position.set(0, 1.55, 0);
   var islandMesh = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.25, 1.4, 14, 28),
    new THREE.MeshStandardMaterial({ color: 0x0F172A, metalness: 0.85, roughness: 0.14 })
   );
   islandMesh.rotation.z = Math.PI / 2;
   var islandRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.95, 0.02, 8, 48),
    new THREE.MeshBasicMaterial({ color: 0xF5B301, transparent: true, opacity: 0.7 })
   );
   islandRim.rotation.x = Math.PI / 2;
   islandGroup.add(islandMesh, islandRim);
   group.add(islandGroup);

   /* Scène 4 : 4 Colonnes Compositions lumineuses */
   var pillars = [];
   for (var pi = 0; pi < 4; pi++) {
    var ph = 0.85 + pi * 0.34;
    var pMat = new THREE.MeshPhysicalMaterial({
     color: pi < 2 ? 0xF5B301 : 0x3B82F6,
     emissive: pi < 2 ? 0x92400e : 0x1e3a8a,
     emissiveIntensity: 0.45,
     roughness: 0.2, metalness: 0.3, transparent: true, opacity: 0.85
    });
    var pMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, ph, 0.36), pMat);
    pMesh.position.set((pi - 1.5) * 0.86, -1.25 + ph / 2, 1.55);
    group.add(pMesh);
    pillars.push(pMesh);
   }

   /* Particules lumineuses */
   var pCount = lowEnd ? 90 : 200;
   var pGeo = new THREE.BufferGeometry();
   var pPos = new Float32Array(pCount * 3);
   for (var j = 0; j < pCount * 3; j++) pPos[j] = (Math.random() - 0.5) * 14;
   pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
   var particles = new THREE.Points(pGeo, new THREE.PointsMaterial({ color: 0xFBBF24, size: 0.055 }));
   scene.add(particles);

   console.info("[My EDT Keynote] Moteur WebGL Three.js 3D actif.");

   driver = {
    resize: function () {
     if (!renderer || !camera) return;
     camera.aspect = window.innerWidth / window.innerHeight;
     camera.updateProjectionMatrix();
     renderer.setSize(window.innerWidth, window.innerHeight);
    },
    render: function (tSec, ptr) {
     if (!renderer || !scene || !camera) return;
     if (!reducedMotion) {
      torus.rotation.x += 0.0045;
      torus.rotation.y += 0.007;
      haloRing.rotation.x = Math.PI * 0.35 + Math.sin(tSec * 0.8) * 0.18;
      haloRing.rotation.z += 0.005;
      core.rotation.y -= 0.012;
      core.rotation.x += 0.004;
      schoolSphere.rotation.y += 0.008;
      lifeSphere.position.y = -0.1 + Math.sin(tSec * 1.5) * 0.14;
      islandGroup.position.y = 1.55 + Math.sin(tSec * 1.9) * 0.06;
      islandGroup.rotation.y = Math.sin(tSec * 0.7) * 0.18;
      pillars.forEach(function (p, idx) {
       p.position.y = -1.25 + (0.85 + idx * 0.34) / 2 + Math.sin(tSec * 1.6 + idx * 0.7) * 0.04;
      });
      particles.rotation.y += 0.0014;
     }
     camera.position.set(camState.x + ptr.x * 0.35, camState.y - ptr.y * 0.25, camState.z);
     camera.lookAt(lookState.x, lookState.y, lookState.z);
     renderer.render(scene, camera);
    }
   };
  } catch (e) {
   renderer = null;
   scene = null;
   camera = null;
   driver = null;
  }
 }

 if (!driver) {
  console.info("[My EDT Keynote] Moteur 3D Canvas de secours actif.");
  driver = createFallback3DDriver(canvas, camState, lookState, reducedMotion, lowEnd);
 }

 var bars = $("knBars"), stage = $("knStage");
 if (bars) {
  bars.style.gridTemplateColumns = "repeat(" + SCENES.length + ", 1fr)";
  bars.innerHTML = SCENES.map(function () { return "<span><i></i></span>"; }).join("");
 }
 stage.innerHTML = "<div class='kn-hud-card'><div class='kn-kicker' id='kn3dKicker'></div><h2 class='kn-title' id='knTitle'></h2><p class='kn-sub' id='kn3dSub'></p><div class='kn-3d-tags' id='kn3dTags'></div></div>";

 var currentIdx = 0, paused = false;

 function scheduleAuto() {
  if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
  if (paused || reducedMotion) return;
  autoTimer = setTimeout(function () {
   if (currentIdx < SCENES.length - 1) goToScene(currentIdx + 1);
   else finish();
  }, SCENE_DURATION_MS);
 }

 function goToScene(index) {
  currentIdx = Math.max(0, Math.min(SCENES.length - 1, index));
  var s = SCENES[currentIdx];
  var durSec = reducedMotion ? 0.01 : 1.45;
  var easeName = currentIdx === 1 ? "power2InOut" : currentIdx === 2 ? "expoOut" : "power3InOut";

  tweenObj(camState, s.camPos, durSec, easeName);
  tweenObj(lookState, s.lookAt, durSec, easeName);

  $("kn3dKicker").textContent = s.kicker;
  $("knTitle").textContent = s.title;
  $("kn3dSub").textContent = s.sub;
  var tagsEl = $("kn3dTags");
  if (tagsEl) tagsEl.innerHTML = (s.tags || []).map(function (t) { return "<span>" + t + "</span>"; }).join("");
  $("knPrev").disabled = currentIdx === 0;
  $("knNext").textContent = currentIdx === SCENES.length - 1 ? "Lancer My EDT ✓" : "Suivant →";
  $("knPause").textContent = paused ? "▶ Reprendre" : "⏸ Pause";

  if (bars) {
   [].forEach.call(bars.children, function (bar, i) {
    bar.className = i < currentIdx ? "done" : "";
    if (i === currentIdx && !paused) { void bar.offsetWidth; bar.className = "active"; }
   });
  }

  SoundEngine.setKeynoteScene(currentIdx);
  scheduleAuto();
 }

 return new Promise(function (resolve) {
  function finish() {
   destroyKeynote();
   if (typeof options.onComplete === "function") options.onComplete();
   resolve();
  }

  $("knSkip").onclick = function () { SoundEngine.click(); finish(); };
  $("knPrev").onclick = function () { if (currentIdx > 0) { SoundEngine.click(); goToScene(currentIdx - 1); } };
  $("knNext").onclick = function () {
   if (currentIdx < SCENES.length - 1) { SoundEngine.click(); goToScene(currentIdx + 1); }
   else { SoundEngine.success("school"); finish(); }
  };
  $("knPause").onclick = function () {
   SoundEngine.click();
   paused = !paused;
   SoundEngine.setKeynotePaused(paused);
   $("knPause").textContent = paused ? "▶ Reprendre" : "⏸ Pause";
   scheduleAuto();
  };

  var swipeStartX = 0;
  var onPointerDown = function (e) {
   swipeStartX = e.clientX;
   if (!paused) SoundEngine.startKeynoteAmbience();
  };
  var onPointerUp = function (e) {
   if (e.target.closest("button")) return;
   var dx = e.clientX - swipeStartX;
   if (dx < -45 && currentIdx < SCENES.length - 1) goToScene(currentIdx + 1);
   else if (dx > 45 && currentIdx > 0) goToScene(currentIdx - 1);
  };
  var onPointerMove = function (e) {
   if (reducedMotion) return;
   pointer.x = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
   pointer.y = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
  };
  var onKeyDown = function (e) {
   if (e.key === "Escape") { SoundEngine.click(); finish(); }
   else if (e.key === "ArrowRight" && currentIdx < SCENES.length - 1) goToScene(currentIdx + 1);
   else if (e.key === "ArrowLeft" && currentIdx > 0) goToScene(currentIdx - 1);
   else if (e.key === " ") { e.preventDefault(); $("knPause").click(); }
  };
  var onResize = function () { driver.resize(); };

  ov.addEventListener("pointerdown", onPointerDown, { passive: true });
  ov.addEventListener("pointerup", onPointerUp, { passive: true });
  ov.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", onResize, { passive: true });

  cleanupListeners.push(function () {
   ov.removeEventListener("pointerdown", onPointerDown);
   ov.removeEventListener("pointerup", onPointerUp);
   ov.removeEventListener("pointermove", onPointerMove);
   window.removeEventListener("keydown", onKeyDown);
   window.removeEventListener("resize", onResize);
  });

  SoundEngine.startKeynoteAmbience();
  goToScene(0);

  var lastTime = performance.now(), slowFrames = 0;
  function animate(now) {
   if (isDestroyed) return;
   rafId = requestAnimationFrame(animate);
   var delta = now - lastTime;
   lastTime = now;
   if (renderer && delta > 24 && renderer.getPixelRatio() > 1) {
    slowFrames++;
    if (slowFrames > 20) renderer.setPixelRatio(1);
   }
   stepTweens(now);
   driver.render(now / 1000, pointer);
  }
  rafId = requestAnimationFrame(animate);
 });
}
