import { $, esc, localDateTime, dateKey, niceDate } from "./utils";
import {
  state,
  normalizeSemester,
  coefficient,
  subjectName,
  nextClassInfo,
  formatSlotHint,
  homeworkIsOverdue,
  type GradeItem,
  type GradeType,
  type Semester
} from "./store";
import { getActiveHoliday, getActiveQuizAlerts } from "./events";

export interface SubjectStats {
  subjectId: string;
  coef: number;
  interros: GradeItem[];
  moyInterros: number | null;
  d1: number | null;
  d2: number | null;
  hasAny: boolean;
  missing: string[];
  complete: boolean;
  average: number | null;
  weighted: number | null;
  trendAverage: number | null;
}

export interface SubjectSummaryRow extends SubjectStats {
  name: string;
}

export interface SemesterSummary {
  semester: Semester;
  rows: SubjectSummaryRow[];
  activeCount: number;
  completeCount: number;
  startedIncomplete: SubjectSummaryRow[];
  totalWeighted: number;
  totalCoef: number;
  generalAverage: number | null;
  status: "empty" | "waiting" | "ok";
}

export interface MentalLoad {
  holidayLabel: string;
  schoolHours: number;
  lifeHours: number;
  totalHours: number;
  pendingHw: number;
  overdueHw: number;
  urgentHw: number;
  habitsCount: number;
  isOverloaded: boolean;
  level: "high" | "moderate" | "balanced";
}

export interface RecommendationCard {
  isOverload?: boolean;
  urgent: boolean;
  score: number;
  title: string;
  body: string;
  method?: string;
}

export interface RealtimeRecommendations {
  summary: SemesterSummary;
  load: MentalLoad;
  cards: RecommendationCard[];
}

export interface PriorityInsight {
  isOverload: boolean;
  urgent: boolean;
  label: string;
  title: string;
  body: string;
}

export function fmtGrade(n: number | null | undefined): string {
  return n === null || n === undefined ? "—" : Number(n).toFixed(2).replace(".", ",") + "/20";
}

export function fmtPoints(n: number | null | undefined): string {
  return n === null || n === undefined ? "—" : Number(n).toFixed(2).replace(".", ",");
}

export function gradeTypeLabel(type: GradeType | string): string {
  return type === "devoir1" ? "Devoir 1" : type === "devoir2" ? "Devoir 2" : "Interrogation";
}

export function computeSubjectStats(
  subjectId: string,
  semester: Semester | number | string
): SubjectStats {
  const sem = normalizeSemester(semester);
  const list = state.grades.filter(
    (g) => g.subjectId === subjectId && normalizeSemester(g.semester) === sem
  );
  const interros = list.filter((g) => g.type === "interro");
  const d1Item = list.find((g) => g.type === "devoir1") || null;
  const d2Item = list.find((g) => g.type === "devoir2") || null;
  const moyInterros = interros.length
    ? interros.reduce((a, x) => a + Number(x.value), 0) / interros.length
    : null;
  const d1 = d1Item ? Number(d1Item.value) : null;
  const d2 = d2Item ? Number(d2Item.value) : null;
  const hasAny = interros.length > 0 || d1 !== null || d2 !== null;

  const missing: string[] = [];
  if (!interros.length) missing.push("Interrogation(s)");
  if (d1 === null) missing.push("Devoir 1");
  if (d2 === null) missing.push("Devoir 2");

  const coef = coefficient(subjectId);
  const complete = moyInterros !== null && d1 !== null && d2 !== null;
  const average = complete ? (moyInterros + d1 + d2) / 3 : null;
  const weighted = average !== null ? average * coef : null;

  const parts: number[] = [];
  if (moyInterros !== null) parts.push(moyInterros);
  if (d1 !== null) parts.push(d1);
  if (d2 !== null) parts.push(d2);
  const trendAverage = parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;

  return {
    subjectId,
    coef,
    interros,
    moyInterros,
    d1,
    d2,
    hasAny,
    missing,
    complete,
    average,
    weighted,
    trendAverage
  };
}

export function computeSemesterSummary(semester: Semester | number | string): SemesterSummary {
  const sem = normalizeSemester(semester);
  const activeSubjects = state.gradeSubjects.filter((s) => s.active);
  const rows: SubjectSummaryRow[] = activeSubjects.map((s) => ({
    name: s.name,
    ...computeSubjectStats(s.id, sem)
  }));
  const startedIncomplete = rows.filter((r) => r.hasAny && !r.complete);
  const completeRows = rows.filter((r) => r.complete);
  let status: SemesterSummary["status"] = "empty";
  let generalAverage: number | null = null;
  let totalWeighted = 0;
  let totalCoef = 0;

  if (startedIncomplete.length > 0) {
    status = "waiting";
  } else if (completeRows.length > 0) {
    completeRows.forEach((r) => {
      if (r.coef > 0 && r.weighted !== null) {
        totalWeighted += r.weighted;
        totalCoef += r.coef;
      }
    });
    if (totalCoef > 0) {
      generalAverage = totalWeighted / totalCoef;
      status = "ok";
    } else {
      status = "waiting";
    }
  }

  return {
    semester: sem,
    rows,
    activeCount: activeSubjects.length,
    completeCount: completeRows.length,
    startedIncomplete,
    totalWeighted,
    totalCoef,
    generalAverage,
    status
  };
}

