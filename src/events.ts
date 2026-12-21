import { $, esc, niceDate, dateKey, pad } from "./utils";
import { state, getAcademicSubjects, subjectName, emit } from "./store";

export type ExamDayKey = "1" | "2" | "3" | "4";

export interface ExamSlot {
  subjectId: string;
  start: number;
  end: number;
}

export type ExamDaysMap = Record<ExamDayKey, ExamSlot[]>;

export interface HolidayEvent {
  id: string;
  type: "holiday";
  label: string;
  startDate: string;
  endDate: string;
}

export interface ExamWeekEvent {
  id: string;
  type: "exam_week";
  label: string;
  startDate: string;
  endDate: string;
  days: ExamDaysMap;
}

export interface QuizAlertEvent {
  id: string;
  type: "quiz_alert";
  subjectId: string;
  date: string;
  chapter?: string;
}

export type AppEvent = HolidayEvent | ExamWeekEvent | QuizAlertEvent;

export interface HolidayResumeInfo {
  resumeDate: string;
  daysRemaining: number;
}

export interface UpcomingExamInfo {
  event: ExamWeekEvent;
  daysRemaining: number;
}

export interface QuizAlertInfo {
  event: QuizAlertEvent;
  subjectId: string;
  daysRemaining: number;
}

const STORAGE_KEY = "edt-events-v1";
const EXAM_DAY_KEYS: readonly ExamDayKey[] = ["1", "2", "3", "4"];

let events: AppEvent[] = [];
let editEventId: string | null = null;
let draftExamDays: ExamDaysMap = { "1": [], "2": [], "3": [], "4": [] };

/* Couche d'abstraction asynchrone prête pour une future synchronisation locale/export */
export const eventStorage = {
  async loadAll(): Promise<AppEvent[]> {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed as AppEvent[]) : [];
    } catch {
      return [];
    }
  },
  async saveAll(list: AppEvent[]): Promise<boolean> {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
      return true;
    } catch {
      return false;
    }
  }
};

function parseYMD(str?: string | null): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str || "")) return null;
  const p = (str as string).split("-").map(Number);
  return new Date(p[0], p[1] - 1, p[2]);
}

function addDaysStr(str: string, delta: number): string {
  const d = parseYMD(str);
  if (!d) return str;
  d.setDate(d.getDate() + delta);
  return dateKey(d);
}

function diffDays(fromStr: string, toStr: string): number {
  const a = parseYMD(fromStr);
  const b = parseYMD(toStr);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

function snapToMondayStr(str: string): string {
  const d = parseYMD(str);
  if (!d) return str;
  const day = d.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + offset);
  return dateKey(d);
}

function normalizeExamDays(daysObj: unknown): ExamDaysMap {
  const out: ExamDaysMap = { "1": [], "2": [], "3": [], "4": [] };
  if (!daysObj || typeof daysObj !== "object") return out;
  const record = daysObj as Record<string, unknown>;
  EXAM_DAY_KEYS.forEach((k) => {
    const arr = Array.isArray(record[k]) ? (record[k] as unknown[]) : [];
    out[k] = arr
      .filter((x): x is { subjectId: string; start: number | string; end: number | string } => {
        if (!x || typeof x !== "object") return false;
        const item = x as Record<string, unknown>;
        return (
          typeof item.subjectId === "string" &&
          Number.isFinite(Number(item.start)) &&
          Number.isFinite(Number(item.end)) &&
          Number(item.end) > Number(item.start)
        );
      })
      .map((x) => ({
        subjectId: x.subjectId,
        start: Number(x.start),
        end: Number(x.end)
      }));
  });
  return out;
}

function eventSortDate(ev: AppEvent): string {
  return ev.type === "quiz_alert" ? ev.date : ev.startDate;
}

export function loadEvents(): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const arr: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) {
      events = [];
      return;
    }
    events = arr
      .filter((ev): ev is AppEvent => {
        if (!ev || typeof ev !== "object") return false;
        const rec = ev as Record<string, unknown>;
        return (
          typeof rec.id === "string" &&
          (rec.type === "holiday" || rec.type === "exam_week" || rec.type === "quiz_alert")
        );
      })
      .map((ev) => {
        if (ev.type === "exam_week") {
          const mon = snapToMondayStr(ev.startDate || dateKey());
          return {
            ...ev,
            startDate: mon,
            endDate: addDaysStr(mon, 3),
            days: normalizeExamDays(ev.days)
          };
        }
        return ev;
      });
  } catch {
    events = [];
  }
}

