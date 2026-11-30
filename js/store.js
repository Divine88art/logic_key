import { clone, pad, fgOf, localDateTime, todayNum, dateKey, fh, dur } from "./utils.js";

/* ---- Bus d'événements léger ---- */
var listeners = {};
export function on(ev, fn) {
 (listeners[ev] = listeners[ev] || []).push(fn);
}
export function emit(ev, data) {
 (listeners[ev] || []).forEach(function (fn) { fn(data); });
}

/* ---- Constantes & données par défaut ---- */
export var DEF_S = {
 elec: ["Électrotechnique", "⚡", "#F5B301", "#3a2a00", "pulse"],
 philo: ["Philosophie", "🦉", "#7C5CBF", "#fff", "bob"],
 est: ["EST", "🔬", "#2E9E5B", "#fff", "bob"],
 ang: ["Anglais", "🗣️", "#D64550", "#fff", "wig"],
 dess: ["Dessin technique", "📐", "#1AA6B7", "#00262b", "wig"],
 phy: ["Physique", "🧲", "#3B6FE0", "#fff", "wig"],
 leg: ["Législation et CGE", "⚖️", "#B5651D", "#fff", "bob"],
 tp: ["TP / MEL", "🔧", "#E8590C", "#fff", "wig"],
 math: ["Mathématiques générales", "➗", "#4C4CCF", "#fff", "pulse"],
 fr: ["Français", "📖", "#D6478B", "#fff", "bob"],
 tech: ["Technologie générale", "⚙️", "#5B7083", "#fff", "spin"],
 eps: ["EPS", "🏃", "#7CB518", "#1c2e00", "bob"],
 free: ["Temps libre", "🌤️", "#8892a6", "#fff", "bob"]
};

export var DEF_B = [
 [1, "elec", 8, 13], [1, "free", 14, 17], [1, "philo", 17, 19],
 [2, "est", 7, 11], [2, "ang", 11, 13], [2, "dess", 15, 19],
 [3, "phy", 7, 11], [3, "leg", 11, 13], [3, "tp", 14, 18],
 [4, "math", 8, 12], [4, "tp", 13, 19],
 [5, "fr", 8, 12], [5, "tech", 14, 17], [5, "eps", 17, 19]
];

