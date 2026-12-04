import { $, esc, localDateTime, dateKey, niceDate } from "./utils.js";
import { state, normalizeSemester, coefficient, subjectName, nextClassInfo, formatSlotHint, homeworkIsOverdue } from "./store.js";
import { getActiveHoliday, getActiveQuizAlerts } from "./events.js";

export function fmtGrade(n) {
 return n === null || n === undefined ? "—" : Number(n).toFixed(2).replace(".", ",") + "/20";
}

export function fmtPoints(n) {
 return n === null || n === undefined ? "—" : Number(n).toFixed(2).replace(".", ",");
}

export function gradeTypeLabel(type) {
 return type === "devoir1" ? "Devoir 1" : type === "devoir2" ? "Devoir 2" : "Interrogation";
}

export function computeSubjectStats(subjectId, semester) {
 var sem = normalizeSemester(semester);
 var list = state.grades.filter(function (g) { return g.subjectId === subjectId && normalizeSemester(g.semester) === sem; });
 var interros = list.filter(function (g) { return g.type === "interro"; });
 var d1Item = list.find(function (g) { return g.type === "devoir1"; }) || null;
 var d2Item = list.find(function (g) { return g.type === "devoir2"; }) || null;
 var moyInterros = interros.length ? interros.reduce(function (a, x) { return a + Number(x.value); }, 0) / interros.length : null;
 var d1 = d1Item ? Number(d1Item.value) : null;
 var d2 = d2Item ? Number(d2Item.value) : null;
 var hasAny = interros.length > 0 || d1 !== null || d2 !== null;

 var missing = [];
 if (!interros.length) missing.push("Interrogation(s)");
 if (d1 === null) missing.push("Devoir 1");
 if (d2 === null) missing.push("Devoir 2");

 var complete = missing.length === 0;
 var coef = coefficient(subjectId);
 var average = complete ? (moyInterros + d1 + d2) / 3 : null;
 var weighted = complete ? average * coef : null;

 var parts = [];
 if (moyInterros !== null) parts.push(moyInterros);
 if (d1 !== null) parts.push(d1);
 if (d2 !== null) parts.push(d2);
 var trendAverage = parts.length ? parts.reduce(function (a, b) { return a + b; }, 0) / parts.length : null;

 return {
  subjectId: subjectId, coef: coef, interros: interros, moyInterros: moyInterros,
  d1: d1, d2: d2, hasAny: hasAny, missing: missing, complete: complete,
  average: average, weighted: weighted, trendAverage: trendAverage
 };
}

export function computeSemesterSummary(semester) {
 var sem = normalizeSemester(semester);
 var activeSubjects = state.gradeSubjects.filter(function (s) { return s.active; });
 var rows = activeSubjects.map(function (s) { return Object.assign({ name: s.name }, computeSubjectStats(s.id, sem)); });
 var startedIncomplete = rows.filter(function (r) { return r.hasAny && !r.complete; });
 var completeRows = rows.filter(function (r) { return r.complete; });
 var status = "empty", generalAverage = null, totalWeighted = 0, totalCoef = 0;

 if (startedIncomplete.length > 0) status = "waiting";
 else if (completeRows.length > 0) {
  completeRows.forEach(function (r) { if (r.coef > 0) { totalWeighted += r.weighted; totalCoef += r.coef; } });
  if (totalCoef > 0) { generalAverage = totalWeighted / totalCoef; status = "ok"; }
  else status = "waiting";
 }

 return {
  semester: sem, rows: rows, activeCount: activeSubjects.length, completeCount: completeRows.length,
  startedIncomplete: startedIncomplete, totalWeighted: totalWeighted, totalCoef: totalCoef,
  generalAverage: generalAverage, status: status
 };
}

