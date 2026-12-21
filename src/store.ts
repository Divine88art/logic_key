import { clone, localDateTime, todayNum, dateKey, fh } from "./utils";

/* ---- Types du domaine ---- */
export type Universe = "school" | "life";

export type AppView =
  | "schedule"
  | "homework"
  | "grades"
  | "recommend"
  | "lifeHabits"
  | "lifeStats";

export type SubjectTuple = [
  name: string,
  icon: string,
  color: string,
  fg: string,
  anim: string
];

export type SubjectMap = Record<string, SubjectTuple>;

export type ScheduleBlock = [day: number, subjectId: string, start: number, end: number];

export interface MetaState {
  universe: Universe;
  schoolTitle: string;
  lifeTitle: string;
}

export interface LifePreset {
  id: string;
  name: string;
  icon: string;
  color: string;
  anim: string;
}

export interface LifeHabit {
  id: string;
  name: string;
  icon: string;
  color: string;
}

export interface LifeDayLog {
  blocks?: Record<string, boolean>;
  habits?: Record<string, boolean>;
}

export interface LifeData {
  S: SubjectMap;
  B: ScheduleBlock[];
  habits: LifeHabit[];
  logs: Record<string, LifeDayLog>;
}

export interface AcademicSubject {
  id: string;
  name: string;
  icon: string;
  color: string;
}

export type HomeworkPriority = "high" | "medium" | "low";
export type HomeworkStatus = "pending" | "done";