export function computeMentalLoad(): MentalLoad {
  const holiday = getActiveHoliday(dateKey());
  const schoolHours = holiday
    ? 0
    : state.B.reduce((a, b) => (b[1] === "free" ? a : a + (b[3] - b[2])), 0);
  const pendingHw = state.homework.filter((x) => x.status !== "done");
  const overdueHw = pendingHw.filter(homeworkIsOverdue).length;
  const now = new Date();
  const in48h = new Date(now.getTime() + 48 * 3600 * 1000);
  const urgentHw = pendingHw.filter((x) => {
    const d = localDateTime(x.dueDate, x.dueTime);
    return Boolean(d && d >= now && d <= in48h);
  }).length;

  const lifeHours = state.lifeData.B.reduce((a, b) => (b[1] === "free" ? a : a + (b[3] - b[2])), 0);
  const habitsCount = state.lifeData.habits.length;
  const totalHours = schoolHours + lifeHours;
  const lifeActive = lifeHours > 0 || habitsCount > 0;

  let schoolPressure = holiday
    ? 0
    : overdueHw * 2.5 + urgentHw * 1.5 + Math.max(0, pendingHw.length - 2) * 0.6;
  if (!holiday && schoolHours >= 40 && (pendingHw.length >= 3 || overdueHw >= 1)) {
    schoolPressure += 1.5;
  }

  const lifePressure = lifeHours / 4 + habitsCount * 0.75;
  const isOverloaded =
    !holiday &&
    ((lifeActive && schoolPressure >= 3 && lifePressure >= 3 && schoolPressure + lifePressure >= 7.5) ||
      (overdueHw >= 2 && (lifeHours >= 8 || habitsCount >= 4)) ||
      (schoolHours >= 42 && lifeHours >= 18 && pendingHw.length >= 2));

  const level: MentalLoad["level"] = isOverloaded
    ? "high"
    : !holiday && (schoolPressure >= 3 || (lifeActive && schoolPressure + lifePressure >= 5.5))
      ? "moderate"
      : "balanced";

  return {
    holidayLabel: holiday ? holiday.label : "",
    schoolHours: Math.round(schoolHours * 10) / 10,
    lifeHours: Math.round(lifeHours * 10) / 10,
    totalHours: Math.round(totalHours * 10) / 10,
    pendingHw: pendingHw.length,
    overdueHw,
    urgentHw,
    habitsCount,
    isOverloaded,
    level
  };
}

