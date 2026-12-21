import { $, esc, fh, dur, fgOf, todayNum, dateKey } from "./utils";
import {
  state,
  LIFE_PRESETS,
  DN_LIFE,
  saveLifeData,
  isLifeBlockDone,
  toggleLifeBlockDone,
  isLifeHabitDone,
  toggleLifeHabitDone,
  todayLifeProgress,
  computeHabitStreak,
  emit,
  type LifePreset
} from "./store";

interface WeekDateItem {
  day: number;
  label: string;
  key: string;
}

let lifeHabitEditId: string | null = null;

function ensureLifePresetCategory(preset: LifePreset): string {
  if (!state.lifeData.S[preset.id]) {
    state.lifeData.S[preset.id] = [
      preset.name,
      preset.icon,
      preset.color,
      fgOf(preset.color),
      preset.anim || "bob"
    ];
    saveLifeData();
  }
  return preset.id;
}

function addLifeHabitFromPreset(preset: LifePreset): void {
  const exists = state.lifeData.habits.some(
    (h) => h.name.toLocaleLowerCase() === preset.name.toLocaleLowerCase()
  );
  if (exists) {
    alert("« " + preset.name + " » est déjà dans tes habitudes quotidiennes.");
    return;
  }
  state.lifeData.habits.push({
    id: "hab-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name: preset.name,
    icon: preset.icon,
    color: preset.color
  });
  saveLifeData();
  emit("life:changed");
}

function openLifeHabitModal(habitId?: string | null): void {
  const h = habitId ? state.lifeData.habits.find((x) => x.id === habitId) || null : null;
  lifeHabitEditId = h ? h.id : null;

  const title = $("lifeHabitDialogTitle");
  const iconIn = $<HTMLInputElement>("lifeHabitIcon");
  const nameIn = $<HTMLInputElement>("lifeHabitName");
  const colorIn = $<HTMLInputElement>("lifeHabitColor");
  const errEl = $("lifeHabitError");
  const delBtn = $("lifeHabitDelete");
  const dlg = $<HTMLDialogElement>("dLifeHabit");
  if (!iconIn || !nameIn || !colorIn || !dlg) return;

  if (title) title.textContent = h ? "✏️ Modifier l’habitude" : "＋ Habitude quotidienne";
  iconIn.value = h ? h.icon : "🌿";
  nameIn.value = h ? h.name : "";
  colorIn.value = h ? h.color : "#10B981";
  if (errEl) errEl.textContent = "";
  if (delBtn) delBtn.style.display = h ? "" : "none";
  dlg.showModal();
}

