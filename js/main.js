import { $, todayNum, reportAppError } from "./utils.js";
import {
 state, isLife, activeDays, activeTitle, saveMeta,
 loadMeta, loadSchedule, loadLifeData, loadHomework, loadGrades, syncGradeSubjects, on
} from "./store.js";
import {
 setupInteractionGuards, setupInstallAndUpdateControls, registerAppServiceWorker,
 startReminderChecks, updateReminderUI, checkHomeworkReminders
} from "./pwa.js";
import { renderIsland, setIslandExpanded, setupIslandControls } from "./island.js";
import { mobileQuery, setDisplayMode, renderSchedule, tick, openSlotModal, setupScheduleControls } from "./schedule.js";
import { renderHomework, refreshHomeworkSubjectFilter, setupHomeworkControls } from "./homework.js";
import { renderGrades, renderCoefficients, setupGradesControls } from "./grades.js";
import { renderLifeHabits, renderLifeStats, setupLifeControls } from "./life.js";
import { renderRecommendations } from "./recommendations.js";
import { playSplashScreen } from "./splash.js";
import { ensureLegalConsent, setupLegalControls } from "./legal.js";
import { maybeShowMajorKeynote, openKeynote, setupKeynoteControls } from "./keynote.js";

window.addEventListener("error", function (ev) { reportAppError(ev && ev.message ? ev.message : "Erreur JavaScript"); });
window.addEventListener("unhandledrejection", function (ev) { var r = ev && ev.reason; reportAppError(r && r.message ? r.message : r || "Erreur asynchrone"); });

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
 if (view === "recommend") renderRecommendations();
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

 setIslandExpanded(false);
 showAppView(initialView || "schedule");
 renderSchedule();
 if (isLife()) { renderLifeHabits(); renderLifeStats(); }
}

/* ---- Abonnements au bus d'événements ---- */
on("universe:switch", function (target) { applyUniverse(target); });
on("navigate", function (payload) {
 if (!payload) return;
 if (payload.universe && payload.universe !== state.meta.universe) applyUniverse(payload.universe, payload.view);
 else { setIslandExpanded(false); showAppView(payload.view); }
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
  renderRecommendations();
 }
 renderIsland();
});
on("homework:changed", function () { renderHomework(); renderSchedule(); renderRecommendations(); renderIsland(); });
on("grades:changed", function () { renderGrades(); renderRecommendations(); renderIsland(); });
on("life:changed", function () { renderLifeHabits(); renderLifeStats(); renderSchedule(); renderRecommendations(); renderIsland(); });
on("life:schedulePreset", function (p) { if (p) openSlotModal(-1, p.day, p.hour, p.catId); });
on("tick", function () { renderIsland(); });
on("keynote:open", function () { openKeynote(); });

/* ---- Initialisation ---- */
setupInteractionGuards();
try { loadMeta(); } catch (e) { reportAppError(e && e.message ? e.message : e); }
try { loadSchedule(); } catch (e) { reportAppError(e && e.message ? e.message : e); }
try { loadLifeData(); } catch (e) { reportAppError(e && e.message ? e.message : e); }
try { loadHomework(); } catch (e) { reportAppError(e && e.message ? e.message : e); }
try { loadGrades(); } catch (e) { reportAppError(e && e.message ? e.message : e); }

setupInstallAndUpdateControls();
setupIslandControls();
setupScheduleControls();
setupHomeworkControls();
setupGradesControls();
setupLifeControls();
setupLegalControls();
setupKeynoteControls();

$("navSchedule").onclick = function () { showAppView("schedule"); };
$("navHomework").onclick = function () { showAppView("homework"); };
$("navGrades").onclick = function () { showAppView("grades"); };
$("navRecs").onclick = function () { showAppView("recommend"); };
$("navLifeSchedule").onclick = function () { showAppView("schedule"); };
$("navLifeHabits").onclick = function () { showAppView("lifeHabits"); };
$("navLifeStats").onclick = function () { showAppView("lifeStats"); };

try { refreshHomeworkSubjectFilter(); } catch (e) { reportAppError(e && e.message ? e.message : e); }
try { applyUniverse(state.meta.universe); } catch (e) { reportAppError(e && e.message ? e.message : e); }
try { renderHomework(); } catch (e) { reportAppError(e && e.message ? e.message : e); }
try { setDisplayMode(mobileQuery); } catch (e) { reportAppError(e && e.message ? e.message : e); }

setInterval(function () { try { tick(); } catch (e) { reportAppError(e && e.message ? e.message : e); } }, 30000);
registerAppServiceWorker().then(function () { startReminderChecks(); });
window.addEventListener("online", function () { registerAppServiceWorker().then(function () { updateReminderUI(); checkHomeworkReminders(); }); });

/* Séquence d'ouverture : Splash (5,5s) -> Consentement légal (1re fois) -> Keynote (màj majeure) */
playSplashScreen()
 .then(function () { return ensureLegalConsent(); })
 .then(function () { return maybeShowMajorKeynote(); })
 .catch(function (e) { reportAppError(e && e.message ? e.message : e); });
