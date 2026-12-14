import { $, esc, todayNum, reportAppError } from "./utils.js";
import {
 state, isLife, activeDays, activeTitle, saveMeta,
 loadMeta, loadSchedule, loadLifeData, loadHomework, loadGrades, syncGradeSubjects,
 toggleLifeBlockDone, on, emit
} from "./store.js";
import { setupInteractionGuards, setupInstallAndUpdateControls, registerAppServiceWorker } from "./pwa.js";
import { SoundEngine } from "./audio.js";
import { startReminderWatcher, checkHomeworkReminders, updateReminderUI } from "./reminders.js";
import { setupNotifyPrefsControls } from "./notifyPrefs.js";
import { loadEvents, setupEventsControls } from "./events.js";
import { loadGuidelineState, renderGuideline } from "./guideline.js";
import { setupHolidayControls, maybeOpenHolidayGreeting, syncHolidayEnvironment } from "./holiday.js";
import { setupPdfExportControls } from "./pdfExport.js";
import { renderIsland, setIslandExpanded, setupIslandControls } from "./island.js";
import { mobileQuery, setDisplayMode, renderSchedule, tick, openSlotModal, setupScheduleControls } from "./schedule.js";
import { renderHomework, refreshHomeworkSubjectFilter, setupHomeworkControls } from "./homework.js";
import { renderGrades, renderCoefficients, setupGradesControls } from "./grades.js";
import { renderLifeHabits, renderLifeStats, setupLifeControls } from "./life.js";
import { renderRecommendations, computeMentalLoad } from "./recommendations.js";
import { playSplashScreen, forceHideSplash } from "./splash.js";
import { ensureLegalConsent, needsLegalConsent, setupLegalControls } from "./legal.js";
import { maybeShowMajorKeynote, needsMajorKeynote, openKeynote, setupKeynoteControls } from "./keynote.js";
import { setupDrawerControls, syncDrawerBadges } from "./drawer.js";
import { setupShockwaveRipple } from "./ripple.js";

function handleFatalError(msg) {
 forceHideSplash();
 reportAppError(msg);
}

window.addEventListener("error", function (ev) { handleFatalError(ev && ev.message ? ev.message : "Erreur JavaScript"); });
window.addEventListener("unhandledrejection", function (ev) { var r = ev && ev.reason; handleFatalError(r && r.message ? r.message : r || "Erreur asynchrone"); });

var toastTimer = null;
var lastOverloaded = false;

function showAppToast(payload) {
 var toast = $("appToast");
 if (!toast || !payload) return;
 if (toastTimer) clearTimeout(toastTimer);

 var isLifeEnd = payload.kind === "life_end" && payload.lifeBlock;
 var actionLabel = isLifeEnd ? "✅ Fait" : "Voir";

 toast.innerHTML =
  "<div class='app-toast-copy'>" +
  "<small>" + esc(payload.label || "Rappel") + "</small>" +
  "<strong>" + esc(payload.title || "Notification") + "</strong>" +
  (payload.subject ? "<span>" + esc(payload.subject) + (payload.dueDate ? " · " + esc(payload.dueDate) : "") + "</span>" : "") +
  "</div>" +
  "<div class='app-toast-acts'>" +
  "<button type='button' id='toastActBtn' class='primary'>" + actionLabel + "</button>" +
  "<button type='button' id='toastClose' aria-label='Fermer'>✕</button>" +
  "</div>";
 toast.hidden = false;

 $("toastActBtn").onclick = function () {
  toast.hidden = true;
  if (isLifeEnd) {
   toggleLifeBlockDone(payload.dateStr, payload.lifeBlock);
   SoundEngine.success("life");
   emit("life:changed");
   return;
  }
  SoundEngine.click();
  if (payload.kind === "life_habits") {
   if (!isLife()) applyUniverse("life", "lifeHabits");
   else showAppView("lifeHabits");
  } else if (payload.kind === "course" || payload.kind === "event") {
   if (isLife()) applyUniverse("school", "schedule");
   else showAppView("schedule");
  } else {
   if (isLife()) applyUniverse("school", "homework");
   else showAppView("homework");
  }
 };

 $("toastClose").onclick = function () { toast.hidden = true; };
 SoundEngine.alert();
 toastTimer = setTimeout(function () { toast.hidden = true; }, 10000);
}

