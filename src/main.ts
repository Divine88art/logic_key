import { $, esc, todayNum, reportAppError } from "./utils";
import {
  state,
  isLife,
  activeDays,
  activeTitle,
  saveMeta,
  loadMeta,
  loadSchedule,
  loadLifeData,
  loadHomework,
  loadGrades,
  syncGradeSubjects,
  toggleLifeBlockDone,
  on,
  emit,
  type AppView,
  type ReminderAlertPayload,
  type Universe
} from "./store";
import {
  setupInteractionGuards,
  setupInstallAndUpdateControls,
  registerAppServiceWorker
} from "./pwa";
import { SoundEngine } from "./audio";
import {
  startReminderWatcher,
  checkHomeworkReminders,
  updateReminderUI,
  type ReminderCallbacks
} from "./reminders";
import { setupNotifyPrefsControls } from "./notifyPrefs";
import { loadEvents, setupEventsControls } from "./events";
import { loadGuidelineState, renderGuideline } from "./guideline";
import {
  setupHolidayControls,
  maybeOpenHolidayGreeting,
  syncHolidayEnvironment
} from "./holiday";
import { setupPdfExportControls } from "./pdfExport";
import { renderIsland, setIslandExpanded, setupIslandControls } from "./island";
import {
  mobileQuery,
  setDisplayMode,
  renderSchedule,
  tick,
  openSlotModal,
  setupScheduleControls
} from "./schedule";
import {
  renderHomework,
  refreshHomeworkSubjectFilter,
  setupHomeworkControls
} from "./homework";
import { renderGrades, renderCoefficients, setupGradesControls } from "./grades";
import { renderLifeHabits, renderLifeStats, setupLifeControls } from "./life";
import { renderRecommendations, computeMentalLoad } from "./recommendations";
import { playSplashScreen, forceHideSplash } from "./splash";
import { ensureLegalConsent, needsLegalConsent, setupLegalControls } from "./legal";
import {
  maybeShowMajorKeynote,
  needsMajorKeynote,
  openKeynote,
  setupKeynoteControls
} from "./keynote";
import { setupDrawerControls, syncDrawerBadges } from "./drawer";
import { setupShockwaveRipple } from "./ripple";

function handleFatalError(msg: unknown): void {
  forceHideSplash();
  reportAppError(msg);
}

window.addEventListener("error", (ev) => {
  handleFatalError(ev && ev.message ? ev.message : "Erreur JavaScript");
});
window.addEventListener("unhandledrejection", (ev) => {
  const r: unknown = ev?.reason;
  handleFatalError(r instanceof Error ? r.message : r || "Erreur asynchrone");
});

let toastTimer: number | null = null;
let lastOverloaded = false;

function showAppToast(payload: ReminderAlertPayload): void {
  const toast = $("appToast");
  if (!toast || !payload) return;
  if (toastTimer !== null) clearTimeout(toastTimer);

  const isLifeEnd = payload.kind === "life_end" && Boolean(payload.lifeBlock) && Boolean(payload.dateStr);
  const actionLabel = isLifeEnd ? "✅ Fait" : "Voir";

  toast.innerHTML =
    "<div class='app-toast-copy'>" +
    "<small>" +
    esc(payload.label || "Rappel") +
    "</small>" +
    "<strong>" +
    esc(payload.title || "Notification") +
    "</strong>" +
    (payload.subject
      ? "<span>" +
        esc(payload.subject) +
        (payload.dueDate ? " · " + esc(payload.dueDate) : "") +
        "</span>"
      : "") +
    "</div>" +
    "<div class='app-toast-acts'>" +
    "<button type='button' id='toastActBtn' class='primary'>" +
    actionLabel +
    "</button>" +
    "<button type='button' id='toastClose' aria-label='Fermer'>✕</button>" +
    "</div>";
  toast.hidden = false;

  const actBtn = $("toastActBtn");
  if (actBtn) {
    actBtn.onclick = () => {
      toast.hidden = true;
      if (isLifeEnd && payload.dateStr && payload.lifeBlock) {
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
  }

  const closeBtn = $("toastClose");
  if (closeBtn) {
    closeBtn.onclick = () => {
      toast.hidden = true;
    };
  }
  SoundEngine.alert();
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
  }, 10000);
}