export interface HomeworkItem {
  id: string;
  subjectId: string;
  title: string;
  dueDate: string;
  dueTime?: string;
  priority?: HomeworkPriority;
  status: HomeworkStatus;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type GradeType = "interro" | "devoir1" | "devoir2";
export type Semester = 1 | 2;

export interface GradeItem {
  id: string;
  semester: Semester;
  subjectId: string;
  type: GradeType;
  value: number;
  title: string;
  date?: string;
}

export interface GradeSubject {
  id: string;
  name: string;
  coef: number;
  active: boolean;
}

export interface AppState {
  meta: MetaState;
  S: SubjectMap;
  B: ScheduleBlock[];
  lifeData: LifeData;
  homework: HomeworkItem[];
  grades: GradeItem[];
  gradeCoefficients: Record<string, number>;
  gradeSubjects: GradeSubject[];
  activeSemester: Semester;
  sel: number;
  currentView: AppView;
}

export interface SlotStatus {
  cur: ScheduleBlock | null;
  nx: ScheduleBlock | null;
  best: number;
  empty: boolean;
  dayNames?: string[];
}

export interface NextClassInfo {
  delta: number;
  b: ScheduleBlock;
  ongoing: boolean;
}

export interface LifeProgress {
  done: number;
  total: number;
  blocks: ScheduleBlock[];
}

export interface ReminderAlertPayload {
  kind?: string;
  id?: string;
  title?: string;
  subject?: string;
  dueDate?: string;
  windowType?: string;
  label?: string;
  lifeBlock?: ScheduleBlock;
  dateStr?: string;
}

export interface NotifyPrefs {
  hw_eve_18h: boolean;
  hw_day_7h: boolean;
  course_30m: boolean;
  course_15m: boolean;
  course_5m: boolean;
  course_end: boolean;
  event_quiz: boolean;
  event_exam: boolean;
  life_end: boolean;
  life_habits_20h: boolean;
}

export interface AppEventMap {
  "universe:switch": Universe;
  navigate: { universe?: Universe; view: AppView };
  "schedule:changed": void;
  "events:changed": void;
  "homework:changed": void;
  "grades:changed": void;
  "life:changed": void;
  "life:schedulePreset": { day: number; hour: number; catId: string | null };
  tick: void;
  "keynote:open": void;
  "reminder:alert": ReminderAlertPayload;
  "pwa:changed": void;
  "notifyPrefs:changed": NotifyPrefs;
}

/* ---- Bus d'événements léger et typé ---- */
type GenericListener = (data: unknown) => void;
const listeners: Record<string, GenericListener[] | undefined> = {};

export function on<K extends keyof AppEventMap>(
  ev: K,
  fn: (data: AppEventMap[K]) => void
): void {
  let list = listeners[ev];
  if (!list) {
    list = [];
    listeners[ev] = list;
  }
  list.push(fn as GenericListener);
}

export function emit<K extends keyof AppEventMap>(
  ev: K,
  ...args: AppEventMap[K] extends void ? [] : [data: AppEventMap[K]]
): void {
  const list = listeners[ev];
  if (!list) return;
  const data: unknown = args[0];
  list.forEach((fn) => {
    fn(data);
  });
}

/* ---- Helpers de validation ---- */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/* ---- Constantes & données par défaut ---- */
export const DEF_S: SubjectMap = {
  elec: ["Électrotechnique", "⚡", "#F5B301", "#3a2a00", "pulse"],
  philo: ["Philosophie", "🦉", "#7C5CBF", "#fff", "bob"],
  est: ["EST", "🔬", "#227d46", "#fff", "bob"],
  ang: ["Anglais", "🗣️", "#bd3540", "#fff", "wig"],
  dess: ["Dessin technique", "📐", "#1AA6B7", "#00262b", "wig"],
  phy: ["Physique", "🧲", "#3B6FE0", "#fff", "wig"],
  leg: ["Législation et CGE", "⚖️", "#965115", "#fff", "bob"],
  tp: ["TP / MEL", "🔧", "#c44706", "#fff", "wig"],
  math: ["Mathématiques générales", "➗", "#4C4CCF", "#fff", "pulse"],
  fr: ["Français", "📖", "#b83574", "#fff", "bob"],
  tech: ["Technologie générale", "⚙️", "#5B7083", "#fff", "spin"],
  eps: ["EPS", "🏃", "#7CB518", "#1c2e00", "bob"],
  free: ["Temps libre", "🌤️", "#8892a6", "#fff", "bob"]
};

export const DEF_B: ScheduleBlock[] = [
  [1, "elec", 8, 13],
  [1, "free", 14, 17],
  [1, "philo", 17, 19],
  [2, "est", 7, 11],
  [2, "ang", 11, 13],
  [2, "dess", 15, 19],
  [3, "phy", 7, 11],
  [3, "leg", 11, 13],
  [3, "tp", 14, 18],
  [4, "math", 8, 12],
  [4, "tp", 13, 19],
  [5, "fr", 8, 12],
  [5, "tech", 14, 17],
  [5, "eps", 17, 19]
];

export const LIFE_PRESETS: LifePreset[] = [
  { id: "sport", name: "Sport / Entraînement", icon: "🏃", color: "#10B981", anim: "pulse" },
  { id: "lecture", name: "Lecture", icon: "📖", color: "#3B82F6", anim: "bob" },
  { id: "medit", name: "Méditation / Calme", icon: "🧘", color: "#8B5CF6", anim: "bob" },
  { id: "projets", name: "Projets perso", icon: "💻", color: "#06B6D4", anim: "pulse" },
  { id: "revisions", name: "Révisions libres", icon: "📚", color: "#F59E0B", anim: "wig" },
  { id: "marche", name: "Marche 30 min", icon: "🚶", color: "#22C55E", anim: "bob" },
  { id: "hydrat", name: "Hydratation 2 L", icon: "💧", color: "#0EA5E9", anim: "bob" },
  { id: "menage", name: "Rangement / Tâches", icon: "🧹", color: "#64748B", anim: "wig" },
  { id: "musique", name: "Musique / Art", icon: "🎸", color: "#EC4899", anim: "wig" },
  { id: "cuisine", name: "Cuisine / Repas", icon: "🥗", color: "#84CC16", anim: "bob" },
  { id: "detente", name: "Détente / Loisirs", icon: "🎮", color: "#6366F1", anim: "bob" },
  { id: "sommeil", name: "Routine soir", icon: "😴", color: "#475569", anim: "bob" }
];

export const DN_SCHOOL: string[] = [
  "Lundi",
  "Mardi",
  "Mercredi",
  "Jeudi",
  "Vendredi",
  "Samedi"
];

export const DN_LIFE: string[] = [
  "Lundi",
  "Mardi",
  "Mercredi",
  "Jeudi",
  "Vendredi",
  "Samedi",
  "Dimanche"
];

export const META_KEY = "edt-meta-v1";
export const SCHOOL_KEY = "edt-data";
export const LIFE_KEY = "edt-life-data";
export const HOMEWORK_KEY = "edt-homework-v1";
export const GRADE_KEY = "edt-grades-v1";
export const COEF_KEY = "edt-grade-coefficients-v1";

const GRADE_DEFAULT_COEFFICIENTS: Record<string, number> = {
  elec: 4,
  est: 2,
  tech: 2,
  tp: 5,
  mel: 3,
  math: 4,
  fr: 3,
  ang: 2,
  phy: 4,
  eps: 2,
  dess: 4,
  philo: 1,
  leg: 1
};

const GRADE_LEGACY_NAMES: Record<string, string> = {
  electro: "Électrotechnique",
  est: "EST",
  techno: "Technologie générale",
  mesure: "Manipulation, mesure et essai",
  tp: "TP",
  mel: "MEL",
  maths: "Mathématiques générales",
  francais: "Français",
  anglais: "Anglais",
  pct: "PCT",
  eps: "EPS",
  conduite: "Conduite",
  dessin: "Dessin technique",
  philo: "Philosophie",
  legicge: "Législation et CGE"
};

const GRADE_ID_MIGRATION: Record<string, string> = {
  electro: "elec",
  est: "est",
  techno: "tech",
  mesure: "mel",
  tp: "tp",
  mel: "mel",
  maths: "math",
  francais: "fr",
  anglais: "ang",
  pct: "phy",
  eps: "eps",
  dessin: "dess",
  philo: "philo",
  legicge: "leg"
};

/* ---- État global centralisé ---- */
export const state: AppState = {
  meta: { universe: "school", schoolTitle: "Terminale F3", lifeTitle: "Libre & Habitudes" },
  S: clone(DEF_S),
  B: clone(DEF_B),
  lifeData: { S: {}, B: [], habits: [], logs: {} },
  homework: [],
  grades: [],
  gradeCoefficients: {},
  gradeSubjects: [],
  activeSemester: 1,
  sel: todayNum() >= 1 && todayNum() <= 6 ? todayNum() : 1,
  currentView: "schedule"
};

export function isLife(): boolean {
  return state.meta.universe === "life";
}

export function activeDays(): string[] {
  return isLife() ? DN_LIFE : DN_SCHOOL;
}

export function activeS(): SubjectMap {
  return isLife() ? state.lifeData.S : state.S;
}

export function activeB(): ScheduleBlock[] {
  return isLife() ? state.lifeData.B : state.B;
}

export function activeTitle(): string {
  return isLife() ? state.meta.lifeTitle : state.meta.schoolTitle;
}

export function saveActive(): void {
  if (isLife()) saveLifeData();
  else saveSchedule();
}

/* Matières scolaires exposées aux onglets Devoirs, Notes et Recommandations (sépare TP / MEL en TP et MEL) */
export function getAcademicSubjects(): AcademicSubject[] {
  const list: AcademicSubject[] = [];
  Object.keys(state.S).forEach((id) => {
    if (id === "free") return;
    const s = state.S[id];
    if (id === "tp" && !state.S.mel) {
      list.push({ id: "tp", name: "TP", icon: s[1], color: s[2] });
      list.push({ id: "mel", name: "MEL", icon: "📏", color: "#0EA5E9" });
    } else {
      list.push({ id, name: s[0], icon: s[1], color: s[2] });
    }
  });
  return list;
}

/* ---- Méta ---- */
export function loadMeta(): void {
  state.meta = {
    universe: "school",
    schoolTitle: "Terminale F3",
    lifeTitle: "Libre & Habitudes"
  };
  try {
    const raw = localStorage.getItem(META_KEY);
    const j: unknown = raw ? JSON.parse(raw) : null;
    if (isRecord(j)) {
      if (j.universe === "school" || j.universe === "life") {
        state.meta.universe = j.universe;
      }
      if (typeof j.schoolTitle === "string" && j.schoolTitle.trim()) {
        state.meta.schoolTitle = j.schoolTitle.trim();
      }
      if (typeof j.lifeTitle === "string" && j.lifeTitle.trim()) {
        state.meta.lifeTitle = j.lifeTitle.trim();
      }
    }
  } catch {
    // Repli sur les valeurs par défaut
  }
}

export function saveMeta(): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(state.meta));
  } catch {
    // Stockage indisponible ou saturé
  }
}