var reminderCallbacks = {
 onInAppAlert: showAppToast,
 onOpenHomework: function () {
  if (isLife()) applyUniverse("school", "homework");
  else showAppView("homework");
 }
};

function checkOverloadTransition() {
 var nowOver = computeMentalLoad().isOverloaded;
 if (nowOver && !lastOverloaded) SoundEngine.alert();
 lastOverloaded = nowOver;
}

function refreshRecommendationsAndGuideline() {
 renderGuideline();
 renderRecommendations();
}

function showAppView(view) {
 state.currentView = view;
 var views = {
  schedule: "scheduleView", homework: "homeworkView", grades: "gradesView",
  recommend: "recommendView", lifeHabits: "lifeHabitsView", lifeStats: "lifeStatsView"
 };
 Object.keys(views).forEach(function (k) {
  var el = $(views[k]);
  if (el) el.hidden = k !== view;
 });

 var navMap = {
  navSchedule: view === "schedule", navHomework: view === "homework",
  navGrades: view === "grades", navRecs: view === "recommend",
  navLifeSchedule: view === "schedule", navLifeHabits: view === "lifeHabits", navLifeStats: view === "lifeStats"
 };
 Object.keys(navMap).forEach(function (id) {
  var btn = $(id);
  if (btn) btn.setAttribute("aria-pressed", navMap[id] ? "true" : "false");
 });

 if (view === "homework") { refreshHomeworkSubjectFilter(); renderHomework(); }
 if (view === "grades") renderGrades();
 if (view === "recommend") refreshRecommendationsAndGuideline();
 if (view === "lifeHabits") renderLifeHabits();
 if (view === "lifeStats") renderLifeStats();
}

function applyUniverse(target, initialView) {
 state.meta.universe = target === "life" ? "life" : "school";
 saveMeta();
 document.documentElement.dataset.universe = state.meta.universe;
 document.title = "My EDT · " + activeTitle();
 var themeMeta = document.querySelector('meta[name="theme-color"]');
 if (themeMeta) themeMeta.setAttribute("content", isLife() ? "#10B981" : "#F5B301");

 [].forEach.call(document.querySelectorAll(".appnav button[data-uni]"), function (btn) {
  btn.hidden = btn.dataset.uni !== state.meta.universe;
 });

 var t = todayNum(), maxD = activeDays().length;
 state.sel = (t >= 1 && t <= maxD) ? t : 1;

 setIslandExpanded(false, true);
 showAppView(initialView || "schedule");
 renderSchedule();
 if (isLife()) { renderLifeHabits(); renderLifeStats(); }
 syncHolidayEnvironment();
}

on("universe:switch", function (target) { applyUniverse(target); });
on("navigate", function (payload) {
 if (!payload) return;
 if (payload.universe && payload.universe !== state.meta.universe) applyUniverse(payload.universe, payload.view);
 else { setIslandExpanded(false, true); showAppView(payload.view); }
});
on("schedule:changed", function () {
 renderSchedule();
 refreshHomeworkSubjectFilter();
 if (isLife()) { renderLifeHabits(); renderLifeStats(); }
 else {
  renderHomework();
  syncGradeSubjects();
  renderGrades();
  if (!$("gradeCoefficients").hidden) renderCoefficients();
  refreshRecommendationsAndGuideline();
 }
 renderIsland();
 checkOverloadTransition();
});
on("events:changed", function () { renderSchedule(); refreshRecommendationsAndGuideline(); renderIsland(); checkOverloadTransition(); });
on("homework:changed", function () {
 renderHomework(); renderSchedule(); refreshRecommendationsAndGuideline(); renderIsland(); checkOverloadTransition();
 checkHomeworkReminders(state.homework, reminderCallbacks);
});
on("grades:changed", function () { renderGrades(); refreshRecommendationsAndGuideline(); renderIsland(); });
on("life:changed", function () { renderLifeHabits(); renderLifeStats(); renderSchedule(); refreshRecommendationsAndGuideline(); renderIsland(); checkOverloadTransition(); });
on("life:schedulePreset", function (p) { if (p) openSlotModal(-1, p.day, p.hour, p.catId); });
on("tick", function () { renderIsland(); });
on("keynote:open", function () { openKeynote(); });
on("reminder:alert", showAppToast);
on("pwa:changed", syncDrawerBadges);
on("notifyPrefs:changed", function () { checkHomeworkReminders(state.homework, reminderCallbacks); });

