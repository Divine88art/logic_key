import { $, dateKey } from "./utils.js";
import { SoundEngine } from "./audio.js";

var BACKUP_KEYS = [
 "edt-meta-v1", "edt-data", "edt-life-data", "edt-homework-v1",
 "edt-grades-v1", "edt-grade-coefficients-v1", "edt-events-v1",
 "edt-guideline-done-v1", "edt-th", "edt-audio-v1", "edt-homework-reminders-v1"
];

var isOpen = false;
var drag = null;

function isReducedMotion() {
 return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

function hasBlockingOverlay() {
 if (document.querySelector("dialog[open]")) return true;
 var sp = $("splashScreen"), kn = $("keynoteOverlay");
 if (sp && !sp.hidden) return true;
 if (kn && !kn.hidden) return true;
 return false;
}

function rubberBand(overPx) {
 if (overPx <= 0) return 0;
 return Math.min(44, Math.sqrt(overPx) * 2.4);
}

function setWaveCurve(bendPx, yPct) {
 var path = $("drawerWavePath");
 if (!path) return;
 var b = Math.max(0, Math.min(36, bendPx));
 var y = Math.max(10, Math.min(90, yPct));
 path.setAttribute("d", "M0 0 Q " + b.toFixed(1) + " " + y.toFixed(1) + " 0 100 Z");
}

function applyDragVisual(tx, progress, bendPx, yPct) {
 var drawer = $("elasticDrawer"), backdrop = $("drawerBackdrop");
 if (!drawer || !backdrop) return;
 drawer.style.transform = "translate3d(" + tx.toFixed(1) + "px, 0, 0)";
 backdrop.style.opacity = String(Math.max(0, Math.min(1, progress)));
 if (!isReducedMotion()) setWaveCurve(bendPx, yPct);
}

export function setDrawerOpen(open, silent) {
 var drawer = $("elasticDrawer"), backdrop = $("drawerBackdrop"), toggle = $("drawerToggle");
 if (!drawer || !backdrop) return;

 var changed = !!open !== isOpen;
 isOpen = !!open;
 drawer.classList.remove("is-dragging");
 drawer.classList.add("is-spring");
 drawer.style.transform = "";
 backdrop.style.opacity = "";

 drawer.classList.toggle("open", isOpen);
 // Retire le focus du bouton fermer pour éviter le warning aria-hidden
 if (!isOpen && document.activeElement && document.activeElement.closest("#elasticDrawer")) {
  if (toggle) toggle.focus();
  else document.activeElement.blur();
 }
 drawer.setAttribute("aria-hidden", isOpen ? "false" : "true");
 backdrop.hidden = !isOpen;
 backdrop.classList.toggle("open", isOpen);
 if (toggle) toggle.setAttribute("aria-expanded", isOpen ? "true" : "false");

 setWaveCurve(0, 50);
 if (!silent && changed) {
  SoundEngine.island(isOpen);
  if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) {}
 }
}

export function syncDrawerBadges() {
 var upd = $("btnUpdate"), toggle = $("drawerToggle"), handle = $("drawerEdgeHandle");
 var hasUpd = !!(upd && !upd.hidden);
 if (toggle) toggle.classList.toggle("has-badge", hasUpd);
 if (handle) handle.classList.toggle("has-badge", hasUpd);
 var slot = $("pwaBar"), inst = $("btnInstall");
 if (slot && inst && upd) slot.hidden = inst.hidden && upd.hidden;
}

function exportBackup() {
 var payload = { app: "My EDT", exportedAt: new Date().toISOString(), keys: {} };
 BACKUP_KEYS.forEach(function (k) {
  try {
   var val = localStorage.getItem(k);
   if (val !== null) payload.keys[k] = val;
  } catch (e) {}
 });
 var blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
 var url = URL.createObjectURL(blob);
 var a = document.createElement("a");
 a.href = url;
 a.download = "my-edt-sauvegarde-" + dateKey() + ".json";
 document.body.appendChild(a);
 a.click();
 a.remove();
 setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
 SoundEngine.success();
}

function importBackup(file) {
 if (!file) return;
 var reader = new FileReader();
 reader.onerror = function () { alert("Lecture du fichier impossible."); };
 reader.onload = function () {
  try {
   var parsed = JSON.parse(String(reader.result || "{}"));
   if (!parsed || typeof parsed !== "object" || !parsed.keys || typeof parsed.keys !== "object") {
    alert("Fichier de sauvegarde invalide.");
    return;
   }
   if (!confirm("Restaurer cette sauvegarde ? Tes données actuelles sur cet appareil seront remplacées.")) return;
   BACKUP_KEYS.forEach(function (k) {
    if (typeof parsed.keys[k] === "string") {
     try { localStorage.setItem(k, parsed.keys[k]); } catch (e) {}
    }
   });
   SoundEngine.success();
   alert("Sauvegarde restaurée ! L’application va se recharger.");
   window.location.reload();
  } catch (e) {
   alert("Ce fichier JSON n’est pas reconnu par My EDT.");
  }
 };
 reader.readAsText(file);
}

