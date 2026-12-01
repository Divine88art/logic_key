import { $ } from "./utils.js";
import { emit } from "./store.js";
import { SoundEngine } from "./audio.js";
import { setReminderSwStatus, enableHomeworkReminders, testHomeworkReminder } from "./reminders.js";

var deferredInstallPrompt = null, waitingWorker = null, isSwReloading = false, swRegistration = null;

/* ---- Protection contre la sélection involontaire au double-clic ---- */
export function setupInteractionGuards() {
 document.addEventListener("mousedown", function (e) {
  if (e.detail >= 2 && e.target && e.target.closest && e.target.closest(".appnav button, .hero, .b, .ic, .tools button, #tabs button, .pwa-btn, .hwfilters button, .hwacts button, .hwadd, .grade-btn, .grade-row button, .life-done-btn, .life-preset-actions button, .island, .island-mini-btn")) {
   e.preventDefault();
  }
 });
}

/* ---- Installation & Mise à jour contrôlée du Service Worker ---- */
function isStandalonePWA() {
 return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

export function syncPwaBarVisibility() {
 var installBtn = $("btnInstall"), updateBtn = $("btnUpdate"), bar = $("pwaBar");
 if (!installBtn || !updateBtn || !bar) return;
 installBtn.hidden = isStandalonePWA();
 bar.hidden = installBtn.hidden && updateBtn.hidden;
}

function showUpdateButton(worker) {
 if (!worker || !navigator.serviceWorker || !navigator.serviceWorker.controller) return;
 waitingWorker = worker;
 var btn = $("btnUpdate");
 if (btn) btn.hidden = false;
 syncPwaBarVisibility();
}

function watchServiceWorkerRegistration(reg) {
 if (!reg) return;
 if (reg.waiting) showUpdateButton(reg.waiting);
 reg.addEventListener("updatefound", function () {
  var nw = reg.installing;
  if (!nw) return;
  nw.addEventListener("statechange", function () {
   if (nw.state === "installed" && navigator.serviceWorker.controller) {
    showUpdateButton(nw);
   }
  });
 });
}

function syncSoundButton() {
 var sndBtn = $("snd");
 if (!sndBtn) return;
 var on = SoundEngine.isEnabled();
 sndBtn.textContent = on ? "🔊" : "🔇";
 sndBtn.setAttribute("aria-pressed", on ? "true" : "false");
 sndBtn.title = on ? "Sons activés (cliquer pour couper)" : "Sons coupés (cliquer pour activer)";
}

export function setupInstallAndUpdateControls() {
 window.addEventListener("beforeinstallprompt", function (e) {
  e.preventDefault();
  deferredInstallPrompt = e;
  syncPwaBarVisibility();
 });
 window.addEventListener("appinstalled", function () {
  deferredInstallPrompt = null;
  syncPwaBarVisibility();
 });

 $("btnInstall").onclick = function () {
  if (deferredInstallPrompt) {
   var promptEv = deferredInstallPrompt;
   deferredInstallPrompt = null;
   promptEv.prompt();
   if (promptEv.userChoice) {
    promptEv.userChoice.then(function () { syncPwaBarVisibility(); }).catch(function () {});
   }
   return;
  }
  var ua = navigator.userAgent || "";
  var msg;
  if (/FBAN|FBAV|Instagram|WhatsApp|Telegram|Line|Snapchat|TikTok/i.test(ua)) {
   msg = "Tu utilises un navigateur intégré (WhatsApp, Facebook, etc.) qui bloque l’installation directe. Copie le lien ci-dessous et ouvre-le dans Google Chrome (Android) ou Safari (iPhone/iPad).";
  } else if (/iPhone|iPad|iPod/i.test(ua)) {
   msg = "Sur iPhone ou iPad : ouvre cette page dans Safari, touche le bouton Partager (carré avec flèche vers le haut), puis choisis « Sur l’écran d’accueil ».";
  } else {
   msg = "L’invite d’installation automatique n’est pas disponible sur ce navigateur. Ouvre le menu du navigateur (⋮ ou icône dans la barre d’adresse) puis choisis « Installer l’application » ou « Ajouter à l’écran d’accueil ». Sur Android/PC, privilégie Google Chrome ou Microsoft Edge.";
  }
  $("installGuideBody").textContent = msg;
  $("dInstall").showModal();
 };

 $("installClose").onclick = function () { $("dInstall").close(); };
 $("installCopyUrl").onclick = function () {
  var btn = this;
  if (navigator.clipboard && navigator.clipboard.writeText) {
   navigator.clipboard.writeText(window.location.href).then(function () {
    btn.textContent = "✅ Lien copié";
    setTimeout(function () { btn.textContent = "🔗 Copier le lien"; }, 2000);
   }).catch(function () {
    prompt("Copie ce lien et ouvre-le dans Chrome ou Safari :", window.location.href);
   });
  } else {
   prompt("Copie ce lien et ouvre-le dans Chrome ou Safari :", window.location.href);
  }
 };

 if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("controllerchange", function () {
   if (isSwReloading) return;
   isSwReloading = true;
   window.location.reload();
  });
 }

 $("btnUpdate").onclick = function () {
  if (!waitingWorker) return;
  this.disabled = true;
  this.textContent = "Mise à jour…";
  waitingWorker.postMessage({ type: "SKIP_WAITING" });
 };

 var sndBtn = $("snd");
 if (sndBtn) {
  syncSoundButton();
  sndBtn.onclick = function () {
   SoundEngine.toggle();
   syncSoundButton();
  };
 }

 $("reminderEnable").onclick = function () {
  enableHomeworkReminders({
   onInAppAlert: function (payload) { emit("reminder:alert", payload); },
   onOpenHomework: function () { emit("navigate", { universe: "school", view: "homework" }); }
  });
 };
 $("reminderTest").onclick = function () { testHomeworkReminder(); };

 document.addEventListener("visibilitychange", function () {
  if (!document.hidden && swRegistration && swRegistration.update) {
   swRegistration.update().catch(function () {});
  }
 });

 syncPwaBarVisibility();
}

export function registerAppServiceWorker() {
 if (!window.isSecureContext || !("serviceWorker" in navigator)) {
  setReminderSwStatus("failed", null, "Service worker indisponible hors HTTPS/localhost");
  return Promise.resolve(null);
 }
 setReminderSwStatus("checking", null, "");
 var timeoutId;
 var attempt = Promise.resolve().then(function () { return navigator.serviceWorker.register("./sw.js"); });
 var timeout = new Promise(function (resolve, reject) { timeoutId = setTimeout(function () { reject(new Error("délai de préparation dépassé")); }, 10000); });
 return Promise.race([attempt, timeout]).then(function (reg) {
  clearTimeout(timeoutId);
  swRegistration = reg;
  watchServiceWorkerRegistration(reg);
  setReminderSwStatus("ready", reg, "");
  return reg;
 }).catch(function (err) {
  clearTimeout(timeoutId);
  setReminderSwStatus("failed", null, err && err.message ? err.message : "enregistrement refusé");
  return null;
 });
}
