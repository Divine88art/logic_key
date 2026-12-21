import { $, fh, dateKey, todayNum, niceDate } from "./utils";
import {
  state,
  subjectLabel,
  subjectName,
  isLifeBlockDone,
  isLifeHabitDone,
  type HomeworkItem,
  type NotifyPrefs,
  type ReminderAlertPayload
} from "./store";
import { getNotifyPrefs } from "./notifyPrefs";
import {
  getActiveHoliday,
  getActiveExamWeek,
  getUpcomingExamWeek,
  getActiveQuizAlerts
} from "./events";

export type ReminderSwState = "checking" | "ready" | "failed";

export interface NormalizedHomework {
  id: string;
  title: string;
  subject: string;
  dueDate: string;
  completed: boolean;
}

export interface DueReminderWindow {
  type: "eve_18h" | "day_7h";
  label: string;
}

export interface ReminderCallbacks {
  onInAppAlert?: (payload: ReminderAlertPayload) => void;
  onOpenHomework?: () => void;
}

interface ReminderSettings {
  enabled?: boolean;
}

type ExtendedNotificationOptions = NotificationOptions & {
  renotify?: boolean;
};

const STORAGE_KEY = "edt-notified-keys-v1";
const SETTINGS_KEY = "edt-homework-reminders-v1";
const inFlightKeys = new Set<string>();
let swReadyReg: ServiceWorkerRegistration | null = null;
let swState: ReminderSwState = "checking";
let swError = "";

export const reminderStorage = {
  async hasNotified(key: string): Promise<boolean> {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const list: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) && list.indexOf(key) !== -1;
    } catch {
      return false;
    }
  },
  async markNotified(key: string, meta?: Record<string, unknown>): Promise<void> {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      let list: string[] = Array.isArray(parsed)
        ? parsed.filter((x): x is string => typeof x === "string")
        : [];
      if (list.indexOf(key) === -1) {
        list.push(key);
        if (list.length > 600) list = list.slice(list.length - 600);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
      }
    } catch {
      // Stockage indisponible
    }
    void meta;
  }
};

function readSettings(): ReminderSettings {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as ReminderSettings)
      : {};
  } catch {
    return {};
  }
}

function saveSettings(val: ReminderSettings): boolean {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(val));
    return true;
  } catch {
    return false;
  }
}

function formatLocalDate(date?: Date): string {
  const d = date || new Date();
  return (
    d.getFullYear() +
    "-" +
    String(d.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(d.getDate()).padStart(2, "0")
  );
}

function addDays(dateStr: string, deltaDays: number): string {
  const p = dateStr.split("-").map(Number);
  return formatLocalDate(new Date(p[0], p[1] - 1, p[2] + deltaDays));
}

export function normalizeHomework(
  item: HomeworkItem | (Partial<HomeworkItem> & Record<string, unknown>)
): NormalizedHomework {
  const rec = item as Record<string, unknown>;
  const subj =
    typeof rec.subject === "string"
      ? rec.subject
      : typeof rec.matiere === "string"
        ? rec.matiere
        : typeof item.subjectId === "string" && item.subjectId
          ? subjectLabel(item.subjectId)
          : "";
  const idRaw = item.id ?? rec.uid ?? "";
  const titleRaw = item.title ?? rec.titre ?? rec.name ?? "Devoir";
  const dueRaw = item.dueDate ?? rec.dateLimite ?? rec.deadline ?? "";
  return {
    id: String(idRaw),
    title: String(titleRaw),
    subject: subj,
    dueDate: String(dueRaw).slice(0, 10),
    completed: item.status === "done" || Boolean(rec.completed || rec.done || rec.termine)
  };
}

export function getDueReminderWindow(
  dueDateStr: string,
  now?: Date,
  prefs?: NotifyPrefs
): DueReminderWindow | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDateStr)) return null;
  const p = prefs || getNotifyPrefs();
  const ref = now || new Date();
  const todayStr = formatLocalDate(ref);
  const tomorrowStr = addDays(todayStr, 1);
  const hour = ref.getHours();

  if (p.hw_eve_18h && dueDateStr === tomorrowStr && hour >= 18) {
    return { type: "eve_18h", label: "Demain · Rappel de 18 h" };
  }
  if (p.hw_day_7h && dueDateStr === todayStr && hour >= 7) {
    return { type: "day_7h", label: "Aujourd’hui · Rappel de 7 h" };
  }
  return null;
}