/* ---- Validation & chargement Emploi du temps ---- */
function validateSubjectMap(obj: unknown): SubjectMap {
  const next: SubjectMap = {};
  if (!isRecord(obj)) return next;
  Object.keys(obj).forEach((k) => {
    const v = obj[k];
    if (
      Array.isArray(v) &&
      typeof v[0] === "string" &&
      typeof v[1] === "string" &&
      /^#[0-9a-f]{6}$/i.test(typeof v[2] === "string" ? v[2] : "") &&
      typeof v[3] === "string"
    ) {
      next[k] = [v[0], v[1], v[2] as string, v[3], typeof v[4] === "string" ? v[4] : "bob"];
    }
  });
  return next;
}

function validateBlockList(
  arr: unknown,
  subjectMap: SubjectMap,
  maxDay: number
): ScheduleBlock[] {
  if (!Array.isArray(arr)) return [];
  const valid: ScheduleBlock[] = [];
  for (const b of arr) {
    if (!Array.isArray(b) || b.length < 4) continue;
    const day = Number(b[0]);
    const subjectId = b[1];
    const start = Number(b[2]);
    const end = Number(b[3]);
    if (
      Number.isInteger(day) &&
      day >= 1 &&
      day <= maxDay &&
      typeof subjectId === "string" &&
      Boolean(subjectMap[subjectId]) &&
      Number.isFinite(start) &&
      Number.isFinite(end) &&
      start >= 0 &&
      end <= 24 &&
      end > start
    ) {
      valid.push([day, subjectId, start, end]);
    }
  }
  return valid;
}

