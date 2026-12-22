import { $, fh, dur, todayNum, dateKey } from "./utils";
import {
  isLife,
  activeDays,
  activeS,
  activeB,
  activeTitle,
  getSlotStatus,
  todayLifeProgress
} from "./store";
import {
  getActiveHoliday,
  getHolidayResumeInfo,
  getActiveExamWeek,
  getUpcomingExamWeek,
  getActiveQuizAlerts
} from "./events";
import type { ExamSlot } from "./events";
import { getHolidayPhase, isHolidayThemeActive } from "./holiday";
import { getNotifyPrefs } from "./notifyPrefs";
import { computeMentalLoad } from "./recommendations";
import { SoundEngine } from "./audio";

export interface SplashOptions {
  canMorphToIsland?: boolean;
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (updateCallback: () => void) => { finished: Promise<void> };
};

const reducedQuery = window.matchMedia
  ? window.matchMedia("(prefers-reduced-motion: reduce)")
  : null;
let isReduced = Boolean(reducedQuery && reducedQuery.matches);
if (reducedQuery && typeof reducedQuery.addEventListener === "function") {
  reducedQuery.addEventListener("change", (e) => {
    isReduced = Boolean(e.matches);
  });
}

const EXAM_KEYS = ["1", "2", "3", "4"] as const;
const DAY_LABEL: Record<number, string> = {
  1: "L", 2: "Ma", 3: "Me", 4: "J", 5: "V", 6: "S", 7: "D"
};

function finiteHours(start: number, end: number): number {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return end - start;
}

function examHours(slots: readonly ExamSlot[] | undefined): number {
  if (!slots) return 0;
  let sum = 0;
  for (const s of slots) sum += s ? finiteHours(s.start, s.end) : 0;
  return sum;
}

export function forceHideSplash(): void {
  document.body.classList.remove("splashing");
  const el = $("splashScreen");
  const pill = $("splashPill");
  const island = $("island");
  if (pill) pill.style.removeProperty("view-transition-name");
  if (island) island.style.removeProperty("view-transition-name");
  if (el) {
    el.hidden = true;
    el.classList.remove("run");
  }
}

function buildWeekFootprint(todayStr: string): void {
  const fp = $("splashFootprint");
  if (!fp) return;
  const holiday = !isLife() ? getActiveHoliday(todayStr) : null;
  const examWeek = !isLife() && !holiday ? getActiveExamWeek(todayStr) : null;
  const td = todayNum();
  const dayHours: number[] = [];
  const labels: string[] = [];

  if (examWeek) {
    EXAM_KEYS.forEach((dk) => {
      dayHours.push(examHours(examWeek.days[dk]));
      labels.push(DAY_LABEL[Number(dk)]);
    });
  } else {
    const days = activeDays();
    const curB = activeB();
    for (let d = 1; d <= days.length; d++) {
      const hrs = curB.reduce(
        (a, b) => (b[0] === d && b[1] !== "free" ? a + finiteHours(b[2], b[3]) : a),
        0
      );
      dayHours.push(hrs);
      labels.push(DAY_LABEL[d]);
    }
  }

  const maxH = Math.max(4, ...dayHours);
  const now = new Date();
  const timeRatio = Math.max(0.1, Math.min(0.92, (now.getHours() + now.getMinutes() / 60 - 7) / 12));

  fp.innerHTML = dayHours
    .map((h, idx) => {
      const dayNum = idx + 1;
      const scale = holiday ? 0.22 : Math.max(0.18, Math.min(1, h / maxH));
      const isToday = dayNum === td;
      return (
        "<span class='sp-col" +
        (isToday ? " is-today" : "") +
        "' style='--sy:" +
        scale.toFixed(2) +
        ";--d:" +
        idx * 55 +
        "ms'>" +
        "<span class='sp-track'><i></i>" +
        (isToday ? "<b class='sp-now' style='top:" + Math.round(timeRatio * 100) + "%'></b>" : "") +
        "</span>" +
        "<em class='sp-lab'>" +
        labels[idx] +
        "</em>" +
        "</span>"
      );
    })
    .join("");
}

function applySplashSubtitle(el: HTMLElement): void {
  const active = isHolidayThemeActive();
  const phase = active ? getHolidayPhase() : null;
  if (phase === "newyear") el.textContent = activeTitle() + " · Édition Nouvelle Année";
  else if (phase === "xmas") el.textContent = activeTitle() + " · Édition Fêtes";
  else el.textContent = activeTitle();
}

function preAlertsOn(): boolean {
  const p = getNotifyPrefs();
  const school = p.hw_eve_18h || p.hw_day_7h || p.course_30m || p.course_15m
    || p.course_5m || p.event_quiz || p.event_exam;
  const life = p.life_end || p.life_habits_20h;
  return isLife() ? school || life : school;
}