export function computeRealtimeRecommendations(
  semester: Semester | number | string
): RealtimeRecommendations {
  const summary = computeSemesterSummary(semester);
  const load = computeMentalLoad();
  const cards: RecommendationCard[] = [];
  const todayStr = dateKey();

  if (load.isOverloaded) {
    cards.push({
      isOverload: true,
      urgent: true,
      score: 1000,
      title: "🧠 Surcharge mentale détectée (" + load.totalHours + " h/sem combinées)",
      body:
        "Pression scolaire élevée (" +
        load.pendingHw +
        " devoir(s)" +
        (load.overdueHw ? " dont " + load.overdueHw + " en retard" : "") +
        " sur " +
        load.schoolHours +
        " h de cours) cumulée avec l’univers Libre (" +
        load.lifeHours +
        " h planifiées, " +
        load.habitsCount +
        " habitude(s)).",
      method:
        "Action : mets en pause 1 à 2 habitudes non prioritaires aujourd’hui, traite d’abord les devoirs urgents et bloque une pause de 30 min sans écran."
    });
  }

  /* Alertes d'interrogations pressenties */
  getActiveQuizAlerts(todayStr).forEach((qa) => {
    if (qa.daysRemaining > 3) return;
    const when =
      qa.daysRemaining === 0
        ? "Aujourd’hui"
        : qa.daysRemaining === 1
          ? "Demain"
          : "Dans " + qa.daysRemaining + " j";
    const name = subjectName(qa.subjectId);
    cards.push({
      urgent: qa.daysRemaining <= 1,
      score: qa.daysRemaining <= 1 ? 650 : 380,
      title: "⚡ Interrogation pressentie · " + name + " (" + when + ")",
      body:
        "Date estimée : " +
        niceDate(qa.event.date) +
        (qa.event.chapter ? " · Chapitre : " + qa.event.chapter : "") +
        ".",
      method:
        "Action (la veille) : bloque un créneau de révision rapide de 30–45 min (relire la leçon + 2 exercices clés)."
    });
  });

  summary.rows.forEach((st) => {
    if (!st.hasAny) return;
    const scoreRef = st.complete ? st.average : st.trendAverage;
    if (scoreRef === null) return;

    const devoirsList: number[] = [];
    if (st.d1 !== null) devoirsList.push(st.d1);
    if (st.d2 !== null) devoirsList.push(st.d2);
    const moyDevoirs = devoirsList.length
      ? devoirsList.reduce((a, b) => a + b, 0) / devoirsList.length
      : null;
    const nextSlot = formatSlotHint(nextClassInfo(st.subjectId, state.B));

    let trajText = "";
    if (st.moyInterros !== null && moyDevoirs !== null) {
      if (st.moyInterros - moyDevoirs >= 2) {
        trajText =
          "Trajectoire : bonnes interros (" +
          fmtGrade(st.moyInterros) +
          ") mais devoirs plus faibles (" +
          fmtGrade(moyDevoirs) +
          ") → travaille la méthode et la gestion du temps en épreuve longue. ";
      } else if (moyDevoirs - st.moyInterros >= 2) {
        trajText =
          "Trajectoire : devoirs solides (" +
          fmtGrade(moyDevoirs) +
          ") mais interros plus fragiles (" +
          fmtGrade(st.moyInterros) +
          ") → mise sur des relectures courtes après chaque séance. ";
      }
    }
    if (st.d1 !== null && st.d2 !== null) {
      if (st.d2 - st.d1 >= 2) {
        trajText +=
          "Belle remontée entre le Devoir 1 (" +
          fmtGrade(st.d1) +
          ") et le Devoir 2 (" +
          fmtGrade(st.d2) +
          "). ";
      } else if (st.d1 - st.d2 >= 2) {
        trajText +=
          "Baisse récente du Devoir 1 (" +
          fmtGrade(st.d1) +
          ") au Devoir 2 (" +
          fmtGrade(st.d2) +
          ") : revois le dernier chapitre. ";
      }
    }

    const stateLabel = st.complete
      ? fmtGrade(st.average)
      : "tendance " + fmtGrade(scoreRef) + " · en attente de " + st.missing.join(", ");

    if (scoreRef < 10) {
      const actionLow =
        moyDevoirs !== null && st.moyInterros !== null && st.moyInterros > moyDevoirs + 1.5
          ? "Action (" + nextSlot + ") : refais un sujet de devoir complet en conditions chronométrées."
          : "Action (" +
            nextSlot +
            ") : reprends 2 exercices types sans regarder le corrigé la veille du cours.";
      cards.push({
        urgent: true,
        score: 500 + (10 - scoreRef) * 10 + st.coef * 4,
        title:
          (st.complete ? "🔴 Renforcer " : "⚠️ Alerte précoce · ") +
          st.name +
          " (" +
          stateLabel +
          " · coef. " +
          st.coef +
          ")",
        body:
          trajText +
          (st.complete
            ? "Moy. interros " +
              fmtGrade(st.moyInterros) +
              " · Devoirs " +
              fmtGrade(st.d1) +
              " / " +
              fmtGrade(st.d2) +
              "."
            : "Diagnostic immédiat dès les premières notes pour redresser la barre avant l’évaluation suivante."),
        method: actionLow
      });
    } else if (scoreRef < 12) {
      cards.push({
        urgent: false,
        score: 250 + (12 - scoreRef) * 8 + st.coef * 3,
        title: "🟠 Consolider " + st.name + " (" + stateLabel + " · coef. " + st.coef + ")",
        body: trajText + "Tu es tout près du palier 12/20.",
        method:
          "Action (" +
          nextSlot +
          ") : réalise une fiche mémo d’une page avec les erreurs à ne plus refaire."
      });
    } else if (scoreRef >= 15) {
      cards.push({
        urgent: false,
        score: 50 + st.coef,
        title: "🟢 Point fort · " + st.name + " (" + stateLabel + " · coef. " + st.coef + ")",
        body:
          trajText +
          (st.complete
            ? "Ce résultat rapporte " + fmtPoints(st.weighted) + " points pondérés."
            : "Très bon départ dès les premières notes !"),
        method:
          "Action (" + nextSlot + ") : 10 min de révision flash suffisent pour garder ce niveau."
      });
    } else if (!st.complete) {
      cards.push({
        urgent: false,
        score: 120 + st.coef,
        title: "⏳ Suivi en cours · " + st.name + " (" + stateLabel + ")",
        body:
          trajText +
          "Moyenne officielle en attente : les premiers résultats sont corrects (" +
          fmtGrade(scoreRef) +
          ").",
        method: "Action (" + nextSlot + ") : maintiens le rythme avant la prochaine évaluation."
      });
    }
  });

  cards.sort((a, b) => b.score - a.score);
  return { summary, load, cards };
}

