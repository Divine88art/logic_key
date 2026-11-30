import { $, niceDate, localDateTime } from "./utils.js";
import { state, subjectLabel } from "./store.js";

var REMINDER_SETTINGS_KEY = "edt-homework-reminders-v1";
var REMINDER_SENT_KEY = "edt-homework-reminders-sent-v1";
var deferredInstallPrompt = null, waitingWorker = null, isSwReloading = false;
var reminderTimer = null, swRegistration = null, swState = "checking", swError = "";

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

 $("reminderEnable").onclick = enableHomeworkReminders;
 $("reminderTest").onclick = testHomeworkReminder;
 syncPwaBarVisibility();
}

/* ---- Rappels locaux & enregistrement SW ---- */
function readReminderSettings() { try { return JSON.parse(localStorage.getItem(REMINDER_SETTINGS_KEY) || "{}"); } catch (e) { return {}; } }
function saveReminderSettings(value) { try { localStorage.setItem(REMINDER_SETTINGS_KEY, JSON.stringify(value)); return true; } catch (e) { return false; } }
function readSentReminders() { try { var a = JSON.parse(localStorage.getItem(REMINDER_SENT_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function reminderStatus(message) { var el = $("reminderStatus"); if (el) el.textContent = message; }

function reminderApiProblem() {
 if (!window.isSecureContext) return "Les notifications nécessitent HTTPS (ou localhost).";
 if (!("Notification" in window)) return "Ce navigateur ne prend pas en charge les notifications.";
 if (!("serviceWorker" in navigator)) return "Le service worker n’est pas disponible dans ce navigateur.";
 return "";
}

export function updateReminderUI() {
 var unsupported = reminderApiProblem();
 var settings = readReminderSettings();
 var permission = ("Notification" in window) ? Notification.permission : "unsupported";
 var enabled = settings.enabled === true && permission === "granted";
 var enable = $("reminderEnable"), test = $("reminderTest");
 if (!enable || !test) return;
 enable.disabled = !!unsupported || (permission === "denied");
 test.disabled = !!unsupported || !enabled || swState !== "ready";
 if (unsupported) reminderStatus(unsupported);
 else if (permission === "denied") reminderStatus("Notifications bloquées par le navigateur. Autorise-les dans les réglages du site, puis recharge l’application.");
 else if (swState === "checking") reminderStatus("Préparation du service de notifications… Tu peux déjà consulter tes devoirs.");
 else if (swState === "failed") reminderStatus("Service de notifications indisponible : " + (swError || "vérifie le déploiement du fichier sw.js") + ". Les devoirs restent utilisables.");
 else if (enabled) reminderStatus("Rappels activés sur cet appareil. Les échéances sont vérifiées pendant l’utilisation de l’application.");
 else if (permission === "granted") reminderStatus("Autorisation accordée, mais les rappels ne sont pas activés.");
 else reminderStatus("Rappels désactivés. Active-les pour demander l’autorisation du navigateur.");
 enable.textContent = enabled ? "Rappels activés" : "Activer les rappels";
}

function getReminderRegistration() {
 if (swRegistration) return Promise.resolve(swRegistration);
 if (!window.isSecureContext || !("serviceWorker" in navigator)) return Promise.reject(new Error("Service worker indisponible"));
 return navigator.serviceWorker.getRegistration("./").then(function (reg) {
  if (!reg) throw new Error("Service worker non enregistré");
  swRegistration = reg;
  return reg;
 });
}

function showLocalReminder(title, body, tag) {
 return getReminderRegistration().then(function (reg) {
  if (!reg || !reg.showNotification) throw new Error("Notifications du service worker indisponibles");
  return reg.showNotification(title, { body: body, icon: "./icons/icon-192.png", badge: "./icons/icon-192.png", tag: tag, renotify: false, data: { url: "./" } });
 });
}

export function registerAppServiceWorker() {
 if (!window.isSecureContext || !("serviceWorker" in navigator)) {
  swState = "failed";
  swError = "Service worker indisponible hors HTTPS/localhost";
  updateReminderUI();
  return Promise.resolve(null);
 }
 swState = "checking";
 updateReminderUI();
 var timeoutId;
 var attempt = Promise.resolve().then(function () { return navigator.serviceWorker.register("./sw.js"); });
 var timeout = new Promise(function (resolve, reject) { timeoutId = setTimeout(function () { reject(new Error("délai de préparation dépassé")); }, 10000); });
 return Promise.race([attempt, timeout]).then(function (reg) {
  clearTimeout(timeoutId);
  swRegistration = reg;
  swState = "ready";
  swError = "";
  watchServiceWorkerRegistration(reg);
  updateReminderUI();
  return reg;
 }).catch(function (err) {
  clearTimeout(timeoutId);
  swState = "failed";
  swError = err && err.message ? err.message : "enregistrement refusé";
  updateReminderUI();
  return null;
 });
}

export function enableHomeworkReminders() {
 var unsupported = reminderApiProblem();
 if (unsupported) { reminderStatus(unsupported); return; }
 if (Notification.permission === "denied") { updateReminderUI(); return; }
 try {
  Notification.requestPermission().then(function (permission) {
   if (permission !== "granted") {
    reminderStatus("Autorisation non accordée : aucun rappel ne sera envoyé.");
    updateReminderUI();
    return;
   }
   var settings = readReminderSettings();
   settings.enabled = true;
   if (!saveReminderSettings(settings)) { reminderStatus("Impossible d’enregistrer ce réglage sur l’appareil."); return; }
   updateReminderUI();
   showLocalReminder("Rappels activés", "Les échéances seront vérifiées pendant l’utilisation de l’application.", "homework-reminders-enabled").catch(function () {
    reminderStatus("Autorisation accordée, mais la notification de confirmation n’a pas pu être affichée.");
   });
   checkHomeworkReminders();
  }).catch(function () { reminderStatus("Le navigateur n’a pas pu demander l’autorisation."); });
 } catch (e) { reminderStatus("Impossible de demander l’autorisation dans ce navigateur."); }
}

export function testHomeworkReminder() {
 if (reminderApiProblem()) { updateReminderUI(); return; }
 if (Notification.permission !== "granted") { reminderStatus("Active d’abord les notifications."); return; }
 showLocalReminder("Notification test", "Si tu vois ce message, les notifications fonctionnent sur cet appareil.", "homework-reminder-test-" + Date.now()).then(function () {
  reminderStatus("Notification test envoyée. Vérifie les notifications de ton appareil.");
 }).catch(function () {
  reminderStatus("Échec de la notification test. Vérifie les réglages du navigateur et le service worker.");
 });
}

export function checkHomeworkReminders() {
 var settings = readReminderSettings();
 if (!settings.enabled || !("Notification" in window) || Notification.permission !== "granted" || swState !== "ready") return;
 var now = new Date(), sent = readSentReminders(), sentSet = {};
 sent.forEach(function (id) { sentSet[id] = true; });
 var newlySent = [];
 state.homework.forEach(function (x) {
  if (!x || x.status === "done" || !x.dueDate) return;
  var deadline = localDateTime(x.dueDate, x.dueTime);
  if (!deadline || isNaN(deadline.getTime()) || deadline <= now) return;
  var parts = x.dueDate.split("-").map(Number);
  var dueMorning = new Date(parts[0], parts[1] - 1, parts[2], 7, 0, 0, 0);
  var dayBefore = new Date(parts[0], parts[1] - 1, parts[2] - 1, 18, 0, 0, 0);
  var reminders = [
   { kind: "veille", at: dayBefore, body: "Échéance demain : " },
   { kind: "jour", at: dueMorning, body: "Échéance aujourd’hui : " }
  ];
  reminders.forEach(function (r) {
   var id = x.id + "|" + x.dueDate + "|" + r.kind;
   if (sentSet[id] || now < r.at || now >= deadline) return;
   if (r.kind === "veille" && now >= dueMorning) return;
   sentSet[id] = true;
   newlySent.push({
    id: id,
    title: "Devoir à rendre",
    body: r.body + x.title + " — " + subjectLabel(x.subjectId) + " (" + niceDate(x.dueDate) + (x.dueTime ? " à " + x.dueTime : "") + ")"
   });
  });
 });
 if (!newlySent.length) return;
 var queue = Promise.resolve();
 newlySent.forEach(function (item) {
  queue = queue.then(function () {
   return showLocalReminder(item.title, item.body, item.id).then(function () { sent.push(item.id); }).catch(function () { delete sentSet[item.id]; });
  });
 });
 queue.then(function () {
  sent = sent.filter(function (id) { return !!sentSet[id]; });
  if (sent.length > 500) sent = sent.slice(sent.length - 500);
  try { localStorage.setItem(REMINDER_SENT_KEY, JSON.stringify(sent)); } catch (e) {}
 });
}

export function startReminderChecks() {
 if (reminderTimer) clearInterval(reminderTimer);
 checkHomeworkReminders();
 reminderTimer = setInterval(checkHomeworkReminders, 60000);
 document.addEventListener("visibilitychange", function () {
  if (!document.hidden) {
   checkHomeworkReminders();
   if (swRegistration && swRegistration.update) swRegistration.update().catch(function () {});
  }
 });
 window.addEventListener("pageshow", checkHomeworkReminders);
 updateReminderUI();
}