const reminderCallbacks: ReminderCallbacks = {
  onInAppAlert: showAppToast,
  onOpenHomework() {
    if (isLife()) applyUniverse("school", "homework");
    else showAppView("homework");
  }
};

function checkOverloadTransition(): void {
  const nowOver = computeMentalLoad().isOverloaded;
  if (nowOver && !lastOverloaded) SoundEngine.alert();
  lastOverloaded = nowOver;
}

function refreshRecommendationsAndGuideline(): void {
  renderGuideline();
  renderRecommendations();
}

function showAppView(view: AppView): void {
  state.currentView = view;
  const views: Record<AppView, string> = {
    schedule: "scheduleView",
    homework: "homeworkView",
    grades: "gradesView",
    recommend: "recommendView",
    lifeHabits: "lifeHabitsView",
    lifeStats: "lifeStatsView"
  };
  (Object.keys(views) as AppView[]).forEach((k) => {
    const el = $(views[k]);
    if (el) el.hidden = k !== view;
  });

  const navMap: Record<string, boolean> = {
    navSchedule: view === "schedule",
    navHomework: view === "homework",
    navGrades: view === "grades",
    navRecs: view === "recommend",
    navLifeSchedule: view === "schedule",
    navLifeHabits: view === "lifeHabits",
    navLifeStats: view === "lifeStats"
  };
  Object.keys(navMap).forEach((id) => {
    const btn = $(id);
    if (btn) btn.setAttribute("aria-pressed", navMap[id] ? "true" : "false");
  });

  if (view === "homework") {
    refreshHomeworkSubjectFilter();
    renderHomework();
  }
  if (view === "grades") renderGrades();
  if (view === "recommend") refreshRecommendationsAndGuideline();
  if (view === "lifeHabits") renderLifeHabits();
  if (view === "lifeStats") renderLifeStats();
}

function applyUniverse(target: Universe, initialView?: AppView): void {
  state.meta.universe = target === "life" ? "life" : "school";
  saveMeta();
  document.documentElement.dataset.universe = state.meta.universe;
  document.title = "My EDT · " + activeTitle();
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.setAttribute("content", isLife() ? "#10B981" : "#F5B301");

  document.querySelectorAll<HTMLButtonElement>(".appnav button[data-uni]").forEach((btn) => {
    btn.hidden = btn.dataset.uni !== state.meta.universe;
  });

  const t = todayNum();
  const maxD = activeDays().length;
  state.sel = t >= 1 && t <= maxD ? t : 1;

  setIslandExpanded(false, true);
  showAppView(initialView || "schedule");
  renderSchedule();
  if (isLife()) {
    renderLifeHabits();
    renderLifeStats();
  }
  syncHolidayEnvironment();
}

on("universe:switch", (target) => applyUniverse(target));
on("navigate", (payload) => {
  if (!payload) return;
  if (payload.universe && payload.universe !== state.meta.universe) {
    applyUniverse(payload.universe, payload.view);
  } else {
    setIslandExpanded(false, true);
    showAppView(payload.view);
  }
});
on("schedule:changed", () => {
  renderSchedule();
  refreshHomeworkSubjectFilter();
  if (isLife()) {
    renderLifeHabits();
    renderLifeStats();
  } else {
    renderHomework();
    syncGradeSubjects();
    renderGrades();
    const coefPanel = $("gradeCoefficients");
    if (coefPanel && !coefPanel.hidden) renderCoefficients();
    refreshRecommendationsAndGuideline();
  }
  renderIsland();
  checkOverloadTransition();
});
on("events:changed", () => {
  renderSchedule();
  refreshRecommendationsAndGuideline();
  renderIsland();
  checkOverloadTransition();
});
on("homework:changed", () => {
  renderHomework();
  renderSchedule();
  refreshRecommendationsAndGuideline();
  renderIsland();
  checkOverloadTransition();
  void checkHomeworkReminders(state.homework, reminderCallbacks);
});
on("grades:changed", () => {
  renderGrades();
  refreshRecommendationsAndGuideline();
  renderIsland();
});
on("life:changed", () => {
  renderLifeHabits();
  renderLifeStats();
  renderSchedule();
  refreshRecommendationsAndGuideline();
  renderIsland();
  checkOverloadTransition();
});
on("life:schedulePreset", (p) => {
  openSlotModal(-1, p.day, p.hour, p.catId);
});
on("tick", () => {
  renderIsland();
});
on("keynote:open", () => {
  void openKeynote();
});
on("reminder:alert", showAppToast);
on("pwa:changed", syncDrawerBadges);
on("notifyPrefs:changed", () => {
  void checkHomeworkReminders(state.homework, reminderCallbacks);
});