function buildContextSummary(todayStr: string): void {
  const badgeEl = $("splashUniBadge");
  const ctxEl = $("splashContext");
  const subEl = $("splashTitleSub");
  if (!ctxEl) return;

  const holiday = !isLife() ? getActiveHoliday(todayStr) : null;
  const examWeek = !isLife() && !holiday ? getActiveExamWeek(todayStr) : null;
  const upcomingExam = !isLife() && !holiday && !examWeek ? getUpcomingExamWeek(todayStr) : null;
  const quizzes = !isLife() ? getActiveQuizAlerts(todayStr) : [];
  const load = computeMentalLoad();

  if (subEl) applySplashSubtitle(subEl);

  if (holiday) {
    const res = getHolidayResumeInfo(holiday, todayStr);
    if (badgeEl) badgeEl.textContent = "🏖️";
    const resumeCopy = res
      ? " · " + (res.daysRemaining === 1 ? "Reprise demain" : "Reprise dans " + res.daysRemaining + " j")
      : "";
    ctxEl.textContent = holiday.label + resumeCopy;
    return;
  }

  if (examWeek) {
    if (badgeEl) badgeEl.textContent = "📝";
    ctxEl.textContent = "Mode Compositions · " + examWeek.label;
    return;
  }

  const curS = activeS();
  const status = getSlotStatus(curS, activeB(), activeDays());
  if (badgeEl) badgeEl.textContent = isLife() ? "🌿" : "🎓";

  const parts: string[] = [];
  if (status.empty) {
    parts.push(isLife() ? "Planning 7j prêt" : "Prêt pour ta semaine");
  } else if (status.cur) {
    const cs = curS[status.cur[1]];
    parts.push("En cours : " + cs[0] + " (fin " + fh(status.cur[3]) + ")");
  } else if (status.nx) {
    const ns = curS[status.nx[1]];
    parts.push("À suivre : " + ns[0] + " dans " + dur(status.best));
  }

  if (isLife()) {
    const prog = todayLifeProgress();
    if (prog.total) parts.push(prog.done + "/" + prog.total + " aujourd’hui");
  } else {
    if (upcomingExam && upcomingExam.daysRemaining <= 10) {
      parts.push("Devoirs J-" + upcomingExam.daysRemaining);
    } else if (quizzes.length && quizzes[0].daysRemaining <= 2) {
      parts.push("⚡ Interro proche");
    } else if (load.isOverloaded) {
      parts.push("🧠 Charge élevée");
    }
  }

  if (parts.length === 1) {
    if (isLife()) {
      if (preAlertsOn()) parts.push("Pré-alertes");
    } else {
      const raw = localStorage["edt-grade-target-v1"];
      let n = Number(raw);
      if (n !== 10 && n !== 12 && n !== 14 && n !== 16) n = 10;
      parts.push("Objectif /" + n);
      if (preAlertsOn()) parts.push("Pré-alertes");
    }
  }

  ctxEl.textContent = parts.join(" · ");
}

export function playSplashScreen(opts?: SplashOptions): Promise<void> {
  const canMorphToIsland = Boolean(opts?.canMorphToIsland);

  return new Promise((resolve) => {
    const el = $("splashScreen");
    const skip = $("splashSkip");
    const pill = $("splashPill");
    const island = $("island");
    if (!el) {
      document.body.classList.remove("splashing");
      resolve();
      return;
    }

    const todayStr = dateKey();
    try {
      buildWeekFootprint(todayStr);
      buildContextSummary(todayStr);
    } catch {
      // Ne bloque jamais le démarrage
    }

    let done = false;
    let mainTimer: number | null = null;
    let hardFailsafe: number | null = null;
    let rafId: number | null = null;

    function cleanup(): void {
      if (mainTimer !== null) { clearTimeout(mainTimer); mainTimer = null; }
      if (hardFailsafe !== null) { clearTimeout(hardFailsafe); hardFailsafe = null; }
      if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
      if (skip) skip.onclick = null;
      el?.removeEventListener("pointerdown", onPointerDown);
    }

    const onPointerDown = (e: PointerEvent): void => {
      const target = e.target as Element | null;
      if (target?.closest("#splashSkip")) return;
      finish(true);
    };

    function finish(fromUserTap: boolean): void {
      if (done) return;
      done = true;
      cleanup();

      if (fromUserTap) SoundEngine.island(true);

      const vtDoc = document as ViewTransitionDocument;
      if (
        canMorphToIsland &&
        !isReduced &&
        typeof vtDoc.startViewTransition === "function" &&
        pill &&
        island
      ) {
        try {
          pill.style.setProperty("view-transition-name", "edt-island-morph");
          const transition = vtDoc.startViewTransition(() => {
            pill.style.removeProperty("view-transition-name");
            forceHideSplash();
            island.style.setProperty("view-transition-name", "edt-island-morph");
          });
          const cleanVt = () => {
            island.style.removeProperty("view-transition-name");
            resolve();
          };
          Promise.race([
            transition.finished,
            new Promise<void>((r) => setTimeout(r, 700))
          ])
            .then(cleanVt)
            .catch(cleanVt);
          return;
        } catch {
          // Repli sur le fondu GPU ci-dessous
        }
      }

      el?.classList.add("out");
      setTimeout(() => {
        forceHideSplash();
        resolve();
      }, isReduced ? 120 : 380);
    }

    /* Coupe-circuit autonome garanti (plafonné à 3,8 s) */
    hardFailsafe = window.setTimeout(() => {
      finish(false);
    }, 3800);

    el.hidden = false;
    rafId = requestAnimationFrame(() => {
      el.classList.add("run");
    });

    if (skip) {
      skip.onclick = (e) => {
        e.stopPropagation();
        finish(true);
      };
    }

    el.addEventListener("pointerdown", onPointerDown, { once: true });

    mainTimer = window.setTimeout(() => {
      finish(false);
    }, isReduced ? 700 : 2700);
  });
}