export function computeMentalLoad() {
 var holiday = getActiveHoliday(dateKey());
 var schoolHours = holiday ? 0 : state.B.reduce(function (a, b) {
  return b[1] === "free" ? a : a + (b[3] - b[2]);
 }, 0);
 var pendingHw = state.homework.filter(function (x) { return x.status !== "done"; });
 var overdueHw = pendingHw.filter(homeworkIsOverdue).length;
 var now = new Date(), in48h = new Date(now.getTime() + 48 * 3600 * 1000);
 var urgentHw = pendingHw.filter(function (x) {
  var d = localDateTime(x.dueDate, x.dueTime);
  return d && d >= now && d <= in48h;
 }).length;

 var lifeHours = state.lifeData.B.reduce(function (a, b) { return b[1] === "free" ? a : a + (b[3] - b[2]); }, 0);
 var habitsCount = state.lifeData.habits.length;
 var totalHours = schoolHours + lifeHours;
 var lifeActive = lifeHours > 0 || habitsCount > 0;

 var schoolPressure = holiday ? 0 : (overdueHw * 2.5 + urgentHw * 1.5 + Math.max(0, pendingHw.length - 2) * 0.6);
 if (!holiday && schoolHours >= 40 && (pendingHw.length >= 3 || overdueHw >= 1)) schoolPressure += 1.5;

 var lifePressure = (lifeHours / 4) + habitsCount * 0.75;
 var isOverloaded = !holiday && (
  (lifeActive && schoolPressure >= 3 && lifePressure >= 3 && (schoolPressure + lifePressure) >= 7.5)
  || (overdueHw >= 2 && (lifeHours >= 8 || habitsCount >= 4))
  || (schoolHours >= 42 && lifeHours >= 18 && pendingHw.length >= 2)
 );

 var level = isOverloaded
  ? "high"
  : (!holiday && (schoolPressure >= 3 || (lifeActive && (schoolPressure + lifePressure) >= 5.5)))
   ? "moderate"
   : "balanced";

 return {
  holidayLabel: holiday ? holiday.label : "",
  schoolHours: Math.round(schoolHours * 10) / 10,
  lifeHours: Math.round(lifeHours * 10) / 10,
  totalHours: Math.round(totalHours * 10) / 10,
  pendingHw: pendingHw.length,
  overdueHw: overdueHw,
  urgentHw: urgentHw,
  habitsCount: habitsCount,
  isOverloaded: isOverloaded,
  level: level
 };
}

