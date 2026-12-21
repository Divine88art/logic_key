import { $, fh, dur, todayNum, dateKey, niceDate } from "./utils";
import {
  state,
  isLife,
  activeDays,
  activeS,
  activeB,
  activeTitle,
  saveMeta,
  getSlotStatus,
  todayLifeProgress,
  homeworkIsOverdue,
  isLifeBlockDone,
  toggleLifeBlockDone,
  emit,
  type ScheduleBlock,
  type SubjectMap
} from "./store";
import { getTopPriorityInsight } from "./recommendations";
import {
  getActiveHoliday,
  getHolidayResumeInfo,
  getActiveExamWeek,
  getUpcomingExamWeek
} from "./events";
import { SoundEngine } from "./audio";

interface QuickLifeInfo {
  block: ScheduleBlock;
  isRecentEnd: boolean;
}

let isIslandExpanded = false;
let isSwitchingUniverse = false;
let quickTargetBlock: ScheduleBlock | null = null;

export function setIslandExpanded(open: boolean, silent?: boolean): void {
  const next = Boolean(open);
  const changed = next !== isIslandExpanded;
  isIslandExpanded = next;
  const island = $("island");
  const expanded = $("islandExpanded");
  if (island) island.setAttribute("aria-expanded", isIslandExpanded ? "true" : "false");
  if (expanded) expanded.hidden = !isIslandExpanded;
  if (!silent && changed) SoundEngine.island(isIslandExpanded);
}

function findQuickLifeBlock(
  curB: ScheduleBlock[],
  curS: SubjectMap,
  todayStr: string
): QuickLifeInfo | null {
  if (!isLife()) return null;
  const td = todayNum();
  const n = new Date();
  const nowMin = n.getHours() * 60 + n.getMinutes();
  const todayBlocks = curB.filter((b) => b[0] === td && Boolean(curS[b[1]]));

  const ongoing = todayBlocks.find(
    (b) => Math.round(b[2] * 60) <= nowMin && nowMin < Math.round(b[3] * 60)
  );
  if (ongoing) return { block: ongoing, isRecentEnd: false };

  const recent = todayBlocks
    .filter((b) => {
      const endM = Math.round(b[3] * 60);
      return nowMin >= endM && nowMin - endM <= 180 && !isLifeBlockDone(todayStr, b);
    })
    .sort((a, b) => b[3] - a[3])[0];

  return recent ? { block: recent, isRecentEnd: true } : null;
}

function setText(id: string, text: string): void {
  const el = $(id);
  if (el) el.textContent = text;
}