export function renderLifeHabits(): void {
  const blocksBox = $("lifeTodayBlocks");
  const habitsBox = $("lifeHabitsList");
  const grid = $("lifePresetGrid");
  if (!blocksBox || !habitsBox || !grid) return;

  const dKey = dateKey();
  const tDay = todayNum();
  const todayBlocks = state.lifeData.B.filter(
    (b) => b[0] === tDay && Boolean(state.lifeData.S[b[1]])
  ).sort((a, b) => a[2] - b[2]);

  if (!todayBlocks.length) {
    blocksBox.innerHTML =
      "<div class='hwempty'>Aucune activité planifiée pour aujourd’hui (" +
      DN_LIFE[tDay - 1] +
      "). Ajoute un créneau depuis le planning 7j ou la panoplie ci-dessous.</div>";
  } else {
    blocksBox.innerHTML = "";
    todayBlocks.forEach((b) => {
      const s = state.lifeData.S[b[1]];
      const done = isLifeBlockDone(dKey, b);
      const card = document.createElement("article");
      card.className = "hwcard";
      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.className = "hwcheck";
      chk.checked = done;
      chk.onchange = () => {
        toggleLifeBlockDone(dKey, b);
        emit("life:changed");
      };
      const main = document.createElement("div");
      main.innerHTML =
        "<div class='hwtitle'" +
        (done ? " style='text-decoration:line-through'" : "") +
        ">" +
        esc(s[1] + " " + s[0]) +
        "</div><div class='hwmeta'><span>🕒 " +
        fh(b[2]) +
        " – " +
        fh(b[3]) +
        " (" +
        dur(b[3] - b[2]) +
        ")</span><span class='hwtag " +
        (done ? "done" : "pending") +
        "'>" +
        (done ? "Accompli" : "À faire") +
        "</span></div>";
      card.appendChild(chk);
      card.appendChild(main);
      blocksBox.appendChild(card);
    });
  }

  if (!state.lifeData.habits.length) {
    habitsBox.innerHTML =
      "<div class='hwempty'>Aucune habitude quotidienne configurée. Crée-en une ou pioche dans la panoplie ci-dessous !</div>";
  } else {
    habitsBox.innerHTML = "";
    state.lifeData.habits.forEach((h) => {
      const done = isLifeHabitDone(dKey, h.id);
      const streak = computeHabitStreak(h.id);
      const card = document.createElement("article");
      card.className = "hwcard";
      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.className = "hwcheck";
      chk.checked = done;
      chk.onchange = () => {
        toggleLifeHabitDone(dKey, h.id);
        emit("life:changed");
      };
      const main = document.createElement("div");
      main.innerHTML =
        "<div class='hwtitle'" +
        (done ? " style='text-decoration:line-through'" : "") +
        ">" +
        esc(h.icon + " " + h.name) +
        "</div><div class='hwmeta'><span class='streak-pill'>🔥 " +
        streak +
        " j de suite</span><span class='hwtag " +
        (done ? "done" : "pending") +
        "'>" +
        (done ? "Fait aujourd’hui" : "À faire") +
        "</span></div>";
      const acts = document.createElement("div");
      acts.className = "hwacts";
      const edBtn = document.createElement("button");
      edBtn.type = "button";
      edBtn.textContent = "✏️";
      edBtn.setAttribute("aria-label", "Modifier " + h.name);
      edBtn.onclick = () => openLifeHabitModal(h.id);
      acts.appendChild(edBtn);
      card.appendChild(chk);
      card.appendChild(main);
      card.appendChild(acts);
      habitsBox.appendChild(card);
    });
  }

  grid.innerHTML = "";
  LIFE_PRESETS.forEach((preset) => {
    const card = document.createElement("div");
    card.className = "life-preset-card";
    card.innerHTML =
      "<div class='life-preset-top'><span class='life-preset-ic' style='background:" +
      preset.color +
      ";color:" +
      fgOf(preset.color) +
      "'>" +
      esc(preset.icon) +
      "</span><strong>" +
      esc(preset.name) +
      "</strong></div><div class='life-preset-actions'><button type='button' data-add-plan>＋ Planning 7j</button><button type='button' data-add-hab>＋ Habitude</button></div>";
    const addPlanBtn = card.querySelector<HTMLButtonElement>("[data-add-plan]");
    if (addPlanBtn) {
      addPlanBtn.onclick = () => {
        const catId = ensureLifePresetCategory(preset);
        emit("life:changed");
        emit("life:schedulePreset", { day: todayNum(), hour: 18, catId });
      };
    }
    const addHabBtn = card.querySelector<HTMLButtonElement>("[data-add-hab]");
    if (addHabBtn) {
      addHabBtn.onclick = () => addLifeHabitFromPreset(preset);
    }
    grid.appendChild(card);
  });
}

function currentWeekDates(): WeekDateItem[] {
  const now = new Date();
  const mondayOffset = todayNum() - 1;
  const res: WeekDateItem[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - mondayOffset + i);
    res.push({ day: i + 1, label: DN_LIFE[i].slice(0, 3), key: dateKey(d) });
  }
  return res;
}

