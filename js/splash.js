import { $, esc, fh, dur, todayNum, dateKey, niceDate } from "./utils.js";
import { state, isLife, activeDays, activeS, activeB, activeTitle, getSlotStatus, todayLifeProgress } from "./store.js";
import { getActiveHoliday, getHolidayResumeInfo, getActiveExamWeek, getUpcomingExamWeek, getActiveQuizAlerts } from "./events.js";
import { computeMentalLoad } from "./recommendations.js";
import { SoundEngine } from "./audio.js";

var reducedQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
var isReduced = !!(reducedQuery && reducedQuery.matches);
if (reducedQuery) {
 var onRmChange = function (e) { isReduced = !!e.matches; };
 if (reducedQuery.addEventListener) reducedQuery.addEventListener("change", onRmChange);
 else if (reducedQuery.addListener) reducedQuery.addListener(onRmChange);
}

export function forceHideSplash() {
 document.body.classList.remove("splashing");
 var el = $("splashScreen"), pill = $("splashPill"), island = $("island");
 if (pill) pill.style.viewTransitionName = "";
 if (island) island.style.viewTransitionName = "";
 if (el) el.hidden = true;
}

function buildWeekFootprint(todayStr) {
 var fp = $("splashFootprint");
 if (!fp) return;
 var holiday = !isLife() ? getActiveHoliday(todayStr) : null;
 var examWeek = (!isLife() && !holiday) ? getActiveExamWeek(todayStr) : null;
 var td = todayNum();
 var dayHours = [];
 var numCols = 6;

 if (examWeek) {
  numCols = 4;
  ["1", "2", "3", "4"].forEach(function (dk) {
   var hrs = (examWeek.days[dk] || []).reduce(function (a, x) { return a + (x.end - x.start); }, 0);
   dayHours.push(hrs);
  });
 } else {
  var days = activeDays();
  numCols = days.length;
  var curB = activeB();
  for (var d = 1; d <= numCols; d++) {
   var hrs = curB.reduce(function (a, b) {
    return (b[0] === d && b[1] !== "free") ? a + (b[3] - b[2]) : a;
   }, 0);
   dayHours.push(hrs);
  }
 }

 var maxH = Math.max.apply(null, dayHours.concat([4]));
 var now = new Date();
 var timeRatio = Math.max(0.1, Math.min(0.92, (now.getHours() + now.getMinutes() / 60 - 7) / 12));

 fp.innerHTML = dayHours.map(function (h, idx) {
  var dayNum = idx + 1;
  var scale = holiday ? 0.22 : Math.max(0.18, Math.min(1, h / maxH));
  var isToday = dayNum === td;
  return "<span class='sp-col" + (isToday ? " is-today" : "") + "' style='--sy:" + scale.toFixed(2) + ";--d:" + (idx * 55) + "ms'>" +
   "<i></i>" +
   (isToday ? "<b class='sp-now' style='top:" + Math.round(timeRatio * 100) + "%'></b>" : "") +
   "</span>";
 }).join("");
}

