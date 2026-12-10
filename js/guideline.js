import { $, esc, fh, fgOf, dateKey, niceDate, todayNum } from "./utils.js";
import { state, DN_LIFE, saveLifeData, getAcademicSubjects, subjectName, coefficient, emit } from "./store.js";
import { getActiveHoliday, getActiveExamWeek, getUpcomingExamWeek, getActiveQuizAlerts, openEventsModal } from "./events.js";
import { computeSubjectStats, fmtGrade } from "./recommendations.js";
import { SoundEngine } from "./audio.js";

var GUIDELINE_DONE_KEY = "edt-guideline-done-v1";
var doneMap = {};

export var guidelineStorage = {
 loadDone: async function () {
  try {
   var raw = localStorage.getItem(GUIDELINE_DONE_KEY);
   var parsed = raw ? JSON.parse(raw) : {};
   return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch (e) {
   return {};
  }
 },
 saveDone: async function (map) {
  try {
   localStorage.setItem(GUIDELINE_DONE_KEY, JSON.stringify(map));
   return true;
  } catch (e) {
   return false;
  }
 }
};

export function loadGuidelineState() {
 try {
  var raw = localStorage.getItem(GUIDELINE_DONE_KEY);
  var parsed = raw ? JSON.parse(raw) : {};
  doneMap = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
 } catch (e) {
  doneMap = {};
 }
}

function parseYMD(str) {
 var p = str.split("-").map(Number);
 return new Date(p[0], p[1] - 1, p[2]);
}

function addDaysStr(str, delta) {
 var d = parseYMD(str);
 d.setDate(d.getDate() + delta);
 return dateKey(d);
}

function diffDays(fromStr, toStr) {
 return Math.round((parseYMD(toStr).getTime() - parseYMD(fromStr).getTime()) / 86400000);
}

function dayOfWeek1to7(str) {
 var d = parseYMD(str).getDay();
 return d === 0 ? 7 : d;
}

function subjectVisual(subjectId) {
 var ac = getAcademicSubjects().find(function (x) { return x.id === subjectId; });
 if (ac) return { name: ac.name, icon: ac.icon, color: ac.color };
 if (state.S[subjectId]) return { name: state.S[subjectId][0], icon: state.S[subjectId][1], color: state.S[subjectId][2] };
 return { name: subjectName(subjectId), icon: "📝", color: "#3B6FE0" };
}

function computeFragility(subjectId) {
 var st = computeSubjectStats(subjectId, state.activeSemester);
 var refAvg = st.complete ? st.average : st.trendAverage;
 var frag;
 if (refAvg === null) frag = 1.6;
 else if (refAvg < 10) frag = Math.max(1.8, (20 - refAvg) / 5);
 else if (refAvg < 12) frag = (20 - refAvg) / 6;
 else if (refAvg < 15) frag = (20 - refAvg) / 8;
 else frag = Math.max(0.35, (20 - refAvg) / 10);

 if (refAvg !== null && !st.complete) frag += 0.2;
 return { fragility: Math.round(frag * 100) / 100, refAvg: refAvg, complete: st.complete };
}

export function computeExamPriorities(todayStr) {
 var refDate = todayStr || dateKey();
 var activeExam = getActiveExamWeek(refDate);
 var upcoming = !activeExam ? getUpcomingExamWeek(refDate) : null;
 var targetExam = activeExam || (upcoming && upcoming.daysRemaining <= 14 ? upcoming.event : null);
 var items = [];

 if (targetExam) {
  var todayD = dayOfWeek1to7(refDate);
  var perSubject = {};

  ["1", "2", "3", "4"].forEach(function (dk) {
   var dayNum = Number(dk);
   var examDate = addDaysStr(targetExam.startDate, dayNum - 1);
   var daysLeft = diffDays(refDate, examDate);
   /* En pleine semaine d'examens, ignore les épreuves des jours déjà passés ou du jour même */
   if (activeExam && dayNum <= todayD) return;

   (targetExam.days[dk] || []).forEach(function (slot) {
    var coef = coefficient(slot.subjectId);
    var fr = computeFragility(slot.subjectId);
    var prox = Math.max(0.5, daysLeft);
    var waveBonus = dayNum <= 2 ? 1.25 : 1.0;
    var score = ((coef * fr.fragility) / prox) * waveBonus;

    if (!perSubject[slot.subjectId] || score > perSubject[slot.subjectId].score) {
     perSubject[slot.subjectId] = {
      subjectId: slot.subjectId,
      name: subjectName(slot.subjectId),
      coef: coef,
      fragility: fr.fragility,
      refAvg: fr.refAvg,
      complete: fr.complete,
      examDay: dayNum,
      examDate: examDate,
      daysLeft: daysLeft,
      wave: dayNum <= 2 ? 1 : 2,
      score: Math.round(score * 10) / 10,
      source: "exam_week"
     };
    }
   });
  });

  Object.keys(perSubject).forEach(function (k) { items.push(perSubject[k]); });
 }

 getActiveQuizAlerts(refDate).forEach(function (qa) {
  if (qa.daysRemaining > 5) return;
  if (items.some(function (x) { return x.subjectId === qa.subjectId; })) return;
  var coef = coefficient(qa.subjectId);
  var fr = computeFragility(qa.subjectId);
  var prox = Math.max(0.5, qa.daysRemaining);
  var score = (coef * fr.fragility) / prox;
  items.push({
   subjectId: qa.subjectId,
   name: subjectName(qa.subjectId),
   coef: coef,
   fragility: fr.fragility,
   refAvg: fr.refAvg,
   complete: fr.complete,
   examDay: dayOfWeek1to7(qa.event.date),
   examDate: qa.event.date,
   daysLeft: qa.daysRemaining,
   wave: 1,
   chapter: qa.event.chapter || "",
   score: Math.round(score * 10) / 10,
   source: "quiz_alert"
  });
 });

 items.sort(function (a, b) { return b.score - a.score; });
 return { targetExam: targetExam, isActiveExam: !!activeExam, priorities: items };
}

/* Trouve des plages libres réelles dans l'Univers 2 (et évite les cours maintenus) */
function findFreeGaps(dayNum, minHour, maxHour, isHolidayOrExam) {
 var busy = [];
 state.lifeData.B.forEach(function (b) {
  if (b[0] === dayNum) busy.push([b[2], b[3]]);
 });
 if (!isHolidayOrExam && dayNum <= 6) {
  state.B.forEach(function (b) {
   if (b[0] === dayNum && b[1] !== "free") busy.push([b[2], b[3]]);
  });
 }
 busy.sort(function (a, b) { return a[0] - b[0]; });

 var merged = [];
 busy.forEach(function (iv) {
  if (!merged.length || iv[0] > merged[merged.length - 1][1]) merged.push([iv[0], iv[1]]);
  else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], iv[1]);
 });

 var gaps = [], cursor = minHour;
 merged.forEach(function (iv) {
  var start = Math.max(cursor, minHour), end = Math.min(iv[0], maxHour);
  if (end - start >= 0.75) gaps.push([start, end]);
  cursor = Math.max(cursor, iv[1]);
 });
 if (maxHour - cursor >= 0.75) gaps.push([cursor, maxHour]);
 return gaps;
}