export function loadSchedule(): void {
  state.S = clone(DEF_S);
  state.B = clone(DEF_B);
  try {
    const raw = localStorage.getItem(SCHOOL_KEY);
    const j: unknown = raw ? JSON.parse(raw) : null;
    if (isRecord(j)) {
      const nextS = validateSubjectMap(j.S);
      if (Object.keys(nextS).length) state.S = nextS;
      if (Array.isArray(j.B)) state.B = validateBlockList(j.B, state.S, 6);
    }
  } catch {
    state.S = clone(DEF_S);
    state.B = clone(DEF_B);
  }
}

export function saveSchedule(): void {
  try {
    localStorage.setItem(SCHOOL_KEY, JSON.stringify({ S: state.S, B: state.B }));
  } catch {
    // Stockage indisponible ou saturé
  }
}

/* ---- Univers 2 : Libre & Habitudes ---- */
export function loadLifeData(): void {
  state.lifeData = { S: {}, B: [], habits: [], logs: {} };
  try {
    const raw = localStorage.getItem(LIFE_KEY);
    const j: unknown = raw ? JSON.parse(raw) : null;
    if (isRecord(j)) {
      state.lifeData.S = validateSubjectMap(j.S);
      state.lifeData.B = validateBlockList(j.B, state.lifeData.S, 7);
      state.lifeData.habits = Array.isArray(j.habits)
        ? j.habits
            .filter(
              (h): h is Record<string, unknown> =>
                isRecord(h) &&
                typeof h.id === "string" &&
                typeof h.name === "string" &&
                Boolean(h.name.trim())
            )
            .map((h) => ({
              id: h.id as string,
              name: (h.name as string).trim(),
              icon: typeof h.icon === "string" && h.icon.trim() ? h.icon.trim() : "🌿",
              color:
                typeof h.color === "string" && /^#[0-9a-f]{6}$/i.test(h.color)
                  ? h.color
                  : "#10B981"
            }))
        : [];
      state.lifeData.logs = isRecord(j.logs) ? (j.logs as Record<string, LifeDayLog>) : {};
    }
  } catch {
    state.lifeData = { S: {}, B: [], habits: [], logs: {} };
  }
}

export function saveLifeData(): boolean {
  try {
    localStorage.setItem(LIFE_KEY, JSON.stringify(state.lifeData));
    return true;
  } catch {
    alert("Impossible d'enregistrer les données personnelles sur cet appareil.");
    return false;
  }
}

export function lifeBlockKey(b: ScheduleBlock): string {
  return b[0] + "|" + b[1] + "|" + b[2] + "|" + b[3];
}