export function computeRealtimeRecommendations(semester) {
 var summary = computeSemesterSummary(semester), load = computeMentalLoad(), cards = [];
 var todayStr = dateKey();

 if (load.isOverloaded) {
  cards.push({
   isOverload: true, urgent: true, score: 1000,
   title: "🧠 Surcharge mentale détectée (" + load.totalHours + " h/sem combinées)",
   body: "Pression scolaire élevée (" + load.pendingHw + " devoir(s)" + (load.overdueHw ? " dont " + load.overdueHw + " en retard" : "") + " sur " + load.schoolHours + " h de cours) cumulée avec l’univers Libre (" + load.lifeHours + " h planifiées, " + load.habitsCount + " habitude(s)).",
   method: "Action : mets en pause 1 à 2 habitudes non prioritaires aujourd’hui, traite d’abord les devoirs urgents et bloque une pause de 30 min sans écran."
  });
 }

 /* Alertes d'interrogations pressenties */
 getActiveQuizAlerts(todayStr).forEach(function (qa) {
  if (qa.daysRemaining > 3) return;
  var when = qa.daysRemaining === 0 ? "Aujourd’hui" : qa.daysRemaining === 1 ? "Demain" : ("Dans " + qa.daysRemaining + " j");
  var name = subjectName(qa.subjectId);
  cards.push({
   urgent: qa.daysRemaining <= 1,
   score: qa.daysRemaining <= 1 ? 650 : 380,
   title: "⚡ Interrogation pressentie · " + name + " (" + when + ")",
   body: "Date estimée : " + niceDate(qa.event.date) + (qa.event.chapter ? " · Chapitre : " + qa.event.chapter : "") + ".",
   method: "Action (la veille) : bloque un créneau de révision rapide de 30–45 min (relire la leçon + 2 exercices clés)."
  });
 });

 summary.rows.forEach(function (st) {
  if (!st.hasAny) return;
  var scoreRef = st.complete ? st.average : st.trendAverage;
  var devoirsList = [];
  if (st.d1 !== null) devoirsList.push(st.d1);
  if (st.d2 !== null) devoirsList.push(st.d2);
  var moyDevoirs = devoirsList.length ? devoirsList.reduce(function (a, b) { return a + b; }, 0) / devoirsList.length : null;
  var nextSlot = formatSlotHint(nextClassInfo(st.subjectId, state.B));

  var trajText = "";
  if (st.moyInterros !== null && moyDevoirs !== null) {
   if (st.moyInterros - moyDevoirs >= 2) trajText = "Trajectoire : bonnes interros (" + fmtGrade(st.moyInterros) + ") mais devoirs plus faibles (" + fmtGrade(moyDevoirs) + ") → travaille la méthode et la gestion du temps en épreuve longue. ";
   else if (moyDevoirs - st.moyInterros >= 2) trajText = "Trajectoire : devoirs solides (" + fmtGrade(moyDevoirs) + ") mais interros plus fragiles (" + fmtGrade(st.moyInterros) + ") → mise sur des relectures courtes après chaque séance. ";
  }
  if (st.d1 !== null && st.d2 !== null) {
   if (st.d2 - st.d1 >= 2) trajText += "Belle remontée entre le Devoir 1 (" + fmtGrade(st.d1) + ") et le Devoir 2 (" + fmtGrade(st.d2) + "). ";
   else if (st.d1 - st.d2 >= 2) trajText += "Baisse récente du Devoir 1 (" + fmtGrade(st.d1) + ") au Devoir 2 (" + fmtGrade(st.d2) + ") : revois le dernier chapitre. ";
  }

  var stateLabel = st.complete ? fmtGrade(st.average) : ("tendance " + fmtGrade(scoreRef) + " · en attente de " + st.missing.join(", "));
  if (scoreRef < 10) {
   var actionLow = (moyDevoirs !== null && st.moyInterros !== null && st.moyInterros > moyDevoirs + 1.5)
    ? "Action (" + nextSlot + ") : refais un sujet de devoir complet en conditions chronométrées."
    : "Action (" + nextSlot + ") : reprends 2 exercices types sans regarder le corrigé la veille du cours.";
   cards.push({
    urgent: true, score: 500 + (10 - scoreRef) * 10 + st.coef * 4,
    title: (st.complete ? "🔴 Renforcer " : "⚠️ Alerte précoce · ") + st.name + " (" + stateLabel + " · coef. " + st.coef + ")",
    body: trajText + (st.complete ? "Moy. interros " + fmtGrade(st.moyInterros) + " · Devoirs " + fmtGrade(st.d1) + " / " + fmtGrade(st.d2) + "." : "Diagnostic immédiat dès les premières notes pour redresser la barre avant l’évaluation suivante."),
    method: actionLow
   });
  } else if (scoreRef < 12) {
   cards.push({
    urgent: false, score: 250 + (12 - scoreRef) * 8 + st.coef * 3,
    title: "🟠 Consolider " + st.name + " (" + stateLabel + " · coef. " + st.coef + ")",
    body: trajText + "Tu es tout près du palier 12/20.",
    method: "Action (" + nextSlot + ") : réalise une fiche mémo d’une page avec les erreurs à ne plus refaire."
   });
  } else if (scoreRef >= 15) {
   cards.push({
    urgent: false, score: 50 + st.coef,
    title: "🟢 Point fort · " + st.name + " (" + stateLabel + " · coef. " + st.coef + ")",
    body: trajText + (st.complete ? "Ce résultat rapporte " + fmtPoints(st.weighted) + " points pondérés." : "Très bon départ dès les premières notes !"),
    method: "Action (" + nextSlot + ") : 10 min de révision flash suffisent pour garder ce niveau."
   });
  } else if (!st.complete) {
   cards.push({
    urgent: false, score: 120 + st.coef,
    title: "⏳ Suivi en cours · " + st.name + " (" + stateLabel + ")",
    body: trajText + "Moyenne officielle en attente : les premiers résultats sont corrects (" + fmtGrade(scoreRef) + ").",
    method: "Action (" + nextSlot + ") : maintiens le rythme avant la prochaine évaluation."
   });
  }
 });

 cards.sort(function (a, b) { return b.score - a.score; });
 return { summary: summary, load: load, cards: cards };
}