export function getTopPriorityInsight(): PriorityInsight | null {
  const res = computeRealtimeRecommendations(state.activeSemester);
  if (res.cards.length) {
    const top = res.cards[0];
    return {
      isOverload: Boolean(top.isOverload),
      urgent: Boolean(top.urgent),
      label: top.isOverload
        ? "ALERTE SURCHARGE (U1 × U2)"
        : top.urgent
          ? "PRIORITÉ RECOMMANDÉE"
          : "PISTE DE TRAVAIL",
      title: top.title,
      body: top.method || top.body
    };
  }
  const overdue = state.homework.filter(homeworkIsOverdue).length;
  if (overdue > 0) {
    return {
      isOverload: false,
      urgent: true,
      label: "ALERTE DEVOIRS",
      title: overdue + " devoir(s) en retard",
      body: "Priorise le rattrapage aujourd’hui avant de planifier d’autres activités."
    };
  }
  return null;
}

export function renderRecommendations(): void {
  const recSemEl = $<HTMLSelectElement>("recSemester");
  if (recSemEl) recSemEl.value = String(state.activeSemester);

  const box = $("recommendations");
  if (!box) return;

  const res = computeRealtimeRecommendations(state.activeSemester);
  const { summary, load, cards } = res;

  let bilanText: string;
  if (summary.status === "empty") {
    bilanText =
      "Aucune note enregistrée pour le Semestre " +
      state.activeSemester +
      ". Dès ta 1re interrogation ou ton 1er devoir, un diagnostic et une méthode apparaîtront ici.";
  } else if (summary.status === "waiting") {
    bilanText =
      "Moyenne générale du Semestre " +
      state.activeSemester +
      " <strong>en attente</strong> (matières incomplètes : " +
      esc(
        summary.startedIncomplete
          .map((r) => r.name + " — manque " + r.missing.join(", "))
          .join(" ; ")
      ) +
      "). Les conseils ci-dessous analysent déjà tes notes disponibles.";
  } else {
    bilanText =
      "Moyenne générale pondérée du Semestre " +
      state.activeSemester +
      " : <strong>" +
      fmtGrade(summary.generalAverage) +
      "</strong> (" +
      fmtPoints(summary.totalWeighted) +
      " pts / " +
      summary.totalCoef +
      " coef., " +
      summary.completeCount +
      "/" +
      summary.activeCount +
      " matières complètes).";
  }

  let loadBadge: string;
  if (load.holidayLabel) loadBadge = "🏖️ Mode Congés (" + esc(load.holidayLabel) + ")";
  else if (load.isOverloaded) loadBadge = "🔴 Surcharge détectée";
  else if (load.level === "moderate") loadBadge = "🟠 Charge soutenue";
  else loadBadge = "🟢 Charge équilibrée";

  let html =
    "<div class='grade-panel'><h3>Ton bilan · Semestre " +
    state.activeSemester +
    "</h3><p>" +
    bilanText +
    "</p>" +
    "<p style='margin-top:8px'><strong>Équilibre Univers 1 × Univers 2 : " +
    loadBadge +
    "</strong> — Scolaire : " +
    load.schoolHours +
    " h/sem & " +
    load.pendingHw +
    " devoir(s) · Libre : " +
    load.lifeHours +
    " h/sem & " +
    load.habitsCount +
    " habitude(s).</p></div>";

  if (cards.length) {
    html += cards
      .map((x) => {
        const cls = "rec-card" + (x.isOverload ? " overload" : x.urgent ? " urgent" : "");
        return (
          '<article class="' +
          cls +
          '"><strong>' +
          esc(x.title) +
          "</strong><p>" +
          esc(x.body) +
          "</p>" +
          (x.method ? '<span class="rec-method">' + esc(x.method) + "</span>" : "") +
          "</article>"
        );
      })
      .join("");
  } else if (summary.status === "ok") {
    html +=
      "<div class='grade-empty'>Toutes tes matières complètes du Semestre " +
      state.activeSemester +
      " sont entre 12/20 et 15/20 et ta charge globale est équilibrée. ✨</div>";
  }
  html +=
    "<p class='pedagogy-note'>ℹ️ Avertissement pédagogique : ces moyennes et recommandations sont des outils indicatifs d’organisation et ne remplacent pas les bulletins officiels ni l’avis de tes enseignants.</p>";
  box.innerHTML = html;
}