function persistEvents(): Promise<boolean> {
  return eventStorage.saveAll(events);
}

export function getEvents(): AppEvent[] {
  return events.slice();
}

export function getActiveHoliday(targetDate?: string): HolidayEvent | null {
  const d = targetDate || dateKey();
  return (
    events.find(
      (e): e is HolidayEvent =>
        e.type === "holiday" &&
        Boolean(e.startDate && e.endDate) &&
        e.startDate <= d &&
        d <= e.endDate
    ) || null
  );
}

export function getHolidayResumeInfo(
  holiday: HolidayEvent | null | undefined,
  fromDate?: string
): HolidayResumeInfo | null {
  if (!holiday || !holiday.endDate) return null;
  const ref = fromDate || dateKey();
  let resume = addDaysStr(holiday.endDate, 1);
  const rd = parseYMD(resume);
  if (rd && rd.getDay() === 0) resume = addDaysStr(resume, 1); // Saute le dimanche
  const days = Math.max(1, diffDays(ref, resume));
  return { resumeDate: resume, daysRemaining: days };
}

export function getActiveExamWeek(targetDate?: string): ExamWeekEvent | null {
  const d = targetDate || dateKey();
  return (
    events.find(
      (e): e is ExamWeekEvent =>
        e.type === "exam_week" &&
        Boolean(e.startDate && e.endDate) &&
        e.startDate <= d &&
        d <= e.endDate
    ) || null
  );
}

export function getUpcomingExamWeek(targetDate?: string): UpcomingExamInfo | null {
  const d = targetDate || dateKey();
  const future = events.filter(
    (e): e is ExamWeekEvent => e.type === "exam_week" && e.startDate > d
  );
  if (!future.length) return null;
  future.sort((a, b) => a.startDate.localeCompare(b.startDate));
  const next = future[0];
  return { event: next, daysRemaining: diffDays(d, next.startDate) };
}

export function getActiveQuizAlerts(targetDate?: string): QuizAlertInfo[] {
  const d = targetDate || dateKey();
  return events
    .filter((e): e is QuizAlertEvent => e.type === "quiz_alert" && Boolean(e.date) && e.date >= d)
    .map((e) => ({
      event: e,
      subjectId: e.subjectId,
      daysRemaining: diffDays(d, e.date)
    }))
    .sort((a, b) => a.daysRemaining - b.daysRemaining);
}

export function getQuizAlertForSubject(
  subjectId: string,
  targetDate?: string
): QuizAlertInfo | null {
  const alerts = getActiveQuizAlerts(targetDate);
  return (
    alerts.find((a) => {
      if (a.subjectId === subjectId) return true;
      if (subjectId === "tp" && !state.S.mel && a.subjectId === "mel") return true;
      return false;
    }) || null
  );
}

/* ---- Interface modale #dEvents ---- */
function t2str(x: number): string {
  const h = Math.floor(x);
  const m = Math.round((x - h) * 60);
  return pad(h) + ":" + pad(m);
}

function str2t(v: string): number {
  const p = String(v).split(":");
  return +p[0] + +p[1] / 60;
}