export function isLifeBlockDone(dateStr: string, b: ScheduleBlock): boolean {
  const d = state.lifeData.logs[dateStr];
  return Boolean(d && d.blocks && d.blocks[lifeBlockKey(b)]);
}

export function toggleLifeBlockDone(dateStr: string, b: ScheduleBlock): void {
  if (!state.lifeData.logs[dateStr]) {
    state.lifeData.logs[dateStr] = { blocks: {}, habits: {} };
  }
  const dayLog = state.lifeData.logs[dateStr];
  if (!dayLog.blocks) dayLog.blocks = {};
  const key = lifeBlockKey(b);
  if (dayLog.blocks[key]) delete dayLog.blocks[key];
  else dayLog.blocks[key] = true;
  saveLifeData();
}

export function isLifeHabitDone(dateStr: string, habitId: string): boolean {
  const d = state.lifeData.logs[dateStr];
  return Boolean(d && d.habits && d.habits[habitId]);
}

export function toggleLifeHabitDone(dateStr: string, habitId: string): void {
  if (!state.lifeData.logs[dateStr]) {
    state.lifeData.logs[dateStr] = { blocks: {}, habits: {} };
  }
  const dayLog = state.lifeData.logs[dateStr];
  if (!dayLog.habits) dayLog.habits = {};
  if (dayLog.habits[habitId]) delete dayLog.habits[habitId];
  else dayLog.habits[habitId] = true;
  saveLifeData();
}

export function todayLifeProgress(): LifeProgress {
  const dKey = dateKey();
  const tDay = todayNum();
  const todayBlocks = state.lifeData.B.filter((b) => b[0] === tDay && Boolean(state.lifeData.S[b[1]]));
  const doneBlocks = todayBlocks.filter((b) => isLifeBlockDone(dKey, b)).length;
  const doneHabits = state.lifeData.habits.filter((h) => isLifeHabitDone(dKey, h.id)).length;
  return {
    done: doneBlocks + doneHabits,
    total: todayBlocks.length + state.lifeData.habits.length,
    blocks: todayBlocks
  };
}

