import { $, esc, niceDate, dateKey, pad } from "./utils.js";
import { state, getAcademicSubjects, subjectName, emit } from "./store.js";

var STORAGE_KEY = "edt-events-v1";
var events = [];
var editEventId = null;
var draftExamDays = { "1": [], "2": [], "3": [], "4": [] };

/* Couche d'abstraction asynchrone prête pour une future synchronisation Supabase */
export var eventStorage = {
 loadAll: async function () {
  try {
   var raw = localStorage.getItem(STORAGE_KEY);
   var parsed = raw ? JSON.parse(raw) : [];
   return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
   return [];
  }
 },
 saveAll: async function (list) {
  try {
   localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
   return true;
  } catch (e) {
   return false;
  }
 }
};

function parseYMD(str) {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(str || "")) return null;
 var p = str.split("-").map(Number);
 return new Date(p[0], p[1] - 1, p[2]);
}

function addDaysStr(str, delta) {
 var d = parseYMD(str);
 if (!d) return str;
 d.setDate(d.getDate() + delta);
 return dateKey(d);
}

function diffDays(fromStr, toStr) {
 var a = parseYMD(fromStr), b = parseYMD(toStr);
 if (!a || !b) return 0;
 return Math.round((b.getTime() - a.getTime()) / 86400000);
}

function snapToMondayStr(str) {
 var d = parseYMD(str);
 if (!d) return str;
 var day = d.getDay();
 var offset = day === 0 ? -6 : (1 - day);
 d.setDate(d.getDate() + offset);
 return dateKey(d);
}

function normalizeExamDays(daysObj) {
 var out = { "1": [], "2": [], "3": [], "4": [] };
 if (!daysObj || typeof daysObj !== "object") return out;
 ["1", "2", "3", "4"].forEach(function (k) {
  var arr = Array.isArray(daysObj[k]) ? daysObj[k] : [];
  out[k] = arr.filter(function (x) {
   return x && typeof x.subjectId === "string" && Number.isFinite(Number(x.start)) && Number.isFinite(Number(x.end)) && Number(x.end) > Number(x.start);
  }).map(function (x) {
   return { subjectId: x.subjectId, start: Number(x.start), end: Number(x.end) };
  });
 });
 return out;
}

export function loadEvents() {
 try {
  var raw = localStorage.getItem(STORAGE_KEY);
  var arr = raw ? JSON.parse(raw) : [];
  events = Array.isArray(arr) ? arr.filter(function (ev) {
   return ev && typeof ev.id === "string" && (ev.type === "holiday" || ev.type === "exam_week" || ev.type === "quiz_alert");
  }).map(function (ev) {
   if (ev.type === "exam_week") {
    var mon = snapToMondayStr(ev.startDate || dateKey());
    return Object.assign({}, ev, { startDate: mon, endDate: addDaysStr(mon, 3), days: normalizeExamDays(ev.days) });
   }
   return ev;
  }) : [];
 } catch (e) {
  events = [];
 }
}

function persistEvents() {
 return eventStorage.saveAll(events);
}

export function getEvents() {
 return events.slice();
}

export function getActiveHoliday(targetDate) {
 var d = targetDate || dateKey();
 return events.find(function (e) {
  return e.type === "holiday" && e.startDate && e.endDate && e.startDate <= d && d <= e.endDate;
 }) || null;
}

export function getHolidayResumeInfo(holiday, fromDate) {
 if (!holiday || !holiday.endDate) return null;
 var ref = fromDate || dateKey();
 var resume = addDaysStr(holiday.endDate, 1);
 var rd = parseYMD(resume);
 if (rd && rd.getDay() === 0) resume = addDaysStr(resume, 1);
 var days = Math.max(1, diffDays(ref, resume));
 return { resumeDate: resume, daysRemaining: days };
}

export function getActiveExamWeek(targetDate) {
 var d = targetDate || dateKey();
 return events.find(function (e) {
  return e.type === "exam_week" && e.startDate && e.endDate && e.startDate <= d && d <= e.endDate;
 }) || null;
}

export function getUpcomingExamWeek(targetDate) {
 var d = targetDate || dateKey();
 var future = events.filter(function (e) { return e.type === "exam_week" && e.startDate > d; });
 if (!future.length) return null;
 future.sort(function (a, b) { return a.startDate.localeCompare(b.startDate); });
 var next = future[0];
 return { event: next, daysRemaining: diffDays(d, next.startDate) };
}

export function getActiveQuizAlerts(targetDate) {
 var d = targetDate || dateKey();
 return events.filter(function (e) { return e.type === "quiz_alert" && e.date && e.date >= d; })
  .map(function (e) { return { event: e, subjectId: e.subjectId, daysRemaining: diffDays(d, e.date) }; })
  .sort(function (a, b) { return a.daysRemaining - b.daysRemaining; });
}

export function getQuizAlertForSubject(subjectId, targetDate) {
 var alerts = getActiveQuizAlerts(targetDate);
 var found = alerts.find(function (a) {
  if (a.subjectId === subjectId) return true;
  if (subjectId === "tp" && !state.S.mel && a.subjectId === "mel") return true;
  return false;
 });
 return found || null;
}