function reminderApiProblem(): string {
  if (!window.isSecureContext) return "Les notifications nécessitent HTTPS (ou localhost).";
  if (!("Notification" in window)) return "Ce navigateur ne prend pas en charge les notifications.";
  if (!("serviceWorker" in navigator)) {
    return "Le service worker n’est pas disponible dans ce navigateur.";
  }
  return "";
}

function setReminderStatusText(msg: string): void {
  const el = $("reminderStatus");
  if (el) el.textContent = msg;
}

export function setReminderSwStatus(
  nextState: ReminderSwState,
  reg?: ServiceWorkerRegistration | null,
  errMsg?: string
): void {
  swState = nextState;
  swReadyReg = reg || null;
  swError = errMsg || "";
  updateReminderUI();
}

export function updateReminderUI(): void {
  const unsupported = reminderApiProblem();
  const settings = readSettings();
  const permission = "Notification" in window ? Notification.permission : "unsupported";
  const enabled = settings.enabled === true && permission === "granted";
  const enable = $<HTMLButtonElement>("reminderEnable");
  const test = $<HTMLButtonElement>("reminderTest");
  if (!enable || !test) return;

  enable.disabled = Boolean(unsupported) || permission === "denied";
  test.disabled = Boolean(unsupported) || !enabled || swState !== "ready";

  if (unsupported) setReminderStatusText(unsupported);
  else if (permission === "denied") {
    setReminderStatusText(
      "Notifications bloquées par le navigateur. Autorise-les dans les réglages du site, puis recharge l’application."
    );
  } else if (swState === "checking") {
    setReminderStatusText(
      "Préparation du service de notifications… Tu peux déjà consulter tes devoirs."
    );
  } else if (swState === "failed") {
    setReminderStatusText(
      "Service de notifications indisponible : " +
        (swError || "le service worker n'a pas démarré") +
        ". Les alertes dans l’application restent actives."
    );
  } else if (enabled) {
    setReminderStatusText(
      "Notifications activées selon tes préférences (devoirs, cours, événements et habitudes)."
    );
  } else if (permission === "granted") {
    setReminderStatusText("Autorisation accordée, mais les rappels ne sont pas activés.");
  } else {
    setReminderStatusText(
      "Notifications système désactivées. Active-les ou règle tes alertes via « Préférences »."
    );
  }

  enable.textContent = enabled ? "Notifications activées" : "Activer les notifications";
}

async function showSystemNotification(
  title: string,
  body: string,
  tag?: string,
  onClick?: () => void
): Promise<void> {
  const settings = readSettings();
  if (!settings.enabled || !("Notification" in window) || Notification.permission !== "granted") {
    return;
  }

  try {
    const reg =
      swReadyReg ||
      (navigator.serviceWorker && typeof navigator.serviceWorker.getRegistration === "function"
        ? await navigator.serviceWorker.getRegistration("./")
        : undefined);
    if (reg && typeof reg.showNotification === "function") {
      const options: ExtendedNotificationOptions = {
        body,
        icon: "./icons/icon-192.png",
        badge: "./icons/icon-192.png",
        tag: tag || title,
        renotify: false,
        data: { url: "./" }
      };
      await reg.showNotification(title, options);
      return;
    }
  } catch {
    // Repli sur l'API Notification directe
  }

  try {
    const notif = new Notification(title, { body, tag: tag || title });
    notif.onclick = () => {
      window.focus();
      if (typeof onClick === "function") onClick();
      notif.close();
    };
  } catch {
    // Ignoré si le navigateur bloque la notification
  }
}