function allocateBlocksOnDay(dateStr, minH, maxH, isHolidayOrExam, tasks) {
 var dNum = dayOfWeek1to7(dateStr);
 var gaps = findFreeGaps(dNum, minH, maxH, isHolidayOrExam);
 var out = [], gIdx = 0, cursor = gaps.length ? gaps[0][0] : 0;

 tasks.forEach(function (task) {
  var len = task.duration || 1.25;
  while (gIdx < gaps.length) {
   var start = Math.max(cursor, gaps[gIdx][0]);
   if (start + len <= gaps[gIdx][1]) {
    out.push({
     id: "gl|" + dateStr + "|" + task.subjectId + "|" + start + "|" + (start + len),
     dateStr: dateStr,
     dayNum: dNum,
     dayLabel: DN_LIFE[dNum - 1],
     start: start,
     end: start + len,
     subjectId: task.subjectId,
     subjectName: task.subjectName,
     coef: task.coef,
     score: task.score,
     focus: task.focus
    });
    cursor = start + len + 0.25; /* 15 min de pause entre blocs */
    return;
   }
   gIdx++;
   if (gIdx < gaps.length) cursor = gaps[gIdx][0];
  }
 });
 return out;
}

export function generateGuideline(todayStr) {
 var refDate = todayStr || dateKey();
 var holiday = getActiveHoliday(refDate);
 var info = computeExamPriorities(refDate);
 var priorities = info.priorities;

 if (!priorities.length) return { mode: "none", priorities: [], blocks: [], targetExam: null };

 var blocks = [];
 var mode = "prep";
 var modeTitle = "Plan de préparation ciblée";
 var modeDesc = "";

 var todayD = dayOfWeek1to7(refDate);

 if (info.isActiveExam) {
  mode = "exam_evenings";
  modeTitle = "Guideline des soirs d’examens (Charge maîtrisée)";
  modeDesc = "Épreuves déjà passées exclues · Maximum 2 blocs ce soir pour préserver ton sommeil.";
  var tomorrow = priorities.filter(function (p) { return p.daysLeft === 1; });
  var later = priorities.filter(function (p) { return p.daysLeft >= 2; });
  var eveningTasks = tomorrow.concat(later).slice(0, 2).map(function (p) {
   return {
    subjectId: p.subjectId, subjectName: p.name, coef: p.coef, score: p.score, duration: 1.25,
    focus: p.daysLeft === 1 ? "Dernière passe pour demain : fiches, formules & 1 exercice type." : "Anticipation légère sur " + DN_LIFE[p.examDay - 1] + "."
   };
  });
  blocks = allocateBlocksOnDay(refDate, 17.5, 21.5, true, eveningTasks);
 } else if (holiday && info.targetExam) {
  mode = "holiday";
  modeTitle = "Guideline Congés avant compositions";
  modeDesc = "Révisions réparties sur tes plages libres de journée tout en gardant tes habitudes et du repos.";
  var holTasks = priorities.slice(0, 3).map(function (p) {
   return {
    subjectId: p.subjectId, subjectName: p.name, coef: p.coef, score: p.score, duration: 1.5,
    focus: p.wave === 1 ? "Vague 1 (Lun/Mar) : exercices types en conditions réelles." : "Vague 2 (Mer/Jeu) : débroussaillage du cours et fiches."
   };
  });
  blocks = allocateBlocksOnDay(refDate, 9, 19.5, true, holTasks);
 } else if (info.targetExam) {
  var daysToExam = diffDays(refDate, info.targetExam.startDate);
  var satDate = addDaysStr(info.targetExam.startDate, -2);
  var sunDate = addDaysStr(info.targetExam.startDate, -1);
  if (daysToExam <= 3 && todayD >= 5) {
   mode = "weekend";
   modeTitle = "Guideline du week-end décisif (Samedi & Dimanche)";
  } else {
   mode = "upcoming_weekend";
   modeTitle = "Feuille de route du prochain week-end (J-" + daysToExam + ")";
  }
  modeDesc = "Priorité absolue aux épreuves de Lundi/Mardi, plus un débroussaillage rapide sur Mercredi/Jeudi.";

  var wave1 = priorities.filter(function (p) { return p.source === "exam_week" && p.wave === 1; });
  var wave2 = priorities.filter(function (p) { return p.source === "exam_week" && p.wave === 2; });

  var satTasks = wave1.slice(0, 2).map(function (p) {
   return { subjectId: p.subjectId, subjectName: p.name, coef: p.coef, score: p.score, duration: 1.5, focus: "Vague 1 (" + DN_LIFE[p.examDay - 1] + ") : exercices types + formules." };
  });
  if (wave2[0]) {
   satTasks.push({ subjectId: wave2[0].subjectId, subjectName: wave2[0].name, coef: wave2[0].coef, score: wave2[0].score, duration: 1, focus: "Débroussaillage (" + DN_LIFE[wave2[0].examDay - 1] + ") : relecture des notions clés." });
  }

  var sunTasks = wave1.slice(0, 2).map(function (p) {
   return { subjectId: p.subjectId, subjectName: p.name, coef: p.coef, score: p.score, duration: 1.25, focus: "Consolidation finale (" + DN_LIFE[p.examDay - 1] + ") : points fragiles." };
  });
  if (wave2[1] || wave2[0]) {
   var w2 = wave2[1] || wave2[0];
   sunTasks.push({ subjectId: w2.subjectId, subjectName: w2.name, coef: w2.coef, score: w2.score, duration: 1, focus: "Débroussaillage (" + DN_LIFE[w2.examDay - 1] + ") : fiche rapide." });
  }

  if (refDate <= satDate) blocks = blocks.concat(allocateBlocksOnDay(satDate, 9, 20, false, satTasks));
  if (refDate <= sunDate) blocks = blocks.concat(allocateBlocksOnDay(sunDate, 9, 20, true, sunTasks));
 } else {
  /* Uniquement des interrogations pressenties */
  mode = "quiz";
  modeTitle = "Guideline · Interrogations pressenties";
  modeDesc = "Créneaux rapides de 45 min placés la veille sur tes plages libres de l’Univers 2.";
  priorities.forEach(function (p) {
   var eveDate = p.daysLeft > 0 ? addDaysStr(p.examDate, -1) : refDate;
   if (eveDate < refDate) eveDate = refDate;
   var qBlocks = allocateBlocksOnDay(eveDate, 17, 21.5, false, [{
    subjectId: p.subjectId, subjectName: p.name, coef: p.coef, score: p.score, duration: 0.75,
    focus: "Interro pressentie" + (p.chapter ? " (" + p.chapter + ")" : "") + " : 45 min actives."
   }]);
   blocks = blocks.concat(qBlocks);
  });
 }

 return { mode: mode, modeTitle: modeTitle, modeDesc: modeDesc, targetExam: info.targetExam, priorities: priorities, blocks: blocks };
}

