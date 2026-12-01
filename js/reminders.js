import { $ } from "./utils.js";
import { state, subjectLabel } from "./store.js";

var STORAGE_KEY = "edt-notified-keys-v1";
var SETTINGS_KEY = "edt-homework-reminders-v1";
var inFlightKeys = new Set();
var swReadyReg = null;
var swState = "checking";
var swError = "";

/* Couche de persistance (aujourd'hui localStorage -> demain remplaçable par Supabase async) */
export var reminderStorage = {
 hasNotified: async function (key) {
  try {
   var raw = localStorage.getItem(STORAGE_KEY);
   var list = raw ? JSON.parse(raw) : [];
   return Array.isArray(list) && list.indexOf(key) !== -1;
  } catch (e) {
   return false;
  }
 },
 markNotified: async function (key, meta) {
  try {
   var raw = localStorage.getItem(STORAGE_KEY);
   var list = raw ? JSON.parse(raw) : [];
   if (!Array.isArray(list)) list = [];
   if (list.indexOf(key) === -1) {
    list.push(key);
    if (list.length > 500) list = list.slice(list.length - 500);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
   }
  } catch (e) {}
  void meta;
 }
};

function readSettings() {
 try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}"); }
 catch (e) { return {}; }
}

function saveSettings(val) {
 try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(val)); return true; }
 catch (e) { return false; }
}

function formatLocalDate(date) {
 var d = date || new Date();
 return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function addDays(dateStr, deltaDays) {
 var p = dateStr.split("-").map(Number);
 return formatLocalDate(new Date(p[0], p[1] - 1, p[2] + deltaDays));
}

export function normalizeHomework(item) {
 var subj = item.subject || item.matiere || (item.subjectId ? subjectLabel(item.subjectId) : "");
 return {
  id: String(item.id != null ? item.id : (item.uid != null ? item.uid : "")),
  title: item.title || item.titre || item.name || "Devoir",
  subject: subj,
  dueDate: String(item.dueDate || item.dateLimite || item.deadline || "").slice(0, 10),
  completed: item.status === "done" || Boolean(item.completed || item.done || item.termine)
 };
}

export function getDueReminderWindow(dueDateStr, now) {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDateStr)) return null;
 var ref = now || new Date();
 var todayStr = formatLocalDate(ref);
 var tomorrowStr = addDays(todayStr, 1);
 var hour = ref.getHours();

 if (dueDateStr === tomorrowStr && hour >= 18) {
  return { type: "eve_18h", label: "Demain · Rappel de 18 h" };
 }
 if (dueDateStr === todayStr && hour >= 7) {
  return { type: "day_7h", label: "Aujourd’hui · Rappel de 7 h" };
 }
 return null;
}

function reminderApiProblem() {
 if (!window.isSecureContext) return "Les notifications nécessitent HTTPS (ou localhost).";
 if (!("Notification" in window)) return "Ce navigateur ne prend pas en charge les notifications.";
 if (!("serviceWorker" in navigator)) return "Le service worker n’est pas disponible dans ce navigateur.";
 return "";
}

function setReminderStatusText(msg) {
 var el = $("reminderStatus");
 if (el) el.textContent = msg;
}

export function setReminderSwStatus(nextState, reg, errMsg) {
 swState = nextState;
 swReadyReg = reg || null;
 swError = errMsg || "";
 updateReminderUI();
}

export function updateReminderUI() {
 var unsupported = reminderApiProblem();
 var settings = readSettings();
 var permission = ("Notification" in window) ? Notification.permission : "unsupported";
 var enabled = settings.enabled === true && permission === "granted";
 var enable = $("reminderEnable"), test = $("reminderTest");
 if (!enable || !test) return;
 enable.disabled = !!unsupported || permission === "denied";
 test.disabled = !!unsupported || !enabled || swState !== "ready";

 if (unsupported) setReminderStatusText(unsupported);
 else if (permission === "denied") setReminderStatusText("Notifications bloquées par le navigateur. Autorise-les dans les réglages du site, puis recharge l’application.");
 else if (swState === "checking") setReminderStatusText("Préparation du service de notifications… Tu peux déjà consulter tes devoirs.");
 else if (swState === "failed") setReminderStatusText("Service de notifications indisponible : " + (swError || "vérifie le déploiement de sw.js") + ". Les alertes dans l’application restent actives.");
 else if (enabled) setReminderStatusText("Rappels activés (veille 18 h & jour J 7 h, avec rattrapage automatique à l’ouverture).");
 else if (permission === "granted") setReminderStatusText("Autorisation accordée, mais les rappels ne sont pas activés.");
 else setReminderStatusText("Rappels désactivés. Active-les pour recevoir les notifications du navigateur.");

 enable.textContent = enabled ? "Rappels activés" : "Activer les rappels";
}