export function computeHabitStreak(habitId: string): number {
  let streak = 0;
  const d = new Date();
  if (!isLifeHabitDone(dateKey(d), habitId)) d.setDate(d.getDate() - 1);
  for (let i = 0; i < 365; i++) {
    if (isLifeHabitDone(dateKey(d), habitId)) {
      streak++;
      d.setDate(d.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

/* ---- Devoirs ---- */
export function loadHomework(): void {
  try {
    const raw = localStorage.getItem(HOMEWORK_KEY);
    if (!raw) {
      state.homework = [];
      return;
    }
    const parsed: unknown = JSON.parse(raw);
    state.homework = Array.isArray(parsed)
      ? parsed.filter(
          (x): x is HomeworkItem =>
            isRecord(x) && typeof x.id === "string" && typeof x.title === "string"
        )
      : [];
  } catch {
    state.homework = [];
  }
}

export function saveHomework(): boolean {
  try {
    localStorage.setItem(HOMEWORK_KEY, JSON.stringify(state.homework));
    return true;
  } catch {
    alert("Impossible de sauvegarder les devoirs sur cet appareil.");
    return false;
  }
}

export function homeworkIsOverdue(x: HomeworkItem): boolean {
  if (x.status === "done") return false;
  const d = localDateTime(x.dueDate, x.dueTime);
  return Boolean(d && d < new Date());
}

export function subjectLabel(id: string): string {
  const found = getAcademicSubjects().find((x) => x.id === id);
  if (found) return found.icon + " " + found.name;
  return state.S[id] ? state.S[id][1] + " " + state.S[id][0] : "Matière indisponible";
}

export function homeworkCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  state.homework.forEach((x) => {
    if (x.status === "done" || !x.subjectId) return;
    const targetId = x.subjectId === "mel" && !state.S.mel && state.S.tp ? "tp" : x.subjectId;
    counts[targetId] = (counts[targetId] || 0) + 1;
  });
  return counts;
}

/* ---- Notes & Coefficients ---- */
function normalizeSubjectName(name: string): string {
  return String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function resolveGradeSubjectId(id: string): string {
  const academic = getAcademicSubjects();
  if (academic.some((x) => x.id === id)) return id;
  const mapped = GRADE_ID_MIGRATION[id];
  if (mapped && academic.some((x) => x.id === mapped)) return mapped;
  const wanted = normalizeSubjectName(GRADE_LEGACY_NAMES[id] || id);
  const found = academic.find((x) => normalizeSubjectName(x.name) === wanted);
  return found ? found.id : id;
}

export function normalizeGradeType(t: unknown): GradeType {
  return t === "devoir1" || t === "devoir2" || t === "interro" ? t : "interro";
}

export function normalizeSemester(s: unknown): Semester {
  return Number(s) === 2 ? 2 : 1;
}

export function syncGradeSubjects(): void {
  const seen: Record<string, boolean> = {};
  state.gradeSubjects = [];
  getAcademicSubjects().forEach((s) => {
    seen[s.id] = true;
    state.gradeSubjects.push({
      id: s.id,
      name: s.name,
      coef:
        GRADE_DEFAULT_COEFFICIENTS[s.id] !== undefined
          ? GRADE_DEFAULT_COEFFICIENTS[s.id]
          : 1,
      active: true
    });
  });

  const legacyIds: string[] = [];
  state.grades.forEach((g) => {
    if (!seen[g.subjectId] && legacyIds.indexOf(g.subjectId) < 0) {
      legacyIds.push(g.subjectId);
    }
  });
  legacyIds.forEach((id) => {
    state.gradeSubjects.push({
      id,
      name: GRADE_LEGACY_NAMES[id] || "Ancienne matière",
      coef: 1,
      active: false
    });
  });
}

export function loadGrades(): void {
  let migrated = false;
  try {
    const a: unknown = JSON.parse(localStorage.getItem(GRADE_KEY) || "[]");
    state.grades = Array.isArray(a)
      ? a
          .filter((x): x is Record<string, unknown> => {
            if (!isRecord(x)) return false;
            const val = Number(x.value);
            return (
              typeof x.id === "string" &&
              typeof x.subjectId === "string" &&
              Number.isFinite(val) &&
              val >= 0 &&
              val <= 20
            );
          })
          .map((x) => {
            const rawSubjectId = x.subjectId as string;
            const mapped = resolveGradeSubjectId(rawSubjectId);
            const type = normalizeGradeType(x.type);
            const sem = normalizeSemester(x.semester);
            if (mapped !== rawSubjectId || type !== x.type || sem !== x.semester) {
              migrated = true;
            }
            return {
              ...(x as unknown as GradeItem),
              subjectId: mapped,
              type,
              semester: sem,
              value: Number(x.value)
            };
          })
      : [];
  } catch {
    state.grades = [];
  }

  const seenDevoir: Record<string, boolean> = {};
  state.grades = state.grades.map((g) => {
    if (g.type === "devoir1" || g.type === "devoir2") {
      const key = g.semester + "|" + g.subjectId + "|" + g.type;
      if (seenDevoir[key]) {
        const alt: GradeType = g.type === "devoir1" ? "devoir2" : "devoir1";
        const altKey = g.semester + "|" + g.subjectId + "|" + alt;
        migrated = true;
        if (!seenDevoir[altKey]) {
          seenDevoir[altKey] = true;
          return { ...g, type: alt };
        }
        return { ...g, type: "interro" };
      }
      seenDevoir[key] = true;
    }
    return g;
  });

  try {
    const c: unknown = JSON.parse(localStorage.getItem(COEF_KEY) || "{}");
    state.gradeCoefficients = isRecord(c) ? (c as Record<string, number>) : {};
  } catch {
    state.gradeCoefficients = {};
  }

  const migratedCoefs: Record<string, number> = {};
  Object.keys(state.gradeCoefficients).forEach((id) => {
    const mapped = resolveGradeSubjectId(id);
    if (mapped !== id) {
      if (migratedCoefs[mapped] === undefined) {
        migratedCoefs[mapped] = state.gradeCoefficients[id];
      }
      migrated = true;
    } else {
      migratedCoefs[id] = state.gradeCoefficients[id];
    }
  });
  state.gradeCoefficients = migratedCoefs;

  syncGradeSubjects();
  if (migrated) {
    try {
      localStorage.setItem(GRADE_KEY, JSON.stringify(state.grades));
      localStorage.setItem(COEF_KEY, JSON.stringify(state.gradeCoefficients));
    } catch {
      // Stockage indisponible ou saturé
    }
  }
}

export function saveGrades(): boolean {
  try {
    localStorage.setItem(GRADE_KEY, JSON.stringify(state.grades));
    return true;
  } catch {
    alert("Impossible d'enregistrer les notes sur cet appareil.");
    return false;
  }
}

export function subjectName(id: string): string {
  const s = state.gradeSubjects.find((x) => x.id === id);
  if (s) return s.name;
  const a = getAcademicSubjects().find((x) => x.id === id);
  if (a) return a.name;
  return state.S[id] ? state.S[id][0] : GRADE_LEGACY_NAMES[id] || "Matière inconnue";
}

export function coefficient(id: string): number {
  const s = state.gradeSubjects.find((x) => x.id === id);
  const raw =
    state.gradeCoefficients[id] !== undefined
      ? state.gradeCoefficients[id]
      : s
        ? s.coef
        : 1;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 20 ? n : s ? s.coef : 1;
}

/* ---- Helpers temps réel des créneaux ---- */
export function getSlotStatus(
  subjectMap: SubjectMap,
  blockList: ScheduleBlock[],
  dayNames: string[]
): SlotStatus {
  const Q = blockList.filter((b) => Boolean(subjectMap[b[1]]));
  if (!Q.length) return { cur: null, nx: null, best: 0, empty: true };
  const n = new Date();
  const d = todayNum();
  const t = n.getHours() + n.getMinutes() / 60;
  let cur: ScheduleBlock | null = null;
  let nx: ScheduleBlock | null = null;
  let best = 1e9;

  Q.forEach((b) => {
    if (b[0] === d && b[2] <= t && t < b[3]) cur = b;
  });

  if (!cur) {
    Q.forEach((b) => {
      let x = ((b[0] - d + 7) % 7) * 24 + b[2] - t;
      if (x < 0) x += 168;
      if (x < best) {
        best = x;
        nx = b;
      }
    });
  }

  return { cur, nx, best, empty: false, dayNames };
}

export function nextClassInfo(
  subjectId: string,
  blockList: ScheduleBlock[]
): NextClassInfo | null {
  const lookupId =
    subjectId === "mel" &&
    !state.S.mel &&
    state.S.tp &&
    !blockList.some((b) => b[1] === "mel")
      ? "tp"
      : subjectId;

  const now = new Date();
  const today = todayNum();
  const minutes = now.getHours() * 60 + now.getMinutes();
  let best: NextClassInfo | null = null;

  blockList.forEach((b) => {
    if (b[1] !== lookupId) return;
    const offset = (b[0] - today + 7) % 7;
    const start = b[2] * 60;
    const end = b[3] * 60;
    if (offset === 0 && end <= minutes) return;
    const ongoing = offset === 0 && start <= minutes && minutes < end;
    let delta = ongoing ? 0 : offset * 1440 + start - minutes;
    if (delta < 0) delta += 7 * 1440;
    if (!best || delta < best.delta) best = { delta, b, ongoing };
  });

  return best;
}

export function countdownText(info: NextClassInfo | null): string {
  if (!info) return isLife() ? "Aucun créneau programmé" : "Aucun cours programmé";
  if (info.ongoing) {
    return (isLife() ? "En cours" : "Cours en cours") + " · fin à " + fh(info.b[3]);
  }
  const m = info.delta;
  const days = Math.floor(m / 1440);
  const hours = Math.floor((m % 1440) / 60);
  const mins = m % 60;
  const parts: string[] = [];
  if (days) parts.push(days + " j");
  if (hours) parts.push(hours + " h");
  if (!days && mins) parts.push(mins + " min");
  return (
    (isLife() ? "Prochaine séance dans " : "Prochain cours dans ") +
    (parts.join(" ") || "moins d’une minute")
  );
}

export function formatSlotHint(info: NextClassInfo | null): string {
  if (!info) return "Aucun créneau programmé";
  if (info.ongoing) return "En cours maintenant (jusqu’à " + fh(info.b[3]) + ")";
  return (DN_SCHOOL[info.b[0] - 1] || "") + " à " + fh(info.b[2]);
}