export async function enableHomeworkReminders(callbacks?: ReminderCallbacks): Promise<void> {
  const unsupported = reminderApiProblem();
  if (unsupported) {
    setReminderStatusText(unsupported);
    return;
  }
  if (Notification.permission === "denied") {
    updateReminderUI();
    return;
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      setReminderStatusText("Autorisation non accordée : aucun rappel système ne sera envoyé.");
      updateReminderUI();
      return;
    }
    const settings = readSettings();
    settings.enabled = true;
    if (!saveSettings(settings)) {
      setReminderStatusText("Impossible d’enregistrer ce réglage sur l’appareil.");
      return;
    }
    updateReminderUI();
    await showSystemNotification(
      "My EDT · Notifications activées",
      "Tes alertes actives suivront désormais tes préférences.",
      "edt-reminders-enabled"
    );
    await checkHomeworkReminders(state.homework, callbacks);
  } catch {
    setReminderStatusText("Le navigateur n’a pas pu demander l’autorisation.");
  }
}

export async function testHomeworkReminder(): Promise<void> {
  if (reminderApiProblem()) {
    updateReminderUI();
    return;
  }
  if (Notification.permission !== "granted") {
    setReminderStatusText("Active d’abord les notifications.");
    return;
  }
  try {
    await showSystemNotification(
      "My EDT · Notification test",
      "Si tu vois ce message, les notifications fonctionnent sur cet appareil.",
      "edt-test-" + Date.now()
    );
    setReminderStatusText("Notification test envoyée. Vérifie les notifications de ton appareil.");
  } catch {
    setReminderStatusText("Échec de la notification test.");
  }
}

async function dispatchAlert(
  key: string,
  meta: Record<string, unknown>,
  payload: ReminderAlertPayload,
  headline: string,
  body: string,
  opts: ReminderCallbacks
): Promise<boolean> {
  if (inFlightKeys.has(key)) return false;
  /* Réservation synchrone AVANT tout await (anti-doublon concurrent) */
  inFlightKeys.add(key);
  try {
    const alreadyDone = await reminderStorage.hasNotified(key);
    if (alreadyDone) return false;

    await reminderStorage.markNotified(key, meta);
    if (typeof opts.onInAppAlert === "function") opts.onInAppAlert(payload);
    try {
      await showSystemNotification(headline, body, key, opts.onOpenHomework);
    } catch {
      // Alerte système bloquée : l'alerte in-app reste affichée et la clé reste marquée
    }
    return true;
  } finally {
    inFlightKeys.delete(key);
  }
}