async function showSystemNotification(title, body, tag, onClick) {
 var settings = readSettings();
 if (!settings.enabled || !("Notification" in window) || Notification.permission !== "granted") return;

 try {
  var reg = swReadyReg || (navigator.serviceWorker && navigator.serviceWorker.getRegistration ? await navigator.serviceWorker.getRegistration("./") : null);
  if (reg && typeof reg.showNotification === "function") {
   await reg.showNotification(title, {
    body: body,
    icon: "./icons/icon-192.png",
    badge: "./icons/icon-192.png",
    tag: tag || title,
    renotify: false,
    data: { url: "./" }
   });
   return;
  }
 } catch (e) {}

 try {
  var notif = new Notification(title, { body: body, tag: tag || title });
  notif.onclick = function () {
   window.focus();
   if (typeof onClick === "function") onClick();
   notif.close();
  };
 } catch (e) {}
}

export async function enableHomeworkReminders(callbacks) {
 var unsupported = reminderApiProblem();
 if (unsupported) { setReminderStatusText(unsupported); return; }
 if (Notification.permission === "denied") { updateReminderUI(); return; }
 try {
  var permission = await Notification.requestPermission();
  if (permission !== "granted") {
   setReminderStatusText("Autorisation non accordée : aucun rappel système ne sera envoyé.");
   updateReminderUI();
   return;
  }
  var settings = readSettings();
  settings.enabled = true;
  if (!saveSettings(settings)) {
   setReminderStatusText("Impossible d’enregistrer ce réglage sur l’appareil.");
   return;
  }
  updateReminderUI();
  await showSystemNotification("My EDT · Rappels activés", "Veille à 18 h et jour J à 7 h, avec rattrapage automatique.", "edt-reminders-enabled");
  await checkHomeworkReminders(state.homework, callbacks);
 } catch (e) {
  setReminderStatusText("Le navigateur n’a pas pu demander l’autorisation.");
 }
}

export async function testHomeworkReminder() {
 if (reminderApiProblem()) { updateReminderUI(); return; }
 if (Notification.permission !== "granted") { setReminderStatusText("Active d’abord les notifications."); return; }
 try {
  await showSystemNotification("My EDT · Notification test", "Si tu vois ce message, les notifications fonctionnent sur cet appareil.", "edt-test-" + Date.now());
  setReminderStatusText("Notification test envoyée. Vérifie les notifications de ton appareil.");
 } catch (e) {
  setReminderStatusText("Échec de la notification test.");
 }
}

export async function checkHomeworkReminders(homeworks, callbacks) {
 if (!Array.isArray(homeworks) || homeworks.length === 0) return [];
 var opts = callbacks || {};
 var now = new Date();
 var triggered = [];

 for (var i = 0; i < homeworks.length; i++) {
  var hw = normalizeHomework(homeworks[i]);
  if (!hw.id || !hw.dueDate || hw.completed) continue;

  var win = getDueReminderWindow(hw.dueDate, now);
  if (!win) continue;

  var key = hw.id + "__" + win.type + "__" + hw.dueDate;
  if (inFlightKeys.has(key)) continue;

  var alreadyDone = await reminderStorage.hasNotified(key);
  if (alreadyDone) continue;

  inFlightKeys.add(key);
  try {
   await reminderStorage.markNotified(key, { homeworkId: hw.id, type: win.type, dueDate: hw.dueDate });
   var payload = {
    id: hw.id,
    title: hw.title,
    subject: hw.subject,
    dueDate: hw.dueDate,
    windowType: win.type,
    label: win.label
   };
   triggered.push(payload);
   if (typeof opts.onInAppAlert === "function") opts.onInAppAlert(payload);

   var headline = hw.subject ? ("My EDT · " + hw.subject + " (" + win.label + ")") : ("My EDT · " + win.label);
   await showSystemNotification(headline, hw.title + " — Échéance : " + hw.dueDate, key, opts.onOpenHomework);
  } finally {
   inFlightKeys.delete(key);
  }
 }
 return triggered;
}

export function startReminderWatcher(getHomeworks, callbacks) {
 var run = function () { return checkHomeworkReminders(getHomeworks(), callbacks); };
 run();

 var onVisibility = function () { if (document.visibilityState === "visible") run(); };
 var onFocus = function () { run(); };

 document.addEventListener("visibilitychange", onVisibility);
 window.addEventListener("focus", onFocus);
 var timerId = window.setInterval(run, 60000);

 return function () {
  document.removeEventListener("visibilitychange", onVisibility);
  window.removeEventListener("focus", onFocus);
  window.clearInterval(timerId);
 };
}
