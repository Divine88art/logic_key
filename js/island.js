import { $, fh, dur, todayNum, dateKey, niceDate } from "./utils.js";
import {
 state, isLife, activeDays, activeS, activeB, activeTitle,
 saveMeta, getSlotStatus, todayLifeProgress, homeworkIsOverdue,
 isLifeBlockDone, toggleLifeBlockDone, emit
} from "./store.js";
import { getTopPriorityInsight } from "./recommendations.js";
import { getActiveHoliday, getHolidayResumeInfo, getActiveExamWeek, getUpcomingExamWeek } from "./events.js";
import { SoundEngine } from "./audio.js";

var isIslandExpanded = false;
var isSwitchingUniverse = false;
var quickTargetBlock = null;

export function setIslandExpanded(open, silent) {
 var next = !!open;
 var changed = next !== isIslandExpanded;
 isIslandExpanded = next;
 $("island").setAttribute("aria-expanded", isIslandExpanded ? "true" : "false");
 $("islandExpanded").hidden = !isIslandExpanded;
 if (!silent && changed) SoundEngine.island(isIslandExpanded);
}

function findQuickLifeBlock(curB, curS, todayStr) {
 if (!isLife()) return null;
 var td = todayNum(), n = new Date(), nowMin = n.getHours() * 60 + n.getMinutes();
 var todayBlocks = curB.filter(function (b) { return b[0] === td && curS[b[1]]; });
 var ongoing = todayBlocks.find(function (b) {
  return Math.round(b[2] * 60) <= nowMin && nowMin < Math.round(b[3] * 60);
 });
 if (ongoing) return { block: ongoing, isRecentEnd: false };

 var recent = todayBlocks.filter(function (b) {
  var endM = Math.round(b[3] * 60);
  return nowMin >= endM && (nowMin - endM) <= 180 && !isLifeBlockDone(todayStr, b);
 }).sort(function (a, b) { return b[3] - a[3]; })[0];

 return recent ? { block: recent, isRecentEnd: true } : null;
}