export async function checkHomeworkReminders(
  homeworks: HomeworkItem[],
  callbacks?: ReminderCallbacks
): Promise<ReminderAlertPayload[]> {
  const opts: ReminderCallbacks = callbacks || {};
  const prefs = getNotifyPrefs();
  const now = new Date();
  const todayStr = dateKey(now);
  const td = todayNum();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const triggered: ReminderAlertPayload[] = [];

  /* 1. Devoirs (veille 18h & jour J 7h avec rattrapage) */
  if (Array.isArray(homeworks) && homeworks.length) {
    for (const item of homeworks) {
      const hw = normalizeHomework(item);
      if (!hw.id || !hw.dueDate || hw.completed) continue;
      const win = getDueReminderWindow(hw.dueDate, now, prefs);
      if (!win) continue;

      const key = hw.id + "__" + win.type + "__" + hw.dueDate;
      const payload: ReminderAlertPayload = {
        kind: "homework",
        id: hw.id,
        title: hw.title,
        subject: hw.subject,
        dueDate: hw.dueDate,
        windowType: win.type,
        label: win.label
      };
      const headline = hw.subject
        ? "My EDT · " + hw.subject + " (" + win.label + ")"
        : "My EDT · " + win.label;
      if (
        await dispatchAlert(
          key,
          { type: win.type },
          payload,
          headline,
          hw.title + " — Échéance : " + niceDate(hw.dueDate),
          opts
        )
      ) {
        triggered.push(payload);
      }
    }
  }

  /* 2. Cours (pré-alertes -30m, -15m, -5m et fin de cours, désactivées en congés/examens) */
  const holiday = getActiveHoliday(todayStr);
  const examWeek = getActiveExamWeek(todayStr);
  if (
    !holiday &&
    !examWeek &&
    (prefs.course_30m || prefs.course_15m || prefs.course_5m || prefs.course_end)
  ) {
    for (const b of state.B) {
      if (b[0] !== td || b[1] === "free" || !state.S[b[1]]) continue;
      const sName = state.S[b[1]][1] + " " + state.S[b[1]][0];
      const startMin = Math.round(b[2] * 60);
      const endMin = Math.round(b[3] * 60);
      const diffToStart = startMin - nowMin;
      const diffFromEnd = nowMin - endMin;
      let milestone: { k: string; lbl: string; body: string } | null = null;

      if (prefs.course_30m && diffToStart <= 30 && diffToStart > 15) {
        milestone = {
          k: "30m",
          lbl: "Dans " + diffToStart + " min",
          body: "Début à " + fh(b[2])
        };
      } else if (prefs.course_15m && diffToStart <= 15 && diffToStart > 5) {
        milestone = {
          k: "15m",
          lbl: "Dans " + diffToStart + " min",
          body: "Prépare tes affaires · " + fh(b[2])
        };
      } else if (prefs.course_5m && diffToStart <= 5 && diffToStart > 0) {
        milestone = {
          k: "5m",
          lbl: "Imminent (" + diffToStart + " min)",
          body: "Le cours commence à " + fh(b[2])
        };
      } else if (prefs.course_end && diffFromEnd >= 0 && diffFromEnd <= 20) {
        milestone = {
          k: "end",
          lbl: "Fin de cours",
          body: sName + " terminé (" + fh(b[3]) + ")"
        };
      }

      if (milestone) {
        const cKey =
          "course__" +
          todayStr +
          "__" +
          b[0] +
          "_" +
          b[1] +
          "_" +
          b[2] +
          "_" +
          b[3] +
          "__" +
          milestone.k;
        const cPayload: ReminderAlertPayload = {
          kind: "course",
          title: sName,
          label: "Cours · " + milestone.lbl,
          subject: milestone.body,
          dueDate: fh(b[2]) + "–" + fh(b[3])
        };
        await dispatchAlert(
          cKey,
          { type: "course_" + milestone.k },
          cPayload,
          "My EDT · " + milestone.lbl,
          sName + " (" + milestone.body + ")",
          opts
        );
      }
    }
  }

  /* 3. Événements (Interros pressenties & Semaine de devoirs 4j) */
  if (prefs.event_quiz) {
    const quizzes = getActiveQuizAlerts(todayStr);
    for (const qa of quizzes) {
      if (qa.daysRemaining > 1 || (qa.daysRemaining === 0 && now.getHours() < 7)) continue;
      const qType = qa.daysRemaining === 0 ? "day" : "eve";
      const qKey = "quiz__" + qa.event.id + "__" + qType + "__" + qa.event.date;
      const qName = subjectName(qa.subjectId);
      const qLbl =
        qa.daysRemaining === 0 ? "Interro aujourd’hui" : "Interro pressentie demain";
      const qPayload: ReminderAlertPayload = {
        kind: "event",
        title: qName,
        label: "⚡ " + qLbl,
        subject: qa.event.chapter || "Révision rapide conseillée",
        dueDate: niceDate(qa.event.date)
      };
      await dispatchAlert(
        qKey,
        { type: "quiz" },
        qPayload,
        "My EDT · " + qLbl,
        qName + (qa.event.chapter ? " (" + qa.event.chapter + ")" : ""),
        opts
      );
    }
  }

  if (prefs.event_exam) {
    const upEx = getUpcomingExamWeek(todayStr);
    if (upEx && (upEx.daysRemaining === 3 || upEx.daysRemaining === 1)) {
      const exKey =
        "exam__" + upEx.event.id + "__J" + upEx.daysRemaining + "__" + upEx.event.startDate;
      const exLbl =
        upEx.daysRemaining === 1 ? "Compositions demain !" : "Compositions dans 3 jours";
      const exPayload: ReminderAlertPayload = {
        kind: "event",
        title: upEx.event.label,
        label: "📝 " + exLbl,
        subject: "Vérifie ta Guideline dans Recommandations",
        dueDate: niceDate(upEx.event.startDate)
      };
      await dispatchAlert(
        exKey,
        { type: "exam" },
        exPayload,
        "My EDT · " + exLbl,
        upEx.event.label + " dès le " + niceDate(upEx.event.startDate),
        opts
      );
    }
  }

  /* 4. Univers 2 : Fin d'activité planifiée (transition 1 clic) & Bilan du soir 20h */
  if (prefs.life_end) {
    for (const lb of state.lifeData.B) {
      if (lb[0] !== td || !state.lifeData.S[lb[1]]) continue;
      if (isLifeBlockDone(todayStr, lb)) continue;
      const lbEndMin = Math.round(lb[3] * 60);
      const lbDiffEnd = nowMin - lbEndMin;
      if (lbDiffEnd >= 0 && lbDiffEnd <= 60) {
        const lName = state.lifeData.S[lb[1]][1] + " " + state.lifeData.S[lb[1]][0];
        const lKey =
          "lifeend__" + todayStr + "__" + lb[0] + "_" + lb[1] + "_" + lb[2] + "_" + lb[3];
        const lPayload: ReminderAlertPayload = {
          kind: "life_end",
          lifeBlock: lb,
          dateStr: todayStr,
          title: "Activité terminée : " + lName,
          label: "⏱️ Libre & Habitudes",
          subject: "Fin à " + fh(lb[3]) + " · Valider comme faite ?",
          dueDate: ""
        };
        await dispatchAlert(
          lKey,
          { type: "life_end" },
          lPayload,
          "My EDT · Fin d’activité",
          lName + " vient de se terminer. Marquer comme faite ?",
          opts
        );
      }
    }
  }

  if (prefs.life_habits_20h && now.getHours() >= 20 && state.lifeData.habits.length > 0) {
    const remHabits = state.lifeData.habits.filter((h) => !isLifeHabitDone(todayStr, h.id)).length;
    if (remHabits > 0) {
      const hKey = "lifehabits__" + todayStr + "__20h";
      const hPayload: ReminderAlertPayload = {
        kind: "life_habits",
        title: remHabits + " habitude(s) restante(s) ce soir",
        label: "🌿 Rappel du soir",
        subject: "Fais un rapide point avant de dormir",
        dueDate: ""
      };
      await dispatchAlert(
        hKey,
        { type: "life_habits" },
        hPayload,
        "My EDT · Habitudes du soir",
        "Il te reste " + remHabits + " habitude(s) à cocher aujourd’hui.",
        opts
      );
    }
  }

  return triggered;
}

export function startReminderWatcher(
  getHomeworks: () => HomeworkItem[],
  callbacks?: ReminderCallbacks
): () => void {
  const run = () => checkHomeworkReminders(getHomeworks(), callbacks);
  void run();

  const onVisibility = () => {
    if (document.visibilityState === "visible") void run();
  };
  const onFocus = () => {
    void run();
  };

  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("focus", onFocus);
  const timerId = window.setInterval(() => {
    void run();
  }, 60000);

  return () => {
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("focus", onFocus);
    window.clearInterval(timerId);
  };
}