export function renderIsland(): void {
  const curS = activeS();
  const curB = activeB();
  const days = activeDays();
  const status = getSlotStatus(curS, curB, days);
  const n = new Date();
  const t = n.getHours() + n.getMinutes() / 60;
  const d = todayNum();
  const todayStr = dateKey();

  setText("islandUni", isLife() ? "🌿" : "🎓");
  setText("islandTitle", activeTitle());

  const holiday = !isLife() ? getActiveHoliday(todayStr) : null;
  const examWeek = !isLife() && !holiday ? getActiveExamWeek(todayStr) : null;
  const upcomingExam = !isLife() && !holiday && !examWeek ? getUpcomingExamWeek(todayStr) : null;

  const quickBtn = $<HTMLButtonElement>("islandQuickDone");
  const quickInfo = findQuickLifeBlock(curB, curS, todayStr);
  quickTargetBlock = quickInfo ? quickInfo.block : null;

  if (quickBtn) {
    if (quickTargetBlock) {
      const qDone = isLifeBlockDone(todayStr, quickTargetBlock);
      quickBtn.hidden = false;
      quickBtn.classList.toggle("checked", qDone);
      quickBtn.textContent = qDone ? "✅ Fait" : quickInfo?.isRecentEnd ? "✓ Valider" : "○ Fait";
      quickBtn.title =
        (qDone ? "Déjà fait : " : "Marquer comme fait : ") + curS[quickTargetBlock[1]][0];
    } else {
      quickBtn.hidden = true;
    }
  }

  if (holiday) {
    const resInfo = getHolidayResumeInfo(holiday, todayStr);
    const resTxt = resInfo
      ? resInfo.daysRemaining === 1
        ? "Reprise demain"
        : "Reprise dans " + resInfo.daysRemaining + " jours"
      : "";
    setText("islandStatus", "Mode Congés · " + resTxt);
    setText("islandSlotLabel", "CONGÉS");
    setText("islandSlotName", "🏖️ " + holiday.label);
    setText("islandSlotTime", resInfo ? "Reprise le " + niceDate(resInfo.resumeDate) : "");
  } else if (examWeek) {
    setText("islandStatus", "Mode Compositions · " + examWeek.label);
    setText("islandSlotLabel", "EXAMENS (4J)");
    setText("islandSlotName", "📝 " + examWeek.label);
    setText(
      "islandSlotTime",
      "Du " + niceDate(examWeek.startDate) + " au " + niceDate(examWeek.endDate)
    );
  } else if (quickInfo && quickInfo.isRecentEnd) {
    const rs = curS[quickInfo.block[1]];
    setText("islandStatus", "Terminée : " + rs[0] + " · valide en 1 tap");
    setText("islandSlotLabel", "TRANSITION");
    setText("islandSlotName", rs[1] + " " + rs[0] + " terminée");
    setText("islandSlotTime", "Fin à " + fh(quickInfo.block[3]) + " · clique sur Valider");
  } else if (status.empty) {
    setText(
      "islandStatus",
      isLife() ? "Planning vierge · appui long = Scolaire" : "Aucun créneau · appui long = Libre"
    );
    setText("islandSlotLabel", "PLANNING");
    setText("islandSlotName", "Aucun créneau");
    setText(
      "islandSlotTime",
      isLife() ? "Clique sur la grille ou + pour planifier" : "Clique sur un jour pour ajouter un cours"
    );
  } else if (status.cur) {
    const cs = curS[status.cur[1]];
    setText("islandStatus", "En cours : " + cs[0] + " · reste " + dur(status.cur[3] - t));
    setText("islandSlotLabel", "EN COURS");
    setText("islandSlotName", cs[1] + " " + cs[0]);
    setText(
      "islandSlotTime",
      "Fin à " + fh(status.cur[3]) + " (encore " + dur(status.cur[3] - t) + ")"
    );
  } else if (status.nx) {
    const ns = curS[status.nx[1]];
    const dayPrefix = status.best >= 24 || status.nx[0] !== d ? days[status.nx[0] - 1] + " " : "";
    setText(
      "islandStatus",
      upcomingExam && upcomingExam.daysRemaining <= 7
        ? "J-" + upcomingExam.daysRemaining + " Devoirs · À suivre : " + ns[0]
        : "À suivre : " + ns[0] + " · dans " + dur(status.best)
    );
    setText("islandSlotLabel", "À SUIVRE");
    setText("islandSlotName", ns[1] + " " + ns[0]);
    setText("islandSlotTime", dayPrefix + fh(status.nx[2]) + " – " + fh(status.nx[3]));
  }

  const totalHours = curB.reduce((a, b) => a + (b[3] - b[2]), 0);
  const alertEl = $("islandAlert");
  const insight = getTopPriorityInsight();

  if (!isLife()) {
    const pendingHw = state.homework.filter((x) => x.status !== "done");
    const overdueHw = pendingHw.filter(homeworkIsOverdue);
    if (alertEl) {
      if (insight && insight.isOverload) {
        alertEl.hidden = false;
        alertEl.textContent = "Surcharge";
      } else if (holiday) {
        alertEl.hidden = false;
        alertEl.textContent = "Congés";
      } else if (examWeek) {
        alertEl.hidden = false;
        alertEl.textContent = "Compositions";
      } else if (overdueHw.length) {
        alertEl.hidden = false;
        alertEl.textContent = overdueHw.length + " retard";
      } else if (upcomingExam && upcomingExam.daysRemaining <= 14) {
        alertEl.hidden = false;
        alertEl.textContent = "J-" + upcomingExam.daysRemaining;
      } else if (pendingHw.length) {
        alertEl.hidden = false;
        alertEl.textContent = pendingHw.length + " devoir" + (pendingHw.length > 1 ? "s" : "");
      } else if (insight && insight.urgent) {
        alertEl.hidden = false;
        alertEl.textContent = "Alerte";
      } else {
        alertEl.hidden = true;
      }
    }

    setText("islandWeekLabel", "SEMAINE SCOLAIRE");
    setText(
      "islandWeekMain",
      holiday
        ? "En pause (Congés)"
        : examWeek
          ? "Compositions (Lun→Jeu)"
          : Math.round(totalHours * 10) / 10 + " h · " + curB.length + " créneaux"
    );
    setText(
      "islandWeekSub",
      upcomingExam
        ? "J-" + upcomingExam.daysRemaining + " avant " + upcomingExam.event.label
        : overdueHw.length
          ? overdueHw.length + " devoir(s) en retard !"
          : pendingHw.length
            ? pendingHw.length + " devoir(s) à faire"
            : "Tous les devoirs sont à jour"
    );
  } else {
    const prog = todayLifeProgress();
    if (alertEl) {
      if (insight && insight.isOverload) {
        alertEl.hidden = false;
        alertEl.textContent = "Surcharge";
      } else if (prog.total > 0 && !quickTargetBlock) {
        alertEl.hidden = false;
        alertEl.textContent = prog.done + "/" + prog.total;
      } else {
        alertEl.hidden = true;
      }
    }

    setText("islandWeekLabel", "SEMAINE LIBRE (7J)");
    setText(
      "islandWeekMain",
      prog.total
        ? prog.done + "/" + prog.total + " faits aujourd’hui"
        : Math.round(totalHours * 10) / 10 + " h planifiées"
    );
    setText(
      "islandWeekSub",
      state.lifeData.habits.length + " habitude(s) · " + curB.length + " créneau(x)"
    );
  }

  const box = $("islandInsightBox");
  if (box) {
    if (insight) {
      box.hidden = false;
      box.classList.toggle("overload", Boolean(insight.isOverload));
      setText("islandInsightLabel", insight.label);
      setText("islandInsightTitle", insight.title);
      setText("islandInsightBody", insight.body);
    } else {
      box.hidden = true;
    }
  }
}