/* ---- Interface modale #dEvents ---- */
function t2str(x) {
 var h = Math.floor(x), m = Math.round((x - h) * 60);
 return pad(h) + ":" + pad(m);
}
function str2t(v) {
 var p = String(v).split(":");
 return (+p[0]) + (+p[1]) / 60;
}

function renderExamDayBuilders() {
 var subjects = getAcademicSubjects();
 var box = $("evExamDays");
 if (!box) return;
 var dayLabels = { "1": "Lundi", "2": "Mardi", "3": "Mercredi", "4": "Jeudi" };
 var subOpts = subjects.map(function (s) {
  return '<option value="' + esc(s.id) + '">' + esc(s.icon + " " + s.name) + "</option>";
 }).join("");

 box.innerHTML = ["1", "2", "3", "4"].map(function (dk) {
  var list = draftExamDays[dk] || [];
  var itemsHtml = list.length ? list.map(function (item, idx) {
   return "<div class='ev-exam-chip'><span>" + esc(subjectName(item.subjectId)) + " · " + t2str(item.start) + "–" + t2str(item.end) + "</span><button type='button' data-rm-exam='" + dk + ":" + idx + "' aria-label='Retirer'>✕</button></div>";
  }).join("") : "<small class='ev-muted'>Aucune épreuve ce jour</small>";

  return "<div class='ev-exam-day'>" +
   "<div class='ev-exam-day-head'><strong>" + dayLabels[dk] + "</strong></div>" +
   "<div class='ev-exam-chips'>" + itemsHtml + "</div>" +
   "<div class='ev-exam-addrow'>" +
   "<select data-ex-sub='" + dk + "'>" + subOpts + "</select>" +
   "<input type='time' data-ex-s='" + dk + "' value='08:00'>" +
   "<input type='time' data-ex-e='" + dk + "' value='10:00'>" +
   "<button type='button' class='gh' data-add-exam='" + dk + "'>＋</button>" +
   "</div></div>";
 }).join("");
}

function syncEventTypeFields() {
 var type = $("evType").value;
 $("evHolidayFields").hidden = type !== "holiday";
 $("evExamFields").hidden = type !== "exam_week";
 $("evQuizFields").hidden = type !== "quiz_alert";
 if (type === "exam_week") updateExamRangeHint();
}

function updateExamRangeHint() {
 var val = $("evExamStart").value;
 if (!val) return;
 var mon = snapToMondayStr(val);
 var thu = addDaysStr(mon, 3);
 $("evExamRangeHint").textContent = "Session de 4 jours : du Lundi " + niceDate(mon) + " au Jeudi " + niceDate(thu) + ".";
}

function renderEventsList() {
 var box = $("evList");
 if (!box) return;
 if (!events.length) {
  box.innerHTML = "<div class='grade-empty'>Aucun événement daté enregistré. Ajoute des congés, une semaine de devoirs ou une interro pressentie ci-dessus.</div>";
  return;
 }
 var sorted = events.slice().sort(function (a, b) {
  return (a.startDate || a.date || "").localeCompare(b.startDate || b.date || "");
 });
 box.innerHTML = sorted.map(function (ev) {
  var badge = ev.type === "holiday" ? "🏖️ Congés" : ev.type === "exam_week" ? "📝 Devoirs 4j" : "⚡ Interro";
  var title = ev.type === "quiz_alert" ? (subjectName(ev.subjectId) + (ev.chapter ? " — " + ev.chapter : "")) : ev.label;
  var dates = ev.type === "quiz_alert" ? ("Prévue le " + niceDate(ev.date)) : ("Du " + niceDate(ev.startDate) + " au " + niceDate(ev.endDate));
  return "<div class='grade-row'><div><strong>" + esc(badge + " · " + title) + "</strong><small>" + esc(dates) + "</small></div><span></span><span><button type='button' data-edit-ev='" + esc(ev.id) + "' aria-label='Modifier'>✏️</button> <button type='button' data-del-ev='" + esc(ev.id) + "' aria-label='Supprimer'>🗑️</button></span></div>";
 }).join("");
}