function renderExamDayBuilders(): void {
  const subjects = getAcademicSubjects();
  const box = $("evExamDays");
  if (!box) return;
  const dayLabels: Record<ExamDayKey, string> = {
    "1": "Lundi",
    "2": "Mardi",
    "3": "Mercredi",
    "4": "Jeudi"
  };
  const subOpts = subjects
    .map((s) => '<option value="' + esc(s.id) + '">' + esc(s.icon + " " + s.name) + "</option>")
    .join("");

  box.innerHTML = EXAM_DAY_KEYS.map((dk) => {
    const list = draftExamDays[dk];
    const itemsHtml = list.length
      ? list
          .map(
            (item, idx) =>
              "<div class='ev-exam-chip'><span>" +
              esc(subjectName(item.subjectId)) +
              " · " +
              t2str(item.start) +
              "–" +
              t2str(item.end) +
              "</span><button type='button' data-rm-exam='" +
              dk +
              ":" +
              idx +
              "' aria-label='Retirer'>✕</button></div>"
          )
          .join("")
      : "<small class='ev-muted'>Aucune épreuve ce jour</small>";

    return (
      "<div class='ev-exam-day'>" +
      "<div class='ev-exam-day-head'><strong>" +
      dayLabels[dk] +
      "</strong></div>" +
      "<div class='ev-exam-chips'>" +
      itemsHtml +
      "</div>" +
      "<div class='ev-exam-addrow'>" +
      "<select data-ex-sub='" +
      dk +
      "'>" +
      subOpts +
      "</select>" +
      "<input type='time' data-ex-s='" +
      dk +
      "' value='08:00'>" +
      "<input type='time' data-ex-e='" +
      dk +
      "' value='10:00'>" +
      "<button type='button' class='gh' data-add-exam='" +
      dk +
      "'>＋</button>" +
      "</div></div>"
    );
  }).join("");
}

function updateExamRangeHint(): void {
  const input = $<HTMLInputElement>("evExamStart");
  const hint = $("evExamRangeHint");
  if (!input || !hint || !input.value) return;
  const mon = snapToMondayStr(input.value);
  const thu = addDaysStr(mon, 3);
  hint.textContent =
    "Session de 4 jours : du Lundi " + niceDate(mon) + " au Jeudi " + niceDate(thu) + ".";
}

function syncEventTypeFields(): void {
  const typeSel = $<HTMLSelectElement>("evType");
  if (!typeSel) return;
  const type = typeSel.value;
  const hol = $("evHolidayFields");
  const ex = $("evExamFields");
  const qz = $("evQuizFields");
  if (hol) hol.hidden = type !== "holiday";
  if (ex) ex.hidden = type !== "exam_week";
  if (qz) qz.hidden = type !== "quiz_alert";
  if (type === "exam_week") updateExamRangeHint();
}

function renderEventsList(): void {
  const box = $("evList");
  if (!box) return;
  if (!events.length) {
    box.innerHTML =
      "<div class='grade-empty'>Aucun événement daté enregistré. Ajoute des congés, une semaine de devoirs ou une interro pressentie ci-dessus.</div>";
    return;
  }
  const sorted = events.slice().sort((a, b) => eventSortDate(a).localeCompare(eventSortDate(b)));
  box.innerHTML = sorted
    .map((ev) => {
      const badge =
        ev.type === "holiday"
          ? "🏖️ Congés"
          : ev.type === "exam_week"
            ? "📝 Devoirs 4j"
            : "⚡ Interro";
      const title =
        ev.type === "quiz_alert"
          ? subjectName(ev.subjectId) + (ev.chapter ? " — " + ev.chapter : "")
          : ev.label;
      const dates =
        ev.type === "quiz_alert"
          ? "Prévue le " + niceDate(ev.date)
          : "Du " + niceDate(ev.startDate) + " au " + niceDate(ev.endDate);
      return (
        "<div class='grade-row'><div><strong>" +
        esc(badge + " · " + title) +
        "</strong><small>" +
        esc(dates) +
        "</small></div><span></span><span><button type='button' data-edit-ev='" +
        esc(ev.id) +
        "' aria-label='Modifier'>✏️</button> <button type='button' data-del-ev='" +
        esc(ev.id) +
        "' aria-label='Supprimer'>🗑️</button></span></div>"
      );
    })
    .join("");
}