export function triggerUniverseSwitch(): void {
  if (isSwitchingUniverse) return;
  isSwitchingUniverse = true;
  const target = isLife() ? "school" : "life";
  setText("glitchBadge", target === "life" ? "🌿" : "🎓");
  setText(
    "glitchTitle",
    target === "life" ? state.meta.lifeTitle.toUpperCase() : state.meta.schoolTitle.toUpperCase()
  );

  SoundEngine.switchUniverse(target);

  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    emit("universe:switch", target);
    isSwitchingUniverse = false;
    return;
  }

  const ov = $("glitchOverlay");
  if (!ov) {
    emit("universe:switch", target);
    isSwitchingUniverse = false;
    return;
  }
  ov.hidden = false;
  ov.classList.remove("active");
  void ov.offsetWidth;
  ov.classList.add("active");

  setTimeout(() => {
    emit("universe:switch", target);
  }, 220);
  setTimeout(() => {
    ov.classList.remove("active");
    ov.hidden = true;
    isSwitchingUniverse = false;
  }, 540);
}

export function setupIslandControls(): void {
  const island = $("island");
  if (!island) return;

  let holdTimer: number | null = null;
  let startX = 0;
  let startY = 0;
  let longPressed = false;
  let ignoreClickUntil = 0;

  const isInnerAction = (target: EventTarget | null) =>
    target instanceof Element &&
    Boolean(target.closest("#islandEditTitle, #islandOpenRecs, #islandQuickDone, #islandHoliday"));

  function clearHold(): void {
    if (holdTimer !== null) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    island?.classList.remove("pressing");
  }

  island.addEventListener("pointerdown", (e) => {
    if (e.button && e.button !== 0) return;
    if (isInnerAction(e.target)) return;
    clearHold();
    longPressed = false;
    startX = e.clientX;
    startY = e.clientY;
    island.classList.add("pressing");
    holdTimer = window.setTimeout(() => {
      holdTimer = null;
      longPressed = true;
      ignoreClickUntil = Date.now() + 400;
      island.classList.remove("pressing");
      triggerUniverseSwitch();
    }, 550);
  });

  island.addEventListener("pointermove", (e) => {
    if (holdTimer === null) return;
    if (Math.hypot(e.clientX - startX, e.clientY - startY) > 12) clearHold();
  });
  island.addEventListener("pointerup", clearHold);
  island.addEventListener("pointercancel", clearHold);
  island.addEventListener("pointerleave", clearHold);
  island.addEventListener("contextmenu", (e) => {
    if (holdTimer !== null || longPressed || Date.now() < ignoreClickUntil) e.preventDefault();
  });

  island.addEventListener("click", (e) => {
    if (isInnerAction(e.target)) return;
    if (longPressed || Date.now() < ignoreClickUntil) {
      longPressed = false;
      e.preventDefault();
      return;
    }
    setIslandExpanded(!isIslandExpanded);
  });

  island.addEventListener("keydown", (e) => {
    if (isInnerAction(e.target)) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setIslandExpanded(!isIslandExpanded);
    }
  });

  const quickBtn = $("islandQuickDone");
  if (quickBtn) {
    quickBtn.onclick = (e) => {
      e.stopPropagation();
      if (!quickTargetBlock) return;
      const todayStr = dateKey();
      const wasDone = isLifeBlockDone(todayStr, quickTargetBlock);
      toggleLifeBlockDone(todayStr, quickTargetBlock);
      if (!wasDone) SoundEngine.success("life");
      else SoundEngine.click("life");
      emit("life:changed");
    };
  }

  const editTitleBtn = $("islandEditTitle");
  if (editTitleBtn) {
    editTitleBtn.onclick = (e) => {
      e.stopPropagation();
      SoundEngine.click();
      const scIn = $<HTMLInputElement>("titleSchoolInput");
      const lfIn = $<HTMLInputElement>("titleLifeInput");
      if (scIn) scIn.value = state.meta.schoolTitle;
      if (lfIn) lfIn.value = state.meta.lifeTitle;
      $<HTMLDialogElement>("dTitle")?.showModal();
    };
  }

  const openRecsBtn = $("islandOpenRecs");
  if (openRecsBtn) {
    openRecsBtn.onclick = (e) => {
      e.stopPropagation();
      SoundEngine.click();
      setIslandExpanded(false, true);
      emit("navigate", { universe: "school", view: "recommend" });
    };
  }

  const titleCancel = $("titleCancel");
  if (titleCancel) {
    titleCancel.onclick = () => {
      SoundEngine.click();
      $<HTMLDialogElement>("dTitle")?.close();
    };
  }

  const titleForm = $<HTMLFormElement>("titleForm");
  if (titleForm) {
    titleForm.onsubmit = (e) => {
      e.preventDefault();
      const sc = $<HTMLInputElement>("titleSchoolInput")?.value.trim() || "";
      const lf = $<HTMLInputElement>("titleLifeInput")?.value.trim() || "";
      if (sc) state.meta.schoolTitle = sc;
      if (lf) state.meta.lifeTitle = lf;
      saveMeta();
      document.title = "My EDT · " + activeTitle();
      $<HTMLDialogElement>("dTitle")?.close();
      SoundEngine.success();
      renderIsland();
    };
  }
}