export function setupDrawerControls() {
 var drawer = $("elasticDrawer"), backdrop = $("drawerBackdrop");
 var toggle = $("drawerToggle"), closeBtn = $("drawerClose"), handle = $("drawerEdgeHandle");
 if (!drawer || !backdrop) return;

 if (toggle) toggle.onclick = function () { SoundEngine.click(); setDrawerOpen(!isOpen); };
 if (closeBtn) closeBtn.onclick = function () { SoundEngine.click(); setDrawerOpen(false); };
 if (handle) handle.onclick = function () { SoundEngine.click(); setDrawerOpen(true); };
 backdrop.onclick = function () { setDrawerOpen(false); };

 document.addEventListener("keydown", function (e) {
  if (e.key === "Escape" && isOpen) setDrawerOpen(false);
 });

 drawer.addEventListener("click", function (e) {
  var proxy = e.target.closest("[data-proxy-btn]");
  if (proxy && !e.target.closest("button")) {
   var targetBtn = $(proxy.dataset.proxyBtn);
   if (targetBtn) targetBtn.click();
   return;
  }
  var closes = e.target.closest("#add, #evBtn, #mat, #prt, #footerKeynote, [data-legal-tab], #btnInstall");
  if (closes) setDrawerOpen(false, true);
 });

 var expBtn = $("btnExportData"), impBtn = $("btnImportData"), impFile = $("importFileInput");
 if (expBtn) expBtn.onclick = function () { exportBackup(); };
 if (impBtn && impFile) {
  impBtn.onclick = function () { SoundEngine.click(); impFile.click(); };
  impFile.onchange = function () {
   var f = this.files && this.files[0];
   if (f) importBackup(f);
   this.value = "";
  };
 }

 /* Geste Elastic UI depuis le bord GAUCHE (aucun conflit avec la scrollbar à droite) */
 document.addEventListener("pointerdown", function (e) {
  if (e.button && e.button !== 0) return;
  if (hasBlockingOverlay()) return;

  var onHandle = !!e.target.closest("#drawerEdgeHandle");
  var fromEdge = !isOpen && (onHandle || e.clientX <= 24);
  var fromOpenDrawer = isOpen && (e.target.closest("#elasticDrawer") || e.target === backdrop);
  if (!fromEdge && !fromOpenDrawer) return;
  if (fromOpenDrawer && e.target.closest("input, select, textarea")) return;

  var width = drawer.offsetWidth || 340;
  drag = {
   pointerId: e.pointerId,
   mode: isOpen ? "closing" : "opening",
   startX: e.clientX,
   startY: e.clientY,
   lastX: e.clientX,
   lastT: performance.now(),
   vx: 0,
   width: width,
   active: onHandle
  };
 }, { passive: true });

 document.addEventListener("pointermove", function (e) {
  if (!drag || e.pointerId !== drag.pointerId) return;
  var dx = e.clientX - drag.startX;
  var dy = e.clientY - drag.startY;

  if (!drag.active) {
   if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
   if (Math.abs(dx) < 8) return;
   if (drag.mode === "opening" && dx < 0) { drag = null; return; }
   drag.active = true;
   drawer.classList.remove("is-spring");
   drawer.classList.add("is-dragging");
   backdrop.hidden = false;
  }

  var now = performance.now();
  var dt = Math.max(8, now - drag.lastT);
  drag.vx = (e.clientX - drag.lastX) / dt;
  drag.lastX = e.clientX;
  drag.lastT = now;

  var yPct = (e.clientY / Math.max(1, window.innerHeight)) * 100;
  var W = drag.width;

  if (drag.mode === "opening") {
   var pull = Math.max(0, dx);
   if (pull <= W) {
    var tx = -(W - pull);
    var prog = pull / W;
    var bend = Math.sin(prog * Math.PI) * 22;
    applyDragVisual(tx, prog, bend, yPct);
   } else {
    var over = rubberBand(pull - W);
    applyDragVisual(over * 0.45, 1, 14 + over * 0.45, yPct);
   }
  } else {
   if (dx <= 0) {
    var closeShift = Math.min(W, -dx);
    var rem = 1 - closeShift / W;
    applyDragVisual(-closeShift, rem, Math.sin(rem * Math.PI) * 14, yPct);
   } else {
    var overOpen = rubberBand(dx);
    applyDragVisual(overOpen * 0.35, 1, 10 + overOpen * 0.4, yPct);
   }
  }
 }, { passive: true });

 function endDrag(e) {
  if (!drag || e.pointerId !== drag.pointerId) return;
  var d = drag;
  drag = null;
  if (!d.active) return;

  var dx = e.clientX - d.startX;
  var W = d.width;
  var shouldOpen = isOpen;

  if (d.mode === "opening") {
   shouldOpen = d.vx > 0.32 || dx > W * 0.36;
  } else {
   shouldOpen = !(d.vx < -0.32 || (-dx) > W * 0.34);
  }
  setDrawerOpen(shouldOpen);
 }

 document.addEventListener("pointerup", endDrag, { passive: true });
 document.addEventListener("pointercancel", endDrag, { passive: true });

 syncDrawerBadges();
}