export function openEventsModal(evId?: string | null): void {
  const ev = evId ? events.find((x) => x.id === evId) || null : null;
  editEventId = ev ? ev.id : null;

  const form = $<HTMLFormElement>("evForm");
  const errEl = $("evError");
  const quizSub = $<HTMLSelectElement>("evQuizSub");
  const typeSel = $<HTMLSelectElement>("evType");
  const holLabel = $<HTMLInputElement>("evHolLabel");
  const holStart = $<HTMLInputElement>("evHolStart");
  const holEnd = $<HTMLInputElement>("evHolEnd");
  const examLabel = $<HTMLInputElement>("evExamLabel");
  const examStart = $<HTMLInputElement>("evExamStart");
  const quizDate = $<HTMLInputElement>("evQuizDate");
  const quizChapter = $<HTMLInputElement>("evQuizChapter");
  const submitBtn = $<HTMLButtonElement>("evSubmitBtn");
  const cancelEditBtn = $("evCancelEdit");
  const dlg = $<HTMLDialogElement>("dEvents");

  if (!form || !dlg) return;

  form.reset();
  if (errEl) errEl.textContent = "";

  const subjects = getAcademicSubjects();
  if (quizSub) {
    quizSub.innerHTML = subjects
      .map((s) => '<option value="' + esc(s.id) + '">' + esc(s.icon + " " + s.name) + "</option>")
      .join("");
  }

  const today = dateKey();
  if (typeSel) typeSel.value = ev ? ev.type : "holiday";
  if (holLabel) holLabel.value = ev && ev.type === "holiday" ? ev.label : "Congés";
  if (holStart) holStart.value = ev && ev.type === "holiday" ? ev.startDate : today;
  if (holEnd) holEnd.value = ev && ev.type === "holiday" ? ev.endDate : addDaysStr(today, 6);

  const mon = snapToMondayStr(ev && ev.type === "exam_week" ? ev.startDate : addDaysStr(today, 7));
  if (examLabel) {
    examLabel.value = ev && ev.type === "exam_week" ? ev.label : "Semaine de devoirs sur table";
  }
  if (examStart) examStart.value = mon;
  draftExamDays =
    ev && ev.type === "exam_week"
      ? normalizeExamDays(ev.days)
      : { "1": [], "2": [], "3": [], "4": [] };

  if (quizSub) {
    quizSub.value =
      ev && ev.type === "quiz_alert" ? ev.subjectId : subjects[0] ? subjects[0].id : "";
  }
  if (quizDate) quizDate.value = ev && ev.type === "quiz_alert" ? ev.date : addDaysStr(today, 1);
  if (quizChapter) quizChapter.value = ev && ev.type === "quiz_alert" ? ev.chapter || "" : "";

  if (submitBtn) submitBtn.textContent = ev ? "Mettre à jour" : "Ajouter l’événement";
  if (cancelEditBtn) cancelEditBtn.hidden = !ev;

  syncEventTypeFields();
  renderExamDayBuilders();
  renderEventsList();
  if (!dlg.open) dlg.showModal();
}