export function renderIsland() {
 var curS = activeS(), curB = activeB(), days = activeDays();
 var status = getSlotStatus(curS, curB, days);
 var n = new Date(), t = n.getHours() + n.getMinutes() / 60, d = todayNum(), todayStr = dateKey();

 $("islandUni").textContent = isLife() ? "🌿" : "🎓";
 $("islandTitle").textContent = activeTitle();

 var holiday = !isLife() ? getActiveHoliday(todayStr) : null;
 var examWeek = (!isLife() && !holiday) ? getActiveExamWeek(todayStr) : null;
 var upcomingExam = (!isLife() && !holiday && !examWeek) ? getUpcomingExamWeek(todayStr) : null;

 var quickBtn = $("islandQuickDone");
 var quickInfo = findQuickLifeBlock(curB, curS, todayStr);
 quickTargetBlock = quickInfo ? quickInfo.block : null;

 if (quickBtn) {
  if (quickTargetBlock) {
   var qDone = isLifeBlockDone(todayStr, quickTargetBlock);
   quickBtn.hidden = false;
   quickBtn.classList.toggle("checked", qDone);
   quickBtn.textContent = qDone ? "✅ Fait" : (quickInfo.isRecentEnd ? "✓ Valider" : "○ Fait");
   quickBtn.title = (qDone ? "Déjà fait : " : "Marquer comme fait : ") + curS[quickTargetBlock[1]][0];
  } else {
   quickBtn.hidden = true;
  }
 }

 if (holiday) {
  var resInfo = getHolidayResumeInfo(holiday, todayStr);
  var resTxt = resInfo.daysRemaining === 1 ? "Reprise demain" : "Reprise dans " + resInfo.daysRemaining + " jours";
  $("islandStatus").textContent = "Mode Congés · " + resTxt;
  $("islandSlotLabel").textContent = "CONGÉS";
  $("islandSlotName").textContent = "🏖️ " + holiday.label;
  $("islandSlotTime").textContent = "Reprise le " + niceDate(resInfo.resumeDate);
 } else if (examWeek) {
  $("islandStatus").textContent = "Mode Compositions · " + examWeek.label;
  $("islandSlotLabel").textContent = "EXAMENS (4J)";
  $("islandSlotName").textContent = "📝 " + examWeek.label;
  $("islandSlotTime").textContent = "Du " + niceDate(examWeek.startDate) + " au " + niceDate(examWeek.endDate);
 } else if (quickInfo && quickInfo.isRecentEnd) {
  var rs = curS[quickInfo.block[1]];
  $("islandStatus").textContent = "Terminée : " + rs[0] + " · valide en 1 tap";
  $("islandSlotLabel").textContent = "TRANSITION";
  $("islandSlotName").textContent = rs[1] + " " + rs[0] + " terminée";
  $("islandSlotTime").textContent = "Fin à " + fh(quickInfo.block[3]) + " · clique sur Valider";
 } else if (status.empty) {
  $("islandStatus").textContent = isLife() ? "Planning vierge · appui long = Scolaire" : "Aucun créneau · appui long = Libre";
  $("islandSlotLabel").textContent = "PLANNING";
  $("islandSlotName").textContent = "Aucun créneau";
  $("islandSlotTime").textContent = isLife() ? "Clique sur la grille ou + pour planifier" : "Clique sur un jour pour ajouter un cours";
 } else if (status.cur) {
  var cs = curS[status.cur[1]];
  $("islandStatus").textContent = "En cours : " + cs[0] + " · reste " + dur(status.cur[3] - t);
  $("islandSlotLabel").textContent = "EN COURS";
  $("islandSlotName").textContent = cs[1] + " " + cs[0];
  $("islandSlotTime").textContent = "Fin à " + fh(status.cur[3]) + " (encore " + dur(status.cur[3] - t) + ")";
 } else {
  var ns = curS[status.nx[1]];
  var dayPrefix = (status.best >= 24 || status.nx[0] !== d) ? (days[status.nx[0] - 1] + " ") : "";
  $("islandStatus").textContent = upcomingExam && upcomingExam.daysRemaining <= 7
   ? ("J-" + upcomingExam.daysRemaining + " Devoirs · À suivre : " + ns[0])
   : ("À suivre : " + ns[0] + " · dans " + dur(status.best));
  $("islandSlotLabel").textContent = "À SUIVRE";
  $("islandSlotName").textContent = ns[1] + " " + ns[0];
  $("islandSlotTime").textContent = dayPrefix + fh(status.nx[2]) + " – " + fh(status.nx[3]);
 }

 var totalHours = curB.reduce(function (a, b) { return a + (b[3] - b[2]); }, 0);
 var alertEl = $("islandAlert");
 var insight = getTopPriorityInsight();

 if (!isLife()) {
  var pendingHw = state.homework.filter(function (x) { return x.status !== "done"; });
  var overdueHw = pendingHw.filter(homeworkIsOverdue);
  if (insight && insight.isOverload) { alertEl.hidden = false; alertEl.textContent = "Surcharge"; }
  else if (holiday) { alertEl.hidden = false; alertEl.textContent = "Congés"; }
  else if (examWeek) { alertEl.hidden = false; alertEl.textContent = "Compositions"; }
  else if (overdueHw.length) { alertEl.hidden = false; alertEl.textContent = overdueHw.length + " retard"; }
  else if (upcomingExam && upcomingExam.daysRemaining <= 14) { alertEl.hidden = false; alertEl.textContent = "J-" + upcomingExam.daysRemaining; }
  else if (pendingHw.length) { alertEl.hidden = false; alertEl.textContent = pendingHw.length + " devoir" + (pendingHw.length > 1 ? "s" : ""); }
  else if (insight && insight.urgent) { alertEl.hidden = false; alertEl.textContent = "Alerte"; }
  else alertEl.hidden = true;

  $("islandWeekLabel").textContent = "SEMAINE SCOLAIRE";
  $("islandWeekMain").textContent = holiday ? "En pause (Congés)" : examWeek ? "Compositions (Lun→Jeu)" : (Math.round(totalHours * 10) / 10 + " h · " + curB.length + " créneaux");
  $("islandWeekSub").textContent = upcomingExam
   ? ("J-" + upcomingExam.daysRemaining + " avant " + upcomingExam.event.label)
   : overdueHw.length
    ? overdueHw.length + " devoir(s) en retard !"
    : pendingHw.length ? pendingHw.length + " devoir(s) à faire" : "Tous les devoirs sont à jour";
 } else {
  var prog = todayLifeProgress();
  if (insight && insight.isOverload) { alertEl.hidden = false; alertEl.textContent = "Surcharge"; }
  else if (prog.total > 0 && !quickTargetBlock) { alertEl.hidden = false; alertEl.textContent = prog.done + "/" + prog.total; }
  else alertEl.hidden = true;

  $("islandWeekLabel").textContent = "SEMAINE LIBRE (7J)";
  $("islandWeekMain").textContent = prog.total ? (prog.done + "/" + prog.total + " faits aujourd’hui") : (Math.round(totalHours * 10) / 10 + " h planifiées");
  $("islandWeekSub").textContent = state.lifeData.habits.length + " habitude(s) · " + curB.length + " créneau(x)";
 }

 var box = $("islandInsightBox");
 if (insight) {
  box.hidden = false;
  box.classList.toggle("overload", !!insight.isOverload);
  $("islandInsightLabel").textContent = insight.label;
  $("islandInsightTitle").textContent = insight.title;
  $("islandInsightBody").textContent = insight.body;
 } else {
  box.hidden = true;
 }
}

