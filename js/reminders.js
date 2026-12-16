import { $, fh, dateKey, todayNum, niceDate } from "./utils.js";
import { state, subjectLabel, subjectName, isLifeBlockDone, isLifeHabitDone } from "./store.js";
import { getNotifyPrefs } from "./notifyPrefs.js";
import { getActiveHoliday, getActiveExamWeek, getUpcomingExamWeek, getActiveQuizAlerts } from "./events.js";

var STORAGE_KEY = "edt-notified-keys-v1";
var SETTINGS_KEY = "edt-homework-reminders-v1";
var inFlightKeys = new Set();
var swReadyReg = null;
var swState = "checking";
var swError = "";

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
    if (list.length > 600) list = list.slice(list.length - 600);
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

export function getDueReminderWindow(dueDateStr, now, prefs) {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDateStr)) return null;
 var p = prefs || getNotifyPrefs();
 var ref = now || new Date();
 var todayStr = formatLocalDate(ref);
 var tomorrowStr = addDays(todayStr, 1);
 var hour = ref.getHours();

 if (p.hw_eve_18h && dueDateStr === tomorrowStr && hour >= 18) {
  return { type: "eve_18h", label: "Demain · Rappel de 18 h" };
 }
 if (p.hw_day_7h && dueDateStr === todayStr && hour >= 7) {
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
 else if (swState === "failed") setReminderStatusText("Service de notifications indisponible : " + (swError || "vérifie sw.js") + ". Les alertes dans l’application restent actives.");
 else if (enabled) setReminderStatusText("Notifications activées selon tes préférences (devoirs, cours, événements et habitudes).");
 else if (permission === "granted") setReminderStatusText("Autorisation accordée, mais les rappels ne sont pas activés.");
 else setReminderStatusText("Notifications système désactivées. Active-les ou règle tes alertes via « Préférences ».");

 enable.textContent = enabled ? "Notifications activées" : "Activer les notifications";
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
  await showSystemNotification("My EDT · Notifications activées", "Tes alertes actives suivront désormais tes préférences.", "edt-reminders-enabled");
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

async function dispatchAlert(key, meta, payload, headline, body, opts) {
 if (inFlightKeys.has(key)) return false;
 /* Réservation synchrone AVANT tout await : sans elle, deux passages concurrents du
    check peuvent franchir le test ci-dessus pendant le await de hasNotified et
    déclencher deux fois la même alerte. */
 inFlightKeys.add(key);
 try {
  var alreadyDone = await reminderStorage.hasNotified(key);
  if (alreadyDone) return false;

  await reminderStorage.markNotified(key, meta);
  if (typeof opts.onInAppAlert === "function") opts.onInAppAlert(payload);
  try {
   await showSystemNotification(headline, body, key, opts.onOpenHomework);
  } catch (e) {
   /* Alerte système bloquée (permission retirée, SW indisponible…) : on n'interrompt
      pas la boucle de check, l'alerte in-app a déjà informé l'utilisateur et la clé
      reste marquée comme notifiée pour éviter le spam à chaque tick. */
  }
  return true;
 } finally {
  inFlightKeys.delete(key);
 }
}

export async function checkHomeworkReminders(homeworks, callbacks) {
 var opts = callbacks || {};
 var prefs = getNotifyPrefs();
 var now = new Date();
 var todayStr = dateKey(now);
 var td = todayNum();
 var nowMin = now.getHours() * 60 + now.getMinutes();
 var triggered = [];

 /* 1. Devoirs (veille 18h & jour J 7h avec rattrapage) */
 if (Array.isArray(homeworks) && homeworks.length) {
  for (var i = 0; i < homeworks.length; i++) {
   var hw = normalizeHomework(homeworks[i]);
   if (!hw.id || !hw.dueDate || hw.completed) continue;
   var win = getDueReminderWindow(hw.dueDate, now, prefs);
   if (!win) continue;

   var key = hw.id + "__" + win.type + "__" + hw.dueDate;
   var payload = { kind: "homework", id: hw.id, title: hw.title, subject: hw.subject, dueDate: hw.dueDate, windowType: win.type, label: win.label };
   var headline = hw.subject ? ("My EDT · " + hw.subject + " (" + win.label + ")") : ("My EDT · " + win.label);
   if (await dispatchAlert(key, { type: win.type }, payload, headline, hw.title + " — Échéance : " + niceDate(hw.dueDate), opts)) {
    triggered.push(payload);
   }
  }
 }

 /* 2. Cours (pré-alertes -30m, -15m, -5m et fin de cours, désactivées en congés/examens) */
 var holiday = getActiveHoliday(todayStr);
 var examWeek = getActiveExamWeek(todayStr);
 if (!holiday && !examWeek && (prefs.course_30m || prefs.course_15m || prefs.course_5m || prefs.course_end)) {
  for (var j = 0; j < state.B.length; j++) {
   var b = state.B[j];
   if (b[0] !== td || b[1] === "free" || !state.S[b[1]]) continue;
   var sName = state.S[b[1]][1] + " " + state.S[b[1]][0];
   var startMin = Math.round(b[2] * 60), endMin = Math.round(b[3] * 60);
   var diffToStart = startMin - nowMin, diffFromEnd = nowMin - endMin;
   var milestone = null;

   if (prefs.course_30m && diffToStart <= 30 && diffToStart > 15) milestone = { k: "30m", lbl: "Dans " + diffToStart + " min", body: "Début à " + fh(b[2]) };
   else if (prefs.course_15m && diffToStart <= 15 && diffToStart > 5) milestone = { k: "15m", lbl: "Dans " + diffToStart + " min", body: "Prépare tes affaires · " + fh(b[2]) };
   else if (prefs.course_5m && diffToStart <= 5 && diffToStart > 0) milestone = { k: "5m", lbl: "Imminent (" + diffToStart + " min)", body: "Le cours commence à " + fh(b[2]) };
   else if (prefs.course_end && diffFromEnd >= 0 && diffFromEnd <= 20) milestone = { k: "end", lbl: "Fin de cours", body: sName + " terminé (" + fh(b[3]) + ")" };

   if (milestone) {
    var cKey = "course__" + todayStr + "__" + b[0] + "_" + b[1] + "_" + b[2] + "_" + b[3] + "__" + milestone.k;
    var cPayload = { kind: "course", title: sName, label: "Cours · " + milestone.lbl, subject: milestone.body, dueDate: fh(b[2]) + "–" + fh(b[3]) };
    await dispatchAlert(cKey, { type: "course_" + milestone.k }, cPayload, "My EDT · " + milestone.lbl, sName + " (" + milestone.body + ")", opts);
   }
  }
 }

 /* 3. Événements (Interros pressenties & Semaine de devoirs 4j) */
 if (prefs.event_quiz) {
  var quizzes = getActiveQuizAlerts(todayStr);
  for (var q = 0; q < quizzes.length; q++) {
   var qa = quizzes[q];
   if (qa.daysRemaining > 1 || (qa.daysRemaining === 0 && now.getHours() < 7)) continue;
   var qType = qa.daysRemaining === 0 ? "day" : "eve";
   var qKey = "quiz__" + qa.event.id + "__" + qType + "__" + qa.event.date;
   var qName = subjectName(qa.subjectId);
   var qLbl = qa.daysRemaining === 0 ? "Interro aujourd’hui" : "Interro pressentie demain";
   var qPayload = { kind: "event", title: qName, label: "⚡ " + qLbl, subject: qa.event.chapter || "Révision rapide conseillée", dueDate: niceDate(qa.event.date) };
   await dispatchAlert(qKey, { type: "quiz" }, qPayload, "My EDT · " + qLbl, qName + (qa.event.chapter ? " (" + qa.event.chapter + ")" : ""), opts);
  }
 }

 if (prefs.event_exam) {
  var upEx = getUpcomingExamWeek(todayStr);
  if (upEx && (upEx.daysRemaining === 3 || upEx.daysRemaining === 1)) {
   var exKey = "exam__" + upEx.event.id + "__J" + upEx.daysRemaining + "__" + upEx.event.startDate;
   var exLbl = upEx.daysRemaining === 1 ? "Compositions demain !" : "Compositions dans 3 jours";
   var exPayload = { kind: "event", title: upEx.event.label, label: "📝 " + exLbl, subject: "Vérifie ta Guideline dans Recommandations", dueDate: niceDate(upEx.event.startDate) };
   await dispatchAlert(exKey, { type: "exam" }, exPayload, "My EDT · " + exLbl, upEx.event.label + " dès le " + niceDate(upEx.event.startDate), opts);
  }
 }

 /* 4. Univers 2 : Fin d'activité planifiée (transition 1 clic) & Bilan du soir 20h */
 if (prefs.life_end) {
  for (var l = 0; l < state.lifeData.B.length; l++) {
   var lb = state.lifeData.B[l];
   if (lb[0] !== td || !state.lifeData.S[lb[1]]) continue;
   if (isLifeBlockDone(todayStr, lb)) continue;
   var lbEndMin = Math.round(lb[3] * 60);
   var lbDiffEnd = nowMin - lbEndMin;
   if (lbDiffEnd >= 0 && lbDiffEnd <= 60) {
    var lName = state.lifeData.S[lb[1]][1] + " " + state.lifeData.S[lb[1]][0];
    var lKey = "lifeend__" + todayStr + "__" + lb[0] + "_" + lb[1] + "_" + lb[2] + "_" + lb[3];
    var lPayload = { kind: "life_end", lifeBlock: lb, dateStr: todayStr, title: "Activité terminée : " + lName, label: "⏱️ Libre & Habitudes", subject: "Fin à " + fh(lb[3]) + " · Valider comme faite ?", dueDate: "" };
    await dispatchAlert(lKey, { type: "life_end" }, lPayload, "My EDT · Fin d’activité", lName + " vient de se terminer. Marquer comme faite ?", opts);
   }
  }
 }

 if (prefs.life_habits_20h && now.getHours() >= 20 && state.lifeData.habits.length > 0) {
  var remHabits = state.lifeData.habits.filter(function (h) { return !isLifeHabitDone(todayStr, h.id); }).length;
  if (remHabits > 0) {
   var hKey = "lifehabits__" + todayStr + "__20h";
   var hPayload = { kind: "life_habits", title: remHabits + " habitude(s) restante(s) ce soir", label: "🌿 Rappel du soir", subject: "Fais un rapide point avant de dormir", dueDate: "" };
   await dispatchAlert(hKey, { type: "life_habits" }, hPayload, "My EDT · Habitudes du soir", "Il te reste " + remHabits + " habitude(s) à cocher aujourd’hui.", opts);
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