export function setupEventsControls(): void {
  const btn = $("evBtn");
  if (btn) btn.onclick = () => openEventsModal(null);

  const typeSel = $<HTMLSelectElement>("evType");
  if (typeSel) typeSel.onchange = syncEventTypeFields;

  const examStart = $<HTMLInputElement>("evExamStart");
  if (examStart) examStart.onchange = updateExamRangeHint;

  const closeBtn = $("evClose");
  if (closeBtn) closeBtn.onclick = () => $<HTMLDialogElement>("dEvents")?.close();

  const cancelEditBtn = $("evCancelEdit");
  if (cancelEditBtn) cancelEditBtn.onclick = () => openEventsModal(null);

  const examDaysBox = $("evExamDays");
  if (examDaysBox) {
    examDaysBox.onclick = (e) => {
      const target = e.target as HTMLElement | null;
      const errEl = $("evError");
      const addBtn = target?.closest<HTMLElement>("[data-add-exam]");
      if (addBtn) {
        const dk = addBtn.dataset.addExam as ExamDayKey | undefined;
        if (!dk || !(dk in draftExamDays)) return;
        const subEl = examDaysBox.querySelector<HTMLSelectElement>("[data-ex-sub='" + dk + "']");
        const sEl = examDaysBox.querySelector<HTMLInputElement>("[data-ex-s='" + dk + "']");
        const eEl = examDaysBox.querySelector<HTMLInputElement>("[data-ex-e='" + dk + "']");
        if (!subEl || !sEl || !eEl) return;

        const s = str2t(sEl.value);
        const end = str2t(eEl.value);
        if (Number.isNaN(s) || Number.isNaN(end) || end <= s) {
          if (errEl) errEl.textContent = "Heure de fin doit être après l’heure de début.";
          return;
        }
        if (errEl) errEl.textContent = "";
        draftExamDays[dk].push({ subjectId: subEl.value, start: s, end });
        renderExamDayBuilders();
        return;
      }

      const rmBtn = target?.closest<HTMLElement>("[data-rm-exam]");
      if (rmBtn?.dataset.rmExam) {
        const [dkRaw, idxRaw] = rmBtn.dataset.rmExam.split(":");
        const dk = dkRaw as ExamDayKey;
        if (dk in draftExamDays) {
          draftExamDays[dk].splice(Number(idxRaw), 1);
          renderExamDayBuilders();
        }
      }
    };
  }

  const form = $<HTMLFormElement>("evForm");
  if (form) {
    form.onsubmit = (e) => {
      e.preventDefault();
      const errEl = $("evError");
      const type = $<HTMLSelectElement>("evType")?.value;
      let item: AppEvent | null = null;

      if (type === "holiday") {
        const hl = $<HTMLInputElement>("evHolLabel")?.value.trim() || "Congés";
        const hs = $<HTMLInputElement>("evHolStart")?.value || "";
        const he = $<HTMLInputElement>("evHolEnd")?.value || "";
        if (!hs || !he || he < hs) {
          if (errEl) errEl.textContent = "Vérifie les dates de début et de fin.";
          return;
        }
        item = {
          id: editEventId || "ev-" + Date.now().toString(36),
          type: "holiday",
          label: hl,
          startDate: hs,
          endDate: he
        };
      } else if (type === "exam_week") {
        const el = $<HTMLInputElement>("evExamLabel")?.value.trim() || "Semaine de devoirs";
        const es = $<HTMLInputElement>("evExamStart")?.value || "";
        if (!es) {
          if (errEl) errEl.textContent = "Choisis une date pour la semaine de devoirs.";
          return;
        }
        const mon = snapToMondayStr(es);
        const thu = addDaysStr(mon, 3);
        const totalExams = EXAM_DAY_KEYS.reduce((a, k) => a + draftExamDays[k].length, 0);
        if (!totalExams) {
          if (errEl) errEl.textContent = "Ajoute au moins une épreuve sur Lundi → Jeudi.";
          return;
        }
        item = {
          id: editEventId || "ev-" + Date.now().toString(36),
          type: "exam_week",
          label: el,
          startDate: mon,
          endDate: thu,
          days: normalizeExamDays(draftExamDays)
        };
      } else {
        const qs = $<HTMLSelectElement>("evQuizSub")?.value || "";
        const qd = $<HTMLInputElement>("evQuizDate")?.value || "";
        const qc = $<HTMLInputElement>("evQuizChapter")?.value.trim() || "";
        if (!qs || !qd) {
          if (errEl) errEl.textContent = "Choisis la matière et la date estimée.";
          return;
        }
        item = {
          id: editEventId || "ev-" + Date.now().toString(36),
          type: "quiz_alert",
          subjectId: qs,
          date: qd,
          chapter: qc
        };
      }

      if (editEventId) {
        const idx = events.findIndex((x) => x.id === editEventId);
        if (idx >= 0) events[idx] = item;
        else events.push(item);
      } else {
        events.push(item);
      }
      void persistEvents();
      openEventsModal(null);
      emit("events:changed");
    };
  }

  const listBox = $("evList");
  if (listBox) {
    listBox.onclick = (e) => {
      const target = e.target as HTMLElement | null;
      const edBtn = target?.closest<HTMLElement>("[data-edit-ev]");
      if (edBtn?.dataset.editEv) {
        openEventsModal(edBtn.dataset.editEv);
        return;
      }
      const delBtn = target?.closest<HTMLElement>("[data-del-ev]");
      if (delBtn?.dataset.delEv && confirm("Supprimer cet événement daté ?")) {
        const id = delBtn.dataset.delEv;
        events = events.filter((x) => x.id !== id);
        void persistEvents();
        renderEventsList();
        emit("events:changed");
      }
    };
  }
}
