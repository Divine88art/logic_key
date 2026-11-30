import { $, esc, fh, dur, fgOf, todayNum, dateKey } from "./utils.js";
import {
 state, LIFE_PRESETS, DN_LIFE, saveLifeData,
 isLifeBlockDone, toggleLifeBlockDone, isLifeHabitDone, toggleLifeHabitDone,
 todayLifeProgress, computeHabitStreak, emit
} from "./store.js";

var lifeHabitEditId = null;

function ensureLifePresetCategory(preset) {
 if (!state.lifeData.S[preset.id]) {
  state.lifeData.S[preset.id] = [preset.name, preset.icon, preset.color, fgOf(preset.color), preset.anim || "bob"];
  saveLifeData();
 }
 return preset.id;
}

function addLifeHabitFromPreset(preset) {
 var exists = state.lifeData.habits.some(function (h) { return h.name.toLocaleLowerCase() === preset.name.toLocaleLowerCase(); });
 if (exists) { alert("« " + preset.name + " » est déjà dans tes habitudes quotidiennes."); return; }
 state.lifeData.habits.push({
  id: "hab-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
  name: preset.name, icon: preset.icon, color: preset.color
 });
 saveLifeData();
 emit("life:changed");
}

function openLifeHabitModal(habitId) {
 var h = habitId ? state.lifeData.habits.find(function (x) { return x.id === habitId; }) : null;
 lifeHabitEditId = h ? h.id : null;
 $("lifeHabitDialogTitle").textContent = h ? "✏️ Modifier l’habitude" : "＋ Habitude quotidienne";
 $("lifeHabitIcon").value = h ? h.icon : "🌿";
 $("lifeHabitName").value = h ? h.name : "";
 $("lifeHabitColor").value = h ? h.color : "#10B981";
 $("lifeHabitError").textContent = "";
 $("lifeHabitDelete").style.display = h ? "" : "none";
 $("dLifeHabit").showModal();
}

export function renderLifeHabits() {
 var dKey = dateKey(), tDay = todayNum();
 var todayBlocks = state.lifeData.B.filter(function (b) { return b[0] === tDay && state.lifeData.S[b[1]]; }).sort(function (a, b) { return a[2] - b[2]; });
 var blocksBox = $("lifeTodayBlocks");

 if (!todayBlocks.length) {
  blocksBox.innerHTML = "<div class='hwempty'>Aucune activité planifiée pour aujourd’hui (" + DN_LIFE[tDay - 1] + "). Ajoute un créneau depuis le planning 7j ou la panoplie ci-dessous.</div>";
 } else {
  blocksBox.innerHTML = "";
  todayBlocks.forEach(function (b) {
   var s = state.lifeData.S[b[1]], done = isLifeBlockDone(dKey, b);
   var card = document.createElement("article"); card.className = "hwcard";
   var chk = document.createElement("input"); chk.type = "checkbox"; chk.className = "hwcheck"; chk.checked = done;
   chk.onchange = function () { toggleLifeBlockDone(dKey, b); emit("life:changed"); };
   var main = document.createElement("div");
   main.innerHTML = "<div class='hwtitle'" + (done ? " style='text-decoration:line-through'" : "") + ">" + esc(s[1] + " " + s[0]) + "</div><div class='hwmeta'><span>🕒 " + fh(b[2]) + " – " + fh(b[3]) + " (" + dur(b[3] - b[2]) + ")</span><span class='hwtag " + (done ? "done" : "pending") + "'>" + (done ? "Accompli" : "À faire") + "</span></div>";
   card.appendChild(chk); card.appendChild(main);
   blocksBox.appendChild(card);
  });
 }

 var habitsBox = $("lifeHabitsList");
 if (!state.lifeData.habits.length) {
  habitsBox.innerHTML = "<div class='hwempty'>Aucune habitude quotidienne configurée. Crée-en une ou pioche dans la panoplie ci-dessous !</div>";
 } else {
  habitsBox.innerHTML = "";
  state.lifeData.habits.forEach(function (h) {
   var done = isLifeHabitDone(dKey, h.id), streak = computeHabitStreak(h.id);
   var card = document.createElement("article"); card.className = "hwcard";
   var chk = document.createElement("input"); chk.type = "checkbox"; chk.className = "hwcheck"; chk.checked = done;
   chk.onchange = function () { toggleLifeHabitDone(dKey, h.id); emit("life:changed"); };
   var main = document.createElement("div");
   main.innerHTML = "<div class='hwtitle'" + (done ? " style='text-decoration:line-through'" : "") + ">" + esc(h.icon + " " + h.name) + "</div><div class='hwmeta'><span class='streak-pill'>🔥 " + streak + " j de suite</span><span class='hwtag " + (done ? "done" : "pending") + "'>" + (done ? "Fait aujourd’hui" : "À faire") + "</span></div>";
   var acts = document.createElement("div"); acts.className = "hwacts";
   var edBtn = document.createElement("button"); edBtn.type = "button"; edBtn.textContent = "✏️";
   edBtn.setAttribute("aria-label", "Modifier " + h.name);
   edBtn.onclick = function () { openLifeHabitModal(h.id); };
   acts.appendChild(edBtn);
   card.appendChild(chk); card.appendChild(main); card.appendChild(acts);
   habitsBox.appendChild(card);
  });
 }

 var grid = $("lifePresetGrid");
 grid.innerHTML = "";
 LIFE_PRESETS.forEach(function (preset) {
  var card = document.createElement("div"); card.className = "life-preset-card";
  card.innerHTML = "<div class='life-preset-top'><span class='life-preset-ic' style='background:" + preset.color + ";color:" + fgOf(preset.color) + "'>" + esc(preset.icon) + "</span><strong>" + esc(preset.name) + "</strong></div><div class='life-preset-actions'><button type='button' data-add-plan>＋ Planning 7j</button><button type='button' data-add-hab>＋ Habitude</button></div>";
  card.querySelector("[data-add-plan]").onclick = function () {
   var catId = ensureLifePresetCategory(preset);
   emit("life:changed");
   emit("life:schedulePreset", { day: todayNum(), hour: 18, catId: catId });
  };
  card.querySelector("[data-add-hab]").onclick = function () { addLifeHabitFromPreset(preset); };
  grid.appendChild(card);
 });
}

