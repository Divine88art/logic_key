import { $ } from "./utils";
import { emit, type NotifyPrefs } from "./store";
import { SoundEngine } from "./audio";

const PREFS_KEY = "edt-notify-prefs-v1";

export const DEFAULT_NOTIFY_PREFS: NotifyPrefs = {
  hw_eve_18h: true,
  hw_day_7h: true,
  course_30m: false,
  course_15m: true,
  course_5m: false,
  course_end: false,
  event_quiz: true,
  event_exam: true,
  life_end: true,
  life_habits_20h: false
};

const PREF_KEYS = Object.keys(DEFAULT_NOTIFY_PREFS) as Array<keyof NotifyPrefs>;

export function getNotifyPrefs(): NotifyPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    const valid =
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Partial<NotifyPrefs>)
        : {};
    return { ...DEFAULT_NOTIFY_PREFS, ...valid };
  } catch {
    return { ...DEFAULT_NOTIFY_PREFS };
  }
}

export function saveNotifyPrefs(next: NotifyPrefs): boolean {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function openNotifyPrefsModal(): void {
  const prefs = getNotifyPrefs();
  PREF_KEYS.forEach((k) => {
    const chk = $<HTMLInputElement>("np_" + k);
    if (chk) chk.checked = Boolean(prefs[k]);
  });
  const dlg = $<HTMLDialogElement>("dNotifyPrefs");
  if (dlg && !dlg.open) dlg.showModal();
}

export function setupNotifyPrefsControls(): void {
  document.addEventListener("click", (e) => {
    const target = e.target as Element | null;
    if (target?.closest("[data-open-notify-prefs]")) {
      SoundEngine.click();
      openNotifyPrefsModal();
    }
  });

  const cancelBtn = $("npCancel");
  if (cancelBtn) {
    cancelBtn.onclick = () => {
      SoundEngine.click();
      $<HTMLDialogElement>("dNotifyPrefs")?.close();
    };
  }

  const form = $<HTMLFormElement>("notifyPrefsForm");
  if (form) {
    form.onsubmit = (e) => {
      e.preventDefault();
      const next: NotifyPrefs = { ...DEFAULT_NOTIFY_PREFS };
      PREF_KEYS.forEach((k) => {
        const chk = $<HTMLInputElement>("np_" + k);
        next[k] = chk ? Boolean(chk.checked) : DEFAULT_NOTIFY_PREFS[k];
      });
      saveNotifyPrefs(next);
      $<HTMLDialogElement>("dNotifyPrefs")?.close();
      SoundEngine.success();
      emit("notifyPrefs:changed", next);
    };
  }
}