function isInjectedInLife(block) {
 var catId = "rev_" + block.subjectId;
 return state.lifeData.B.some(function (b) {
  return b[0] === block.dayNum && b[1] === catId && b[2] === block.start && b[3] === block.end;
 });
}

function injectBlockIntoLife(block) {
 var vis = subjectVisual(block.subjectId);
 var catId = "rev_" + block.subjectId;
 if (!state.lifeData.S[catId]) {
  state.lifeData.S[catId] = ["Rév. " + vis.name, vis.icon, vis.color, fgOf(vis.color), "bob"];
 }
 if (isInjectedInLife(block)) return;

 var conflict = state.lifeData.B.find(function (b) {
  return b[0] === block.dayNum && block.start < b[3] && block.end > b[2];
 });
 if (conflict) {
  alert("Ce créneau chevauche déjà « " + (state.lifeData.S[conflict[1]] ? state.lifeData.S[conflict[1]][0] : "une activité") + " » dans ton Planning 7j.");
  return;
 }
 state.lifeData.B.push([block.dayNum, catId, block.start, block.end]);
 saveLifeData();
 SoundEngine.success("life");
 emit("life:changed");
}

export function renderGuideline() {
 var box = $("guidelineBox");
 if (!box) return;
 var gl = generateGuideline(dateKey());

 if (gl.mode === "none") {
  box.innerHTML =
   "<div class='grade-panel gl-empty-cta'><div><h3>🗓️ Copilote d’épreuves &amp; Guideline</h3><p class='sub'>Planifie des congés, une semaine de devoirs (4j) ou une interrogation pressentie pour activer le calcul de priorité et la feuille de route sur tes créneaux libres.</p></div><button type='button' class='grade-btn' id='glOpenEvents'>🗓️ Planifier un événement</button></div>";
  $("glOpenEvents").onclick = function () { SoundEngine.click(); openEventsModal(null); };
  return;
 }

 var prioRows = gl.priorities.map(function (p, idx) {
  var avgTxt = p.refAvg !== null ? fmtGrade(p.refAvg) : "En attente";
  var whenTxt = p.daysLeft === 0 ? "Aujourd’hui" : p.daysLeft === 1 ? "Demain" : ("J-" + p.daysLeft + " (" + DN_LIFE[p.examDay - 1] + ")");
  var cls = p.score >= 8 ? "low" : p.score >= 4 ? "wait" : "ok";
  return "<tr><td><strong>#" + (idx + 1) + "</strong> " + esc(p.name) + "</td><td>" + p.coef + "</td><td>" + esc(avgTxt) + "</td><td>" + esc(whenTxt) + "</td><td><span class='grade-badge " + cls + "'>" + p.score + "</span></td></tr>";
 }).join("");

 var blocksHtml = gl.blocks.length ? gl.blocks.map(function (b, idx) {
  var checked = !!doneMap[b.id];
  var injected = isInjectedInLife(b);
  return "<article class='hwcard gl-block" + (checked ? " is-done" : "") + "'>" +
   "<input type='checkbox' class='hwcheck' data-gl-done='" + esc(b.id) + "'" + (checked ? " checked" : "") + " aria-label='Marquer comme réalisé'>" +
   "<div><div class='hwtitle'" + (checked ? " style='text-decoration:line-through'" : "") + ">" + esc(b.dayLabel + " " + niceDate(b.dateStr) + " · " + fh(b.start) + "–" + fh(b.end)) + " — " + esc(b.subjectName) + "</div>" +
   "<div class='hwmeta'><span>Coef. " + b.coef + " · Priorité " + b.score + "</span></div>" +
   "<div class='hwdesc'>" + esc(b.focus) + "</div></div>" +
   "<div class='gl-act'>" +
   (injected
    ? "<span class='hwtag done'>✅ Dans 7j</span>"
    : "<button type='button' class='grade-btn secondary gl-inject' data-gl-idx='" + idx + "'>＋ Planning 7j</button>") +
   "</div></article>";
 }).join("") : "<div class='grade-empty'>Aucun créneau libre disponible trouvé sur la plage cible de l’Univers 2. Libère une plage horaire dans ton Planning 7j.</div>";

 box.innerHTML =
  "<section class='grade-panel'>" +
  "<div class='grade-head' style='margin:0 0 10px'><div><h3>🎯 Ordre de priorité des révisions</h3><p class='sub'>Formule : (Coefficient × Fragilité) ÷ Proximité (avec priorité vague Lundi/Mardi).</p></div><button type='button' class='grade-btn secondary' id='glManageEv'>🗓️ Événements</button></div>" +
  "<div style='overflow-x:auto'><table class='grade-table'><thead><tr><th>Matière</th><th>Coef.</th><th>Moyenne</th><th>Épreuve</th><th>Priorité</th></tr></thead><tbody>" + prioRows + "</tbody></table></div>" +
  "</section>" +
  "<section class='grade-panel'>" +
  "<h3>🗺️ " + esc(gl.modeTitle) + "</h3>" +
  "<p class='sub' style='margin-bottom:10px'>" + esc(gl.modeDesc) + "</p>" +
  "<div class='hwlist' id='glBlocksList'>" + blocksHtml + "</div>" +
  "</section>";

 $("glManageEv").onclick = function () { SoundEngine.click(); openEventsModal(null); };

 box.onclick = function (e) {
  var inj = e.target.closest("[data-gl-idx]");
  if (inj) {
   var blk = gl.blocks[+inj.dataset.glIdx];
   if (blk) { injectBlockIntoLife(blk); renderGuideline(); }
  }
 };

 box.onchange = function (e) {
  var chk = e.target.closest("[data-gl-done]");
  if (!chk) return;
  var id = chk.dataset.glDone;
  if (chk.checked) { doneMap[id] = true; SoundEngine.success(); }
  else { delete doneMap[id]; SoundEngine.click(); }
  guidelineStorage.saveDone(doneMap);
  renderGuideline();
 };
}