export function renderLifeStats(): void {
  const sumBox = $("lifeStatsSummary");
  const barsBox = $("lifeWeekBars");
  const breakdownBox = $("lifeBreakdown");
  if (!sumBox || !barsBox || !breakdownBox) return;

  const week = currentWeekDates();
  const prog = todayLifeProgress();
  let totalWeekExpected = 0;
  let totalWeekDone = 0;
  let barsHtml = "";

  week.forEach((w) => {
    const dayBlocks = state.lifeData.B.filter(
      (b) => b[0] === w.day && Boolean(state.lifeData.S[b[1]])
    );
    const doneBlocks = dayBlocks.filter((b) => isLifeBlockDone(w.key, b)).length;
    const doneHabits = state.lifeData.habits.filter((h) => isLifeHabitDone(w.key, h.id)).length;
    const expected = dayBlocks.length + state.lifeData.habits.length;
    const done = doneBlocks + doneHabits;
    totalWeekExpected += expected;
    totalWeekDone += done;
    const pct = expected ? Math.round((done / expected) * 100) : 0;
    barsHtml +=
      "<div class='life-day-bar'><div class='life-bar-track'><div class='life-bar-fill' style='height:" +
      pct +
      "%'></div></div><strong>" +
      w.label +
      "</strong><span>" +
      done +
      "/" +
      expected +
      "</span></div>";
  });

  const weekPct = totalWeekExpected ? Math.round((totalWeekDone / totalWeekExpected) * 100) : 0;
  const plannedHours = state.lifeData.B.reduce((a, b) => a + (b[3] - b[2]), 0);
  sumBox.innerHTML =
    "<div class='grade-stat'><strong>" +
    (prog.total ? prog.done + "/" + prog.total : "0") +
    "</strong><span>Accompli aujourd’hui</span></div>" +
    "<div class='grade-stat'><strong>" +
    weekPct +
    "%</strong><span>Régularité semaine (" +
    totalWeekDone +
    "/" +
    totalWeekExpected +
    ")</span></div>" +
    "<div class='grade-stat'><strong>" +
    Math.round(plannedHours * 10) / 10 +
    " h</strong><span>Temps planifié (7 jours)</span></div>";
  barsBox.innerHTML = barsHtml;

  let breakdownHtml = "";
  Object.keys(state.lifeData.S).forEach((catId) => {
    const s = state.lifeData.S[catId];
    const blocks = state.lifeData.B.filter((b) => b[1] === catId);
    const hrs = blocks.reduce((a, b) => a + (b[3] - b[2]), 0);
    breakdownHtml +=
      "<div class='grade-row'><div><strong>" +
      esc(s[1] + " " + s[0]) +
      "</strong><small>" +
      blocks.length +
      " créneau(x) dans la semaine</small></div><strong>" +
      Math.round(hrs * 10) / 10 +
      " h/sem</strong><span></span></div>";
  });
  state.lifeData.habits.forEach((h) => {
    const doneDays = week.filter((w) => isLifeHabitDone(w.key, h.id)).length;
    breakdownHtml +=
      "<div class='grade-row'><div><strong>" +
      esc(h.icon + " " + h.name) +
      "</strong><small>Habitude quotidienne · 🔥 " +
      computeHabitStreak(h.id) +
      " j de série</small></div><strong>" +
      doneDays +
      "/7 j</strong><span></span></div>";
  });
  breakdownBox.innerHTML =
    breakdownHtml ||
    "<div class='grade-empty'>Ajoute des activités ou des habitudes pour voir ton bilan détaillé.</div>";
}

export function setupLifeControls(): void {
  const addHab = $("lifeHabitAdd");
  const addAct = $("lifeActivityAdd");
  const cancelBtn = $("lifeHabitCancel");
  const delBtn = $("lifeHabitDelete");
  const form = $<HTMLFormElement>("lifeHabitForm");

  if (addHab) addHab.onclick = () => openLifeHabitModal(null);
  if (addAct) addAct.onclick = () => emit("life:schedulePreset", { day: todayNum(), hour: 18, catId: null });
  if (cancelBtn) cancelBtn.onclick = () => $<HTMLDialogElement>("dLifeHabit")?.close();

  if (delBtn) {
    delBtn.onclick = () => {
      if (!lifeHabitEditId) return;
      const h = state.lifeData.habits.find((x) => x.id === lifeHabitEditId);
      if (h && confirm("Supprimer l’habitude « " + h.name + " » ?")) {
        const idToRemove = lifeHabitEditId;
        state.lifeData.habits = state.lifeData.habits.filter((x) => x.id !== idToRemove);
        saveLifeData();
        $<HTMLDialogElement>("dLifeHabit")?.close();
        emit("life:changed");
      }
    };
  }

  if (form) {
    form.onsubmit = (e) => {
      e.preventDefault();
      const name = $<HTMLInputElement>("lifeHabitName")?.value.trim() || "";
      const icon = $<HTMLInputElement>("lifeHabitIcon")?.value.trim() || "🌿";
      const color = $<HTMLInputElement>("lifeHabitColor")?.value || "#10B981";
      const errEl = $("lifeHabitError");
      if (!name) {
        if (errEl) errEl.textContent = "Donne un nom à cette habitude.";
        return;
      }
      if (lifeHabitEditId) {
        const h = state.lifeData.habits.find((x) => x.id === lifeHabitEditId);
        if (h) {
          h.name = name;
          h.icon = icon;
          h.color = color;
        }
      } else {
        state.lifeData.habits.push({
          id: "hab-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          name,
          icon,
          color
        });
      }
      saveLifeData();
      $<HTMLDialogElement>("dLifeHabit")?.close();
      emit("life:changed");
    };
  }
}