function setupAudioInteractions(): void {
  document.addEventListener("click", (e) => {
    const target = e.target as Element | null;
    const btn = target?.closest(
      ".appnav button, #tabs button, .hwfilters button, .hwadd, .grade-btn, .pwa-btn, .link-btn, [data-legal-tab], [data-open-notify-prefs], .drw-item:not([data-proxy-btn])"
    );
    if (btn) SoundEngine.click();
  });
  document.addEventListener("change", (e) => {
    const target = e.target as HTMLInputElement | null;
    if (target?.classList?.contains("hwcheck") && !target.hasAttribute("data-gl-done")) {
      if (target.checked) SoundEngine.success();
      else SoundEngine.click();
    }
  });
  const tl = $("tl");
  if (tl) {
    tl.addEventListener(
      "click",
      (e) => {
        const target = e.target as Element | null;
        const lifeBtn = target?.closest(".life-done-btn");
        if (lifeBtn) {
          if (!lifeBtn.classList.contains("checked")) SoundEngine.success("life");
          else SoundEngine.click("life");
        }
      },
      true
    );
  }
}

setupInteractionGuards();
try {
  loadMeta();
} catch (e) {
  handleFatalError(e instanceof Error ? e.message : e);
}
try {
  loadSchedule();
} catch (e) {
  handleFatalError(e instanceof Error ? e.message : e);
}
try {
  loadLifeData();
} catch (e) {
  handleFatalError(e instanceof Error ? e.message : e);
}
try {
  loadHomework();
} catch (e) {
  handleFatalError(e instanceof Error ? e.message : e);
}
try {
  loadGrades();
} catch (e) {
  handleFatalError(e instanceof Error ? e.message : e);
}
try {
  loadEvents();
} catch (e) {
  handleFatalError(e instanceof Error ? e.message : e);
}
try {
  loadGuidelineState();
} catch (e) {
  handleFatalError(e instanceof Error ? e.message : e);
}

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

const navBindings: Array<[string, AppView]> = [
  ["navSchedule", "schedule"],
  ["navHomework", "homework"],
  ["navGrades", "grades"],
  ["navRecs", "recommend"],
  ["navLifeSchedule", "schedule"],
  ["navLifeHabits", "lifeHabits"],
  ["navLifeStats", "lifeStats"]
];
navBindings.forEach(([id, view]) => {
  const btn = $(id);
  if (btn) btn.onclick = () => showAppView(view);
});

try {
  refreshHomeworkSubjectFilter();
} catch (e) {
  handleFatalError(e instanceof Error ? e.message : e);
}
try {
  applyUniverse(state.meta.universe);
} catch (e) {
  handleFatalError(e instanceof Error ? e.message : e);
}
try {
  renderHomework();
} catch (e) {
  handleFatalError(e instanceof Error ? e.message : e);
}
try {
  setDisplayMode(mobileQuery);
} catch (e) {
  handleFatalError(e instanceof Error ? e.message : e);
}
lastOverloaded = computeMentalLoad().isOverloaded;

window.setInterval(() => {
  try {
    tick();
  } catch (e) {
    reportAppError(e instanceof Error ? e.message : e);
  }
}, 30000);

void registerAppServiceWorker().then(() => {
  startReminderWatcher(() => state.homework, reminderCallbacks);
});
window.addEventListener("online", () => {
  void registerAppServiceWorker().then(() => {
    updateReminderUI();
    void checkHomeworkReminders(state.homework, reminderCallbacks);
  });
});

const willShowOverlay = needsLegalConsent() || needsMajorKeynote();
playSplashScreen({ canMorphToIsland: !willShowOverlay })
  .then(() => ensureLegalConsent())
  .then(() => maybeShowMajorKeynote())
  .then(() => {
    maybeOpenHolidayGreeting();
  })
  .catch((e: unknown) => {
    handleFatalError(e instanceof Error ? e.message : e);
  });