export var LIFE_PRESETS = [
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

export var DN_SCHOOL = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
export var DN_LIFE = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

export var META_KEY = "edt-meta-v1";
export var SCHOOL_KEY = "edt-data";
export var LIFE_KEY = "edt-life-data";
export var HOMEWORK_KEY = "edt-homework-v1";
export var GRADE_KEY = "edt-grades-v1";
export var COEF_KEY = "edt-grade-coefficients-v1";

var GRADE_DEFAULT_COEFFICIENTS = { elec: 4, est: 2, tech: 2, tp: 5, mel: 3, math: 4, fr: 3, ang: 2, phy: 4, eps: 2, dess: 4, philo: 1, leg: 1 };
var GRADE_LEGACY_NAMES = {
 electro: "Électrotechnique", est: "EST", techno: "Technologie générale",
 mesure: "Manipulation, mesure et essai", tp: "TP", mel: "MEL", maths: "Mathématiques générales",
 francais: "Français", anglais: "Anglais", pct: "PCT", eps: "EPS",
 conduite: "Conduite", dessin: "Dessin technique", philo: "Philosophie", legicge: "Législation et CGE"
};
var GRADE_ID_MIGRATION = {
 electro: "elec", est: "est", techno: "tech", mesure: "mel", tp: "tp", mel: "mel",
 maths: "math", francais: "fr", anglais: "ang", pct: "phy", eps: "eps",
 dessin: "dess", philo: "philo", legicge: "leg"
};

/* ---- État global centralisé ---- */
export var state = {
 meta: { universe: "school", schoolTitle: "Terminale F3", lifeTitle: "Libre & Habitudes" },
 S: clone(DEF_S),
 B: clone(DEF_B),
 lifeData: { S: {}, B: [], habits: [], logs: {} },
 homework: [],
 grades: [],
 gradeCoefficients: {},
 gradeSubjects: [],
 activeSemester: 1,
 sel: (todayNum() >= 1 && todayNum() <= 6) ? todayNum() : 1,
 currentView: "schedule"
};

export function isLife() { return state.meta.universe === "life"; }
export function activeDays() { return isLife() ? DN_LIFE : DN_SCHOOL; }
export function activeS() { return isLife() ? state.lifeData.S : state.S; }
export function activeB() { return isLife() ? state.lifeData.B : state.B; }
export function activeTitle() { return isLife() ? state.meta.lifeTitle : state.meta.schoolTitle; }
export function saveActive() { if (isLife()) saveLifeData(); else saveSchedule(); }

/* Matières scolaires exposées aux onglets Devoirs, Notes et Recommandations (sépare TP / MEL en TP et MEL) */
export function getAcademicSubjects() {
 var list = [];
 Object.keys(state.S).forEach(function (id) {
  if (id === "free") return;
  var s = state.S[id];
  if (id === "tp" && !state.S.mel && /tp/i.test(s[0]) && /mel/i.test(s[0])) {
   list.push({ id: "tp", name: "TP", icon: s[1], color: s[2] });
   list.push({ id: "mel", name: "MEL", icon: "📏", color: "#0EA5E9" });
  } else {
   list.push({ id: id, name: s[0], icon: s[1], color: s[2] });
  }
 });
 return list;
}

/* ---- Méta ---- */
export function loadMeta() {
 state.meta = { universe: "school", schoolTitle: "Terminale F3", lifeTitle: "Libre & Habitudes" };
 try {
  var raw = localStorage.getItem(META_KEY), j = raw ? JSON.parse(raw) : null;
  if (j && typeof j === "object") {
   if (j.universe === "school" || j.universe === "life") state.meta.universe = j.universe;
   if (typeof j.schoolTitle === "string" && j.schoolTitle.trim()) state.meta.schoolTitle = j.schoolTitle.trim();
   if (typeof j.lifeTitle === "string" && j.lifeTitle.trim()) state.meta.lifeTitle = j.lifeTitle.trim();
  }
 } catch (e) {}
}
export function saveMeta() {
 try { localStorage.setItem(META_KEY, JSON.stringify(state.meta)); } catch (e) {}
}

/* ---- Validation & chargement Emploi du temps ---- */
function validateSubjectMap(obj) {
 var next = {};
 if (!obj || typeof obj !== "object" || Array.isArray(obj)) return next;
 Object.keys(obj).forEach(function (k) {
  var v = obj[k];
  if (Array.isArray(v) && typeof v[0] === "string" && typeof v[1] === "string" && /^#[0-9a-f]{6}$/i.test(v[2] || "") && typeof v[3] === "string") {
   next[k] = [v[0], v[1], v[2], v[3], typeof v[4] === "string" ? v[4] : "bob"];
  }
 });
 return next;
}

function validateBlockList(arr, subjectMap, maxDay) {
 if (!Array.isArray(arr)) return [];
 return arr.filter(function (b) {
  return Array.isArray(b) && b.length >= 4 && Number.isInteger(Number(b[0])) && Number(b[0]) >= 1 && Number(b[0]) <= maxDay && subjectMap[b[1]] && Number.isFinite(Number(b[2])) && Number.isFinite(Number(b[3])) && Number(b[2]) >= 0 && Number(b[3]) <= 24 && Number(b[3]) > Number(b[2]);
 }).map(function (b) { return [Number(b[0]), b[1], Number(b[2]), Number(b[3])]; });
}

export function loadSchedule() {
 state.S = clone(DEF_S);
 state.B = clone(DEF_B);
 try {
  var raw = localStorage.getItem(SCHOOL_KEY), j = raw ? JSON.parse(raw) : null;
  if (j) {
   var nextS = validateSubjectMap(j.S);
   if (Object.keys(nextS).length) state.S = nextS;
   if (Array.isArray(j.B)) state.B = validateBlockList(j.B, state.S, 6);
  }
 } catch (e) { state.S = clone(DEF_S); state.B = clone(DEF_B); }
}
export function saveSchedule() {
 try { localStorage.setItem(SCHOOL_KEY, JSON.stringify({ S: state.S, B: state.B })); } catch (e) {}
}

/* ---- Univers 2 : Libre & Habitudes ---- */
export function loadLifeData() {
 state.lifeData = { S: {}, B: [], habits: [], logs: {} };
 try {
  var raw = localStorage.getItem(LIFE_KEY), j = raw ? JSON.parse(raw) : null;
  if (j && typeof j === "object") {
   state.lifeData.S = validateSubjectMap(j.S);
   state.lifeData.B = validateBlockList(j.B, state.lifeData.S, 7);
   state.lifeData.habits = Array.isArray(j.habits) ? j.habits.filter(function (h) {
    return h && typeof h.id === "string" && typeof h.name === "string" && h.name.trim();
   }).map(function (h) {
    return {
     id: h.id, name: h.name.trim(),
     icon: typeof h.icon === "string" && h.icon.trim() ? h.icon.trim() : "🌿",
     color: /^#[0-9a-f]{6}$/i.test(h.color || "") ? h.color : "#10B981"
    };
   }) : [];
   state.lifeData.logs = (j.logs && typeof j.logs === "object" && !Array.isArray(j.logs)) ? j.logs : {};
  }
 } catch (e) { state.lifeData = { S: {}, B: [], habits: [], logs: {} }; }
}
export function saveLifeData() {
 try { localStorage.setItem(LIFE_KEY, JSON.stringify(state.lifeData)); return true; }
 catch (e) { alert("Impossible d'enregistrer les données personnelles sur cet appareil."); return false; }
}
export function lifeBlockKey(b) { return b[0] + "|" + b[1] + "|" + b[2] + "|" + b[3]; }
export function isLifeBlockDone(dateStr, b) { var d = state.lifeData.logs[dateStr]; return !!(d && d.blocks && d.blocks[lifeBlockKey(b)]); }
export function toggleLifeBlockDone(dateStr, b) {
 if (!state.lifeData.logs[dateStr]) state.lifeData.logs[dateStr] = { blocks: {}, habits: {} };
 if (!state.lifeData.logs[dateStr].blocks) state.lifeData.logs[dateStr].blocks = {};
 var key = lifeBlockKey(b);
 if (state.lifeData.logs[dateStr].blocks[key]) delete state.lifeData.logs[dateStr].blocks[key];
 else state.lifeData.logs[dateStr].blocks[key] = true;
 saveLifeData();
}
export function isLifeHabitDone(dateStr, habitId) { var d = state.lifeData.logs[dateStr]; return !!(d && d.habits && d.habits[habitId]); }
export function toggleLifeHabitDone(dateStr, habitId) {
 if (!state.lifeData.logs[dateStr]) state.lifeData.logs[dateStr] = { blocks: {}, habits: {} };
 if (!state.lifeData.logs[dateStr].habits) state.lifeData.logs[dateStr].habits = {};
 if (state.lifeData.logs[dateStr].habits[habitId]) delete state.lifeData.logs[dateStr].habits[habitId];
 else state.lifeData.logs[dateStr].habits[habitId] = true;
 saveLifeData();
}
export function todayLifeProgress() {
 var dKey = dateKey(), tDay = todayNum();
 var todayBlocks = state.lifeData.B.filter(function (b) { return b[0] === tDay && state.lifeData.S[b[1]]; });
 var doneBlocks = todayBlocks.filter(function (b) { return isLifeBlockDone(dKey, b); }).length;
 var doneHabits = state.lifeData.habits.filter(function (h) { return isLifeHabitDone(dKey, h.id); }).length;
 return { done: doneBlocks + doneHabits, total: todayBlocks.length + state.lifeData.habits.length, blocks: todayBlocks };
}
export function computeHabitStreak(habitId) {
 var streak = 0, d = new Date();
 if (!isLifeHabitDone(dateKey(d), habitId)) d.setDate(d.getDate() - 1);
 for (var i = 0; i < 365; i++) {
  if (isLifeHabitDone(dateKey(d), habitId)) { streak++; d.setDate(d.getDate() - 1); }
  else break;
 }
 return streak;
}

/* ---- Devoirs ---- */
export function loadHomework() {
 try {
  var raw = localStorage.getItem(HOMEWORK_KEY);
  if (!raw) { state.homework = []; return; }
  var parsed = JSON.parse(raw);
  state.homework = Array.isArray(parsed) ? parsed.filter(function (x) { return x && typeof x.id === "string" && typeof x.title === "string"; }) : [];
 } catch (e) { state.homework = []; }
}
export function saveHomework() {
 try { localStorage.setItem(HOMEWORK_KEY, JSON.stringify(state.homework)); return true; }
 catch (e) { alert("Impossible de sauvegarder les devoirs sur cet appareil."); return false; }
}
export function homeworkIsOverdue(x) {
 if (x.status === "done") return false;
 var d = localDateTime(x.dueDate, x.dueTime);
 return !!(d && d < new Date());
}
export function subjectLabel(id) {
 var found = getAcademicSubjects().find(function (x) { return x.id === id; });
 if (found) return found.icon + " " + found.name;
 return state.S[id] ? state.S[id][1] + " " + state.S[id][0] : "Matière indisponible";
}
export function homeworkCounts() {
 var counts = {};
 state.homework.forEach(function (x) {
  if (x.status === "done" || !x.subjectId) return;
  var targetId = (x.subjectId === "mel" && !state.S.mel && state.S.tp) ? "tp" : x.subjectId;
  counts[targetId] = (counts[targetId] || 0) + 1;
 });
 return counts;
}

/* ---- Notes & Coefficients ---- */
function normalizeSubjectName(name) {
 return String(name || "").normalize
  ? String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
  : String(name || "").toLocaleLowerCase().trim();
}
function resolveGradeSubjectId(id) {
 var academic = getAcademicSubjects();
 if (academic.some(function (x) { return x.id === id; })) return id;
 var mapped = GRADE_ID_MIGRATION[id];
 if (mapped && academic.some(function (x) { return x.id === mapped; })) return mapped;
 var wanted = normalizeSubjectName(GRADE_LEGACY_NAMES[id] || id);
 var found = academic.find(function (x) { return normalizeSubjectName(x.name) === wanted; });
 return found ? found.id : id;
}
export function normalizeGradeType(t) { return (t === "devoir1" || t === "devoir2" || t === "interro") ? t : "interro"; }
export function normalizeSemester(s) { return Number(s) === 2 ? 2 : 1; }

export function syncGradeSubjects() {
 var seen = {};
 state.gradeSubjects = [];
 getAcademicSubjects().forEach(function (s) {
  seen[s.id] = true;
  state.gradeSubjects.push({
   id: s.id,
   name: s.name,
   coef: GRADE_DEFAULT_COEFFICIENTS[s.id] !== undefined ? GRADE_DEFAULT_COEFFICIENTS[s.id] : 1,
   active: true
  });
 });
 var legacyIds = [];
 state.grades.forEach(function (g) { if (!seen[g.subjectId] && legacyIds.indexOf(g.subjectId) < 0) legacyIds.push(g.subjectId); });
 legacyIds.forEach(function (id) { state.gradeSubjects.push({ id: id, name: GRADE_LEGACY_NAMES[id] || "Ancienne matière", coef: 1, active: false }); });
}

export function loadGrades() {
 var migrated = false;
 try {
  var a = JSON.parse(localStorage.getItem(GRADE_KEY) || "[]");
  state.grades = Array.isArray(a) ? a.filter(function (x) {
   return x && typeof x.id === "string" && typeof x.subjectId === "string" && Number.isFinite(Number(x.value)) && Number(x.value) >= 0 && Number(x.value) <= 20;
  }).map(function (x) {
   var mapped = resolveGradeSubjectId(x.subjectId), type = normalizeGradeType(x.type), sem = normalizeSemester(x.semester);
   if (mapped !== x.subjectId || type !== x.type || sem !== x.semester) migrated = true;
   return Object.assign({}, x, { subjectId: mapped, type: type, semester: sem, value: Number(x.value) });
  }) : [];
 } catch (e) { state.grades = []; }

 var seenDevoir = {};
 state.grades = state.grades.map(function (g) {
  if (g.type === "devoir1" || g.type === "devoir2") {
   var key = g.semester + "|" + g.subjectId + "|" + g.type;
   if (seenDevoir[key]) {
    var alt = g.type === "devoir1" ? "devoir2" : "devoir1", altKey = g.semester + "|" + g.subjectId + "|" + alt;
    migrated = true;
    if (!seenDevoir[altKey]) { seenDevoir[altKey] = true; return Object.assign({}, g, { type: alt }); }
    return Object.assign({}, g, { type: "interro" });
   }
   seenDevoir[key] = true;
  }
  return g;
 });

 try { var c = JSON.parse(localStorage.getItem(COEF_KEY) || "{}"); state.gradeCoefficients = c && typeof c === "object" && !Array.isArray(c) ? c : {}; }
 catch (e) { state.gradeCoefficients = {}; }
 var migratedCoefs = {};
 Object.keys(state.gradeCoefficients).forEach(function (id) {
  var mapped = resolveGradeSubjectId(id);
  if (mapped !== id) { if (migratedCoefs[mapped] === undefined) migratedCoefs[mapped] = state.gradeCoefficients[id]; migrated = true; }
  else migratedCoefs[id] = state.gradeCoefficients[id];
 });
 state.gradeCoefficients = migratedCoefs;
 syncGradeSubjects();
 if (migrated) {
  try { localStorage.setItem(GRADE_KEY, JSON.stringify(state.grades)); localStorage.setItem(COEF_KEY, JSON.stringify(state.gradeCoefficients)); } catch (e) {}
 }
}
export function saveGrades() {
 try { localStorage.setItem(GRADE_KEY, JSON.stringify(state.grades)); return true; }
 catch (e) { alert("Impossible d'enregistrer les notes sur cet appareil."); return false; }
}
export function subjectName(id) {
 var s = state.gradeSubjects.find(function (x) { return x.id === id; });
 if (s) return s.name;
 var a = getAcademicSubjects().find(function (x) { return x.id === id; });
 if (a) return a.name;
 return state.S[id] ? state.S[id][0] : (GRADE_LEGACY_NAMES[id] || "Matière inconnue");
}
export function coefficient(id) {
 var s = state.gradeSubjects.find(function (x) { return x.id === id; });
 var n = Number(state.gradeCoefficients[id] !== undefined ? state.gradeCoefficients[id] : (s ? s.coef : 1));
 return Number.isFinite(n) && n >= 0 && n <= 20 ? n : (s ? s.coef : 1);
}

/* ---- Helpers temps réel des créneaux ---- */
export function getSlotStatus(subjectMap, blockList, dayNames) {
 var Q = blockList.filter(function (b) { return subjectMap[b[1]]; });
 if (!Q.length) return { cur: null, nx: null, best: 0, empty: true };
 var n = new Date(), d = todayNum(), t = n.getHours() + n.getMinutes() / 60, cur = null, nx = null, best = 1e9;
 Q.forEach(function (b) { if (b[0] === d && b[2] <= t && t < b[3]) cur = b; });
 if (!cur) {
  Q.forEach(function (b) {
   var x = ((b[0] - d + 7) % 7) * 24 + b[2] - t;
   if (x < 0) x += 168;
   if (x < best) { best = x; nx = b; }
  });
 }
 return { cur: cur, nx: nx, best: best, empty: false, dayNames: dayNames };
}
export function nextClassInfo(subjectId, blockList) {
 var lookupId = (subjectId === "mel" && !state.S.mel && state.S.tp && !blockList.some(function (b) { return b[1] === "mel"; })) ? "tp" : subjectId;
 var now = new Date(), today = todayNum(), minutes = now.getHours() * 60 + now.getMinutes(), best = null;
 blockList.forEach(function (b) {
  if (b[1] !== lookupId) return;
  var offset = (b[0] - today + 7) % 7, start = b[2] * 60, end = b[3] * 60;
  if (offset === 0 && end <= minutes) return;
  var ongoing = offset === 0 && start <= minutes && minutes < end;
  var delta = ongoing ? 0 : offset * 1440 + start - minutes;
  if (delta < 0) delta += 7 * 1440;
  if (!best || delta < best.delta) best = { delta: delta, b: b, ongoing: ongoing };
 });
 return best;
}
export function countdownText(info) {
 if (!info) return isLife() ? "Aucun créneau programmé" : "Aucun cours programmé";
 if (info.ongoing) return (isLife() ? "En cours" : "Cours en cours") + " · fin à " + fh(info.b[3]);
 var m = info.delta, days = Math.floor(m / 1440), hours = Math.floor((m % 1440) / 60), mins = m % 60, parts = [];
 if (days) parts.push(days + " j");
 if (hours) parts.push(hours + " h");
 if (!days && mins) parts.push(mins + " min");
 return (isLife() ? "Prochaine séance dans " : "Prochain cours dans ") + (parts.join(" ") || "moins d’une minute");
}
export function formatSlotHint(info) {
 if (!info) return "Aucun créneau programmé";
 if (info.ongoing) return "En cours maintenant (jusqu’à " + fh(info.b[3]) + ")";
 return (DN_SCHOOL[info.b[0] - 1] || "") + " à " + fh(info.b[2]);
}