export function getTopPriorityInsight() {
 var res = computeRealtimeRecommendations(state.activeSemester);
 if (res.cards.length) {
  var top = res.cards[0];
  return {
   isOverload: !!top.isOverload,
   urgent: !!top.urgent,
   label: top.isOverload ? "ALERTE SURCHARGE (U1 × U2)" : (top.urgent ? "PRIORITÉ RECOMMANDÉE" : "PISTE DE TRAVAIL"),
   title: top.title,
   body: top.method || top.body
  };
 }
 var overdue = state.homework.filter(homeworkIsOverdue).length;
 if (overdue > 0) {
  return {
   isOverload: false, urgent: true,
   label: "ALERTE DEVOIRS",
   title: overdue + " devoir(s) en retard",
   body: "Priorise le rattrapage aujourd’hui avant de planifier d’autres activités."
  };
 }
 return null;
}

export function renderRecommendations() {
 $("recSemester").value = String(state.activeSemester);
 var res = computeRealtimeRecommendations(state.activeSemester);
 var summary = res.summary, load = res.load, cards = res.cards;

 var bilanText;
 if (summary.status === "empty") bilanText = "Aucune note enregistrée pour le Semestre " + state.activeSemester + ". Dès ta 1re interrogation ou ton 1er devoir, un diagnostic et une méthode apparaîtront ici.";
 else if (summary.status === "waiting") bilanText = "Moyenne générale du Semestre " + state.activeSemester + " <strong>en attente</strong> (matières incomplètes : " + esc(summary.startedIncomplete.map(function (r) { return r.name + " — manque " + r.missing.join(", "); }).join(" ; ")) + "). Les conseils ci-dessous analysent déjà tes notes disponibles.";
 else bilanText = "Moyenne générale pondérée du Semestre " + state.activeSemester + " : <strong>" + fmtGrade(summary.generalAverage) + "</strong> (" + fmtPoints(summary.totalWeighted) + " pts / " + summary.totalCoef + " coef., " + summary.completeCount + "/" + summary.activeCount + " matières complètes).";

 var loadBadge = load.holidayLabel
  ? "🏖️ Mode Congés (" + esc(load.holidayLabel) + ")"
  : load.isOverloaded ? "🔴 Surcharge détectée" : load.level === "moderate" ? "🟠 Charge soutenue" : "🟢 Charge équilibrée";

 var html =
  "<div class='grade-panel'><h3>Ton bilan · Semestre " + state.activeSemester + "</h3><p>" + bilanText + "</p>" +
  "<p style='margin-top:8px'><strong>Équilibre Univers 1 × Univers 2 : " + loadBadge + "</strong> — Scolaire : " + load.schoolHours + " h/sem & " + load.pendingHw + " devoir(s) · Libre : " + load.lifeHours + " h/sem & " + load.habitsCount + " habitude(s).</p></div>";

 if (cards.length) {
  html += cards.map(function (x) {
   var cls = "rec-card" + (x.isOverload ? " overload" : x.urgent ? " urgent" : "");
   return '<article class="' + cls + '"><strong>' + esc(x.title) + '</strong><p>' + esc(x.body) + '</p>' + (x.method ? '<span class="rec-method">' + esc(x.method) + '</span>' : '') + '</article>';
  }).join("");
 } else if (summary.status === "ok") {
  html += "<div class='grade-empty'>Toutes tes matières complètes du Semestre " + state.activeSemester + " sont entre 12/20 et 15/20 et ta charge globale est équilibrée. ✨</div>";
 }
 html += "<p class='pedagogy-note'>ℹ️ Avertissement pédagogique : ces moyennes et recommandations sont des outils indicatifs d’organisation et ne remplacent pas les bulletins officiels ni l’avis de tes enseignants.</p>";
 $("recommendations").innerHTML = html;
}