export function triggerUniverseSwitch() {
 if (isSwitchingUniverse) return;
 isSwitchingUniverse = true;
 var target = isLife() ? "school" : "life";
 $("glitchBadge").textContent = target === "life" ? "🌿" : "🎓";
 $("glitchTitle").textContent = target === "life" ? state.meta.lifeTitle.toUpperCase() : state.meta.schoolTitle.toUpperCase();

 SoundEngine.switchUniverse(target);

 if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
  emit("universe:switch", target);
  isSwitchingUniverse = false;
  return;
 }

 var ov = $("glitchOverlay");
 ov.hidden = false;
 ov.classList.remove("active");
 void ov.offsetWidth;
 ov.classList.add("active");

 setTimeout(function () { emit("universe:switch", target); }, 220);
 setTimeout(function () {
  ov.classList.remove("active");
  ov.hidden = true;
  isSwitchingUniverse = false;
 }, 540);
}

export function setupIslandControls() {
 var island = $("island"), holdTimer = null, startX = 0, startY = 0, longPressed = false, ignoreClickUntil = 0;

 function clearHold() {
  if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
  island.classList.remove("pressing");
 }

 island.addEventListener("pointerdown", function (e) {
  if (e.button && e.button !== 0) return;
  if (e.target.closest("#islandEditTitle, #islandOpenRecs, #islandQuickDone, #islandHoliday")) return;
  clearHold();
  longPressed = false;
  startX = e.clientX;
  startY = e.clientY;
  island.classList.add("pressing");
  holdTimer = setTimeout(function () {
   holdTimer = null;
   longPressed = true;
   ignoreClickUntil = Date.now() + 400;
   island.classList.remove("pressing");
   triggerUniverseSwitch();
  }, 550);
 });

 island.addEventListener("pointermove", function (e) {
  if (!holdTimer) return;
  if (Math.hypot(e.clientX - startX, e.clientY - startY) > 12) clearHold();
 });
 island.addEventListener("pointerup", clearHold);
 island.addEventListener("pointercancel", clearHold);
 island.addEventListener("pointerleave", clearHold);
 island.addEventListener("contextmenu", function (e) {
  if (holdTimer || longPressed || Date.now() < ignoreClickUntil) e.preventDefault();
 });

 island.addEventListener("click", function (e) {
  if (e.target.closest("#islandEditTitle, #islandOpenRecs, #islandQuickDone, #islandHoliday")) return;
  if (longPressed || Date.now() < ignoreClickUntil) {
   longPressed = false;
   e.preventDefault();
   return;
  }
  setIslandExpanded(!isIslandExpanded);
 });

 island.addEventListener("keydown", function (e) {
  if (e.target.closest("#islandEditTitle, #islandOpenRecs, #islandQuickDone, #islandHoliday")) return;
  if (e.key === "Enter" || e.key === " ") {
   e.preventDefault();
   setIslandExpanded(!isIslandExpanded);
  }
 });

 var quickBtn = $("islandQuickDone");
 if (quickBtn) {
  quickBtn.onclick = function (e) {
   e.stopPropagation();
   if (!quickTargetBlock) return;
   var todayStr = dateKey();
   var wasDone = isLifeBlockDone(todayStr, quickTargetBlock);
   toggleLifeBlockDone(todayStr, quickTargetBlock);
   if (!wasDone) SoundEngine.success("life");
   else SoundEngine.click("life");
   emit("life:changed");
  };
 }

 $("islandEditTitle").onclick = function (e) {
  e.stopPropagation();
  SoundEngine.click();
  $("titleSchoolInput").value = state.meta.schoolTitle;
  $("titleLifeInput").value = state.meta.lifeTitle;
  $("dTitle").showModal();
 };
 $("islandOpenRecs").onclick = function (e) {
  e.stopPropagation();
  SoundEngine.click();
  setIslandExpanded(false, true);
  emit("navigate", { universe: "school", view: "recommend" });
 };
 $("titleCancel").onclick = function () { SoundEngine.click(); $("dTitle").close(); };
 $("titleForm").onsubmit = function (e) {
  e.preventDefault();
  var sc = $("titleSchoolInput").value.trim(), lf = $("titleLifeInput").value.trim();
  if (sc) state.meta.schoolTitle = sc;
  if (lf) state.meta.lifeTitle = lf;
  saveMeta();
  document.title = "My EDT · " + activeTitle();
  $("dTitle").close();
  SoundEngine.success();
  renderIsland();
 };
}