function currentWeekDates() {
 var now = new Date(), mondayOffset = todayNum() - 1, res = [];
 for (var i = 0; i < 7; i++) {
  var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - mondayOffset + i);
  res.push({ day: i + 1, label: DN_LIFE[i].slice(0, 3), key: dateKey(d) });
 }
 return res;
}

export function renderLifeStats() {
 var week = currentWeekDates(), prog = todayLifeProgress();
 var totalWeekExpected = 0, totalWeekDone = 0, barsHtml = "";
 week.forEach(function (w) {
  var dayBlocks = state.lifeData.B.filter(function (b) { return b[0] === w.day && state.lifeData.S[b[1]]; });
  var doneBlocks = dayBlocks.filter(function (b) { return isLifeBlockDone(w.key, b); }).length;
  var doneHabits = state.lifeData.habits.filter(function (h) { return isLifeHabitDone(w.key, h.id); }).length;
  var expected = dayBlocks.length + state.lifeData.habits.length, done = doneBlocks + doneHabits;
  totalWeekExpected += expected; totalWeekDone += done;
  var pct = expected ? Math.round((done / expected) * 100) : 0;
  barsHtml += "<div class='life-day-bar'><div class='life-bar-track'><div class='life-bar-fill' style='height:" + pct + "%'></div></div><strong>" + w.label + "</strong><span>" + done + "/" + expected + "</span></div>";
 });
 var weekPct = totalWeekExpected ? Math.round((totalWeekDone / totalWeekExpected) * 100) : 0;
 var plannedHours = state.lifeData.B.reduce(function (a, b) { return a + (b[3] - b[2]); }, 0);
 $("lifeStatsSummary").innerHTML =
  "<div class='grade-stat'><strong>" + (prog.total ? prog.done + "/" + prog.total : "0") + "</strong><span>Accompli aujourd’hui</span></div>" +
  "<div class='grade-stat'><strong>" + weekPct + "%</strong><span>Régularité semaine (" + totalWeekDone + "/" + totalWeekExpected + ")</span></div>" +
  "<div class='grade-stat'><strong>" + (Math.round(plannedHours * 10) / 10) + " h</strong><span>Temps planifié (7 jours)</span></div>";
 $("lifeWeekBars").innerHTML = barsHtml;

 var breakdownHtml = "";
 Object.keys(state.lifeData.S).forEach(function (catId) {
  var s = state.lifeData.S[catId], blocks = state.lifeData.B.filter(function (b) { return b[1] === catId; });
  var hrs = blocks.reduce(function (a, b) { return a + (b[3] - b[2]); }, 0);
  breakdownHtml += "<div class='grade-row'><div><strong>" + esc(s[1] + " " + s[0]) + "</strong><small>" + blocks.length + " créneau(x) dans la semaine</small></div><strong>" + (Math.round(hrs * 10) / 10) + " h/sem</strong><span></span></div>";
 });
 state.lifeData.habits.forEach(function (h) {
  var doneDays = week.filter(function (w) { return isLifeHabitDone(w.key, h.id); }).length;
  breakdownHtml += "<div class='grade-row'><div><strong>" + esc(h.icon + " " + h.name) + "</strong><small>Habitude quotidienne · 🔥 " + computeHabitStreak(h.id) + " j de série</small></div><strong>" + doneDays + "/7 j</strong><span></span></div>";
 });
 $("lifeBreakdown").innerHTML = breakdownHtml || "<div class='grade-empty'>Ajoute des activités ou des habitudes pour voir ton bilan détaillé.</div>";
}

export function setupLifeControls() {
 $("lifeHabitAdd").onclick = function () { openLifeHabitModal(null); };
 $("lifeActivityAdd").onclick = function () { emit("life:schedulePreset", { day: todayNum(), hour: 18, catId: null }); };
 $("lifeHabitCancel").onclick = function () { $("dLifeHabit").close(); };
 $("lifeHabitDelete").onclick = function () {
  if (!lifeHabitEditId) return;
  var h = state.lifeData.habits.find(function (x) { return x.id === lifeHabitEditId; });
  if (h && confirm("Supprimer l’habitude « " + h.name + " » ?")) {
   state.lifeData.habits = state.lifeData.habits.filter(function (x) { return x.id !== lifeHabitEditId; });
   saveLifeData(); $("dLifeHabit").close(); emit("life:changed");
  }
 };
 $("lifeHabitForm").onsubmit = function (e) {
  e.preventDefault();
  var name = $("lifeHabitName").value.trim(), icon = $("lifeHabitIcon").value.trim() || "🌿", color = $("lifeHabitColor").value;
  if (!name) { $("lifeHabitError").textContent = "Donne un nom à cette habitude."; return; }
  if (lifeHabitEditId) {
   var h = state.lifeData.habits.find(function (x) { return x.id === lifeHabitEditId; });
   if (h) { h.name = name; h.icon = icon; h.color = color; }
  } else {
   state.lifeData.habits.push({ id: "hab-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name, icon: icon, color: color });
  }
  saveLifeData(); $("dLifeHabit").close(); emit("life:changed");
 };
}