export function openEventsModal(evId) {
 var ev = evId ? events.find(function (x) { return x.id === evId; }) : null;
 editEventId = ev ? ev.id : null;
 $("evForm").reset();
 $("evError").textContent = "";

 var subjects = getAcademicSubjects();
 $("evQuizSub").innerHTML = subjects.map(function (s) {
  return '<option value="' + esc(s.id) + '">' + esc(s.icon + " " + s.name) + "</option>";
 }).join("");

 var today = dateKey();
 $("evType").value = ev ? ev.type : "holiday";
 $("evHolLabel").value = ev && ev.type === "holiday" ? ev.label : "Congés";
 $("evHolStart").value = ev && ev.type === "holiday" ? ev.startDate : today;
 $("evHolEnd").value = ev && ev.type === "holiday" ? ev.endDate : addDaysStr(today, 6);

 var mon = snapToMondayStr(ev && ev.type === "exam_week" ? ev.startDate : addDaysStr(today, 7));
 $("evExamLabel").value = ev && ev.type === "exam_week" ? ev.label : "Semaine de devoirs sur table";
 $("evExamStart").value = mon;
 draftExamDays = ev && ev.type === "exam_week" ? normalizeExamDays(ev.days) : { "1": [], "2": [], "3": [], "4": [] };

 $("evQuizSub").value = ev && ev.type === "quiz_alert" ? ev.subjectId : (subjects[0] ? subjects[0].id : "");
 $("evQuizDate").value = ev && ev.type === "quiz_alert" ? ev.date : addDaysStr(today, 1);
 $("evQuizChapter").value = ev && ev.type === "quiz_alert" ? (ev.chapter || "") : "";

 $("evSubmitBtn").textContent = ev ? "Mettre à jour" : "Ajouter l’événement";
 $("evCancelEdit").hidden = !ev;

 syncEventTypeFields();
 renderExamDayBuilders();
 renderEventsList();
 var dlg = $("dEvents");
 if (!dlg.open) dlg.showModal();
}

export function setupEventsControls() {
 var btn = $("evBtn");
 if (btn) btn.onclick = function () { openEventsModal(null); };

 $("evType").onchange = syncEventTypeFields;
 $("evExamStart").onchange = updateExamRangeHint;
 $("evClose").onclick = function () { $("dEvents").close(); };
 $("evCancelEdit").onclick = function () { openEventsModal(null); };

 $("evExamDays").onclick = function (e) {
  var addBtn = e.target.closest("[data-add-exam]");
  if (addBtn) {
   var dk = addBtn.dataset.addExam;
   var sub = $("evExamDays").querySelector("[data-ex-sub='" + dk + "']").value;
   var s = str2t($("evExamDays").querySelector("[data-ex-s='" + dk + "']").value);
   var end = str2t($("evExamDays").querySelector("[data-ex-e='" + dk + "']").value);
   if (isNaN(s) || isNaN(end) || end <= s) {
    $("evError").textContent = "Heure de fin doit être après l’heure de début.";
    return;
   }
   $("evError").textContent = "";
   draftExamDays[dk].push({ subjectId: sub, start: s, end: end });
   renderExamDayBuilders();
   return;
  }
  var rmBtn = e.target.closest("[data-rm-exam]");
  if (rmBtn) {
   var p = rmBtn.dataset.rmExam.split(":");
   draftExamDays[p[0]].splice(+p[1], 1);
   renderExamDayBuilders();
  }
 };

 $("evForm").onsubmit = function (e) {
  e.preventDefault();
  var type = $("evType").value;
  var item = null;

  if (type === "holiday") {
   var hl = $("evHolLabel").value.trim() || "Congés";
   var hs = $("evHolStart").value, he = $("evHolEnd").value;
   if (!hs || !he || he < hs) { $("evError").textContent = "Vérifie les dates de début et de fin."; return; }
   item = { id: editEventId || ("ev-" + Date.now().toString(36)), type: "holiday", label: hl, startDate: hs, endDate: he };
  } else if (type === "exam_week") {
   var el = $("evExamLabel").value.trim() || "Semaine de devoirs";
   var es = $("evExamStart").value;
   if (!es) { $("evError").textContent = "Choisis une date pour la semaine de devoirs."; return; }
   var mon = snapToMondayStr(es), thu = addDaysStr(mon, 3);
   var totalExams = ["1", "2", "3", "4"].reduce(function (a, k) { return a + draftExamDays[k].length; }, 0);
   if (!totalExams) { $("evError").textContent = "Ajoute au moins une épreuve sur Lundi → Jeudi."; return; }
   item = { id: editEventId || ("ev-" + Date.now().toString(36)), type: "exam_week", label: el, startDate: mon, endDate: thu, days: normalizeExamDays(draftExamDays) };
  } else {
   var qs = $("evQuizSub").value, qd = $("evQuizDate").value, qc = $("evQuizChapter").value.trim();
   if (!qs || !qd) { $("evError").textContent = "Choisis la matière et la date estimée."; return; }
   item = { id: editEventId || ("ev-" + Date.now().toString(36)), type: "quiz_alert", subjectId: qs, date: qd, chapter: qc };
  }

  if (editEventId) {
   var idx = events.findIndex(function (x) { return x.id === editEventId; });
   if (idx >= 0) events[idx] = item; else events.push(item);
  } else {
   events.push(item);
  }
  persistEvents();
  openEventsModal(null);
  emit("events:changed");
 };

 $("evList").onclick = function (e) {
  var edBtn = e.target.closest("[data-edit-ev]");
  if (edBtn) { openEventsModal(edBtn.dataset.editEv); return; }
  var delBtn = e.target.closest("[data-del-ev]");
  if (delBtn && confirm("Supprimer cet événement daté ?")) {
   events = events.filter(function (x) { return x.id !== delBtn.dataset.delEv; });
   persistEvents();
   renderEventsList();
   emit("events:changed");
  }
 };
}