function buildContextSummary(todayStr) {
 var badgeEl = $("splashUniBadge"), ctxEl = $("splashContext"), subEl = $("splashTitleSub");
 if (!ctxEl) return;

 var holiday = !isLife() ? getActiveHoliday(todayStr) : null;
 var examWeek = (!isLife() && !holiday) ? getActiveExamWeek(todayStr) : null;
 var upcomingExam = (!isLife() && !holiday && !examWeek) ? getUpcomingExamWeek(todayStr) : null;
 var quizzes = !isLife() ? getActiveQuizAlerts(todayStr) : [];
 var load = computeMentalLoad();

 if (subEl) subEl.textContent = activeTitle();

 if (holiday) {
  var res = getHolidayResumeInfo(holiday, todayStr);
  if (badgeEl) badgeEl.textContent = "🏖️";
  ctxEl.textContent = holiday.label + " · " + (res.daysRemaining === 1 ? "Reprise demain" : "Reprise dans " + res.daysRemaining + " j");
  return;
 }

 if (examWeek) {
  if (badgeEl) badgeEl.textContent = "📝";
  ctxEl.textContent = "Mode Compositions · " + examWeek.label;
  return;
 }

 var status = getSlotStatus(activeS(), activeB(), activeDays());
 if (badgeEl) badgeEl.textContent = isLife() ? "🌿" : "🎓";

 var parts = [];
 if (status.empty) {
  parts.push(isLife() ? "Planning 7j prêt" : "Prêt pour ta semaine");
 } else if (status.cur) {
  var cs = activeS()[status.cur[1]];
  var n = new Date(), t = n.getHours() + n.getMinutes() / 60;
  parts.push("En cours : " + cs[0] + " (fin " + fh(status.cur[3]) + ")");
 } else {
  var ns = activeS()[status.nx[1]];
  parts.push("À suivre : " + ns[0] + " dans " + dur(status.best));
 }

 if (isLife()) {
  var prog = todayLifeProgress();
  if (prog.total) parts.push(prog.done + "/" + prog.total + " aujourd’hui");
 } else {
  if (upcomingExam && upcomingExam.daysRemaining <= 10) parts.push("Devoirs J-" + upcomingExam.daysRemaining);
  else if (quizzes.length && quizzes[0].daysRemaining <= 2) parts.push("⚡ Interro proche");
  else if (load.isOverloaded) parts.push("🧠 Charge élevée");
 }

 ctxEl.textContent = parts.join(" · ");
}

export function playSplashScreen(opts) {
 var options = opts || {};
 var canMorphToIsland = !!options.canMorphToIsland;

 return new Promise(function (resolve) {
  var el = $("splashScreen"), skip = $("splashSkip"), pill = $("splashPill"), island = $("island");
  if (!el) { document.body.classList.remove("splashing"); resolve(); return; }

  var todayStr = dateKey();
  try {
   buildWeekFootprint(todayStr);
   buildContextSummary(todayStr);
  } catch (e) {}

  var done = false;
  var mainTimer = null, hardFailsafe = null;

  function finish(fromUserTap) {
   if (done) return;
   done = true;
   if (mainTimer) clearTimeout(mainTimer);
   if (hardFailsafe) clearTimeout(hardFailsafe);

   if (fromUserTap) SoundEngine.island(true);

   /* Morphing direct vers #island si supporté et qu'aucune modale ne s'ouvre par-dessus */
   if (canMorphToIsland && !isReduced && typeof document.startViewTransition === "function" && pill && island) {
    try {
     pill.style.viewTransitionName = "edt-island-morph";
     var transition = document.startViewTransition(function () {
      pill.style.viewTransitionName = "";
      forceHideSplash();
      island.style.viewTransitionName = "edt-island-morph";
     });
     var cleanVt = function () { island.style.viewTransitionName = ""; resolve(); };
     Promise.race([
      transition.finished,
      new Promise(function (r) { setTimeout(r, 700); })
     ]).then(cleanVt).catch(cleanVt);
     return;
    } catch (e) {}
   }

   /* Repli fluide (fondu GPU <= 150 ms si reduced-motion) */
   el.classList.add("out");
   setTimeout(function () {
    forceHideSplash();
    resolve();
   }, isReduced ? 120 : 380);
  }

  /* Coupe-circuit autonome garanti (plafonné à 3,8 s) */
  hardFailsafe = setTimeout(function () {
   if (!done) { done = true; forceHideSplash(); resolve(); }
  }, 3800);

  el.hidden = false;
  requestAnimationFrame(function () {
   el.classList.add("run");
  });

  if (skip) {
   skip.onclick = function (e) {
    e.stopPropagation();
    finish(true);
   };
  }

  /* Tap sur l'écran = accélère vers le morphing et débloque l'audio */
  el.addEventListener("pointerdown", function (e) {
   if (e.target.closest("#splashSkip")) return;
   finish(true);
  }, { once: true });

  mainTimer = setTimeout(function () {
   finish(false);
  }, isReduced ? 700 : 2700);
 });
}