function setupAudioInteractions() {
 document.addEventListener("click", function (e) {
  var btn = e.target.closest(".appnav button, #tabs button, .hwfilters button, .hwadd, .grade-btn, .pwa-btn, .link-btn, [data-legal-tab], [data-open-notify-prefs], .drw-item:not([data-proxy-btn])");
  if (btn) SoundEngine.click();
 });
 document.addEventListener("change", function (e) {
  if (e.target && e.target.classList && e.target.classList.contains("hwcheck") && !e.target.hasAttribute("data-gl-done")) {
   if (e.target.checked) SoundEngine.success();
   else SoundEngine.click();
  }
 });
 $("tl").addEventListener("click", function (e) {
  var lifeBtn = e.target.closest(".life-done-btn");
  if (lifeBtn) {
   if (!lifeBtn.classList.contains("checked")) SoundEngine.success("life");
   else SoundEngine.click("life");
  }
 }, true);
}

setupInteractionGuards();
try { loadMeta(); } catch (e) { handleFatalError(e && e.message ? e.message : e); }
try { loadSchedule(); } catch (e) { handleFatalError(e && e.message ? e.message : e); }
try { loadLifeData(); } catch (e) { handleFatalError(e && e.message ? e.message : e); }
try { loadHomework(); } catch (e) { handleFatalError(e && e.message ? e.message : e); }
try { loadGrades(); } catch (e) { handleFatalError(e && e.message ? e.message : e); }
try { loadEvents(); } catch (e) { handleFatalError(e && e.message ? e.message : e); }
try { loadGuidelineState(); } catch (e) { handleFatalError(e && e.message ? e.message : e); }

setupInstallAndUpdateControls();
setupDrawerControls();
syncDrawerBadges();
setupNotifyPrefsControls();
setupPdfExportControls();
setupIslandControls();
setupScheduleControls();
setupEventsControls();
setupHomeworkControls();
setupGradesControls();
setupLifeControls();
setupLegalControls();
setupKeynoteControls();
setupHolidayControls();
setupAudioInteractions();
setupShockwaveRipple();

$("navSchedule").onclick = function () { showAppView("schedule"); };
$("navHomework").onclick = function () { showAppView("homework"); };
$("navGrades").onclick = function () { showAppView("grades"); };
$("navRecs").onclick = function () { showAppView("recommend"); };
$("navLifeSchedule").onclick = function () { showAppView("schedule"); };
$("navLifeHabits").onclick = function () { showAppView("lifeHabits"); };
$("navLifeStats").onclick = function () { showAppView("lifeStats"); };

try { refreshHomeworkSubjectFilter(); } catch (e) { handleFatalError(e && e.message ? e.message : e); }
try { applyUniverse(state.meta.universe); } catch (e) { handleFatalError(e && e.message ? e.message : e); }
try { renderHomework(); } catch (e) { handleFatalError(e && e.message ? e.message : e); }
try { setDisplayMode(mobileQuery); } catch (e) { handleFatalError(e && e.message ? e.message : e); }
lastOverloaded = computeMentalLoad().isOverloaded;

setInterval(function () { try { tick(); } catch (e) { reportAppError(e && e.message ? e.message : e); } }, 30000);
registerAppServiceWorker().then(function () {
 startReminderWatcher(function () { return state.homework; }, reminderCallbacks);
});
window.addEventListener("online", function () {
 registerAppServiceWorker().then(function () {
  updateReminderUI();
  checkHomeworkReminders(state.homework, reminderCallbacks);
 });
});

var willShowOverlay = needsLegalConsent() || needsMajorKeynote();
playSplashScreen({ canMorphToIsland: !willShowOverlay })
 .then(function () { return ensureLegalConsent(); })
 .then(function () { return maybeShowMajorKeynote(); })
 .then(function () { maybeOpenHolidayGreeting(); })
 .catch(function (e) { handleFatalError(e && e.message ? e.message : e); });
