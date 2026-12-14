import { $ } from "./utils.js";
import { emit } from "./store.js";
import { SoundEngine } from "./audio.js";

var PREFS_KEY = "edt-notify-prefs-v1";

export var DEFAULT_NOTIFY_PREFS = {
 hw_eve_18h: true,
 hw_day_7h: true,
 course_30m: false,
 course_15m: true,
 course_5m: false,
 course_end: false,
 event_quiz: true,
 event_exam: true,
 life_end: true,
 life_habits_20h: false
};

export function getNotifyPrefs() {
 try {
  var raw = localStorage.getItem(PREFS_KEY);
  var parsed = raw ? JSON.parse(raw) : {};
  return Object.assign({}, DEFAULT_NOTIFY_PREFS, parsed && typeof parsed === "object" ? parsed : {});
 } catch (e) {
  return Object.assign({}, DEFAULT_NOTIFY_PREFS);
 }
}

export function saveNotifyPrefs(next) {
 try {
  localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  return true;
 } catch (e) {
  return false;
 }
}

export function openNotifyPrefsModal() {
 var prefs = getNotifyPrefs();
 Object.keys(DEFAULT_NOTIFY_PREFS).forEach(function (k) {
  var chk = $("np_" + k);
  if (chk) chk.checked = !!prefs[k];
 });
 var dlg = $("dNotifyPrefs");
 if (dlg && !dlg.open) dlg.showModal();
}

export function setupNotifyPrefsControls() {
 document.addEventListener("click", function (e) {
  if (e.target.closest("[data-open-notify-prefs]")) {
   SoundEngine.click();
   openNotifyPrefsModal();
  }
 });

 var cancelBtn = $("npCancel");
 if (cancelBtn) cancelBtn.onclick = function () { SoundEngine.click(); $("dNotifyPrefs").close(); };

 var form = $("notifyPrefsForm");
 if (form) {
  form.onsubmit = function (e) {
   e.preventDefault();
   var next = {};
   Object.keys(DEFAULT_NOTIFY_PREFS).forEach(function (k) {
    var chk = $("np_" + k);
    next[k] = chk ? !!chk.checked : DEFAULT_NOTIFY_PREFS[k];
   });
   saveNotifyPrefs(next);
   $("dNotifyPrefs").close();
   SoundEngine.success();
   emit("notifyPrefs:changed", next);
  };
 }
}
