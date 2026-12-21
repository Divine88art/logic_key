import { $, esc, fh, dur, t2s, s2t, fgOf, todayNum, dateKey, niceDate } from "./utils";
import {
  state,
  isLife,
  activeDays,
  activeS,
  activeB,
  saveActive,
  loadSchedule,
  loadLifeData,
  SCHOOL_KEY,
  LIFE_KEY,
  LIFE_PRESETS,
  getAcademicSubjects,
  subjectName,
  homeworkCounts,
  nextClassInfo,
  countdownText,
  getSlotStatus,
  isLifeBlockDone,
  toggleLifeBlockDone,
  emit,
  type ScheduleBlock,
  type SubjectMap,
  type SubjectTuple
} from "./store";
import {
  getActiveHoliday,
  getHolidayResumeInfo,
  getActiveExamWeek,
  getUpcomingExamWeek,
  getQuizAlertForSubject,
  openEventsModal,
  type HolidayEvent,
  type ExamWeekEvent,
  type UpcomingExamInfo,
  type ExamDayKey
} from "./events";
import { openPrintModal } from "./pdfExport";

let T0 = 7;
let T1 = 19;
let hk = "";
let ed = -1;

const PAL: readonly string[] = [
  "#10B981",
  "#06B6D4",
  "#3B82F6",
  "#8B5CF6",
  "#F59E0B",
  "#EC4899",
  "#E76F51",
  "#16A085"
];
const EXAM_DAY_KEYS: readonly ExamDayKey[] = ["1", "2", "3", "4"];

export const mobileQuery: MediaQueryList = window.matchMedia("(max-width: 720px)");

export function setDisplayMode(e: MediaQueryList | MediaQueryListEvent): void {
  const mobile = e.matches;
  const tb = $("tabs");
  document.documentElement.classList.toggle("mobile", mobile);
  document.body.dataset.display = mobile ? "mobile" : "desktop";
  if (!tb) return;
  tb.setAttribute("aria-hidden", mobile ? "false" : "true");
  if (mobile) {
    const active = tb.querySelector<HTMLElement>(".on");
    if (active) {
      requestAnimationFrame(() => {
        active.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
      });
    }
  }
}

function burst(x: number, y: number, em: string): void {
  for (let i = 0; i < 9; i++) {
    const s = document.createElement("span");
    const a = Math.random() * 6.28;
    const r = 50 + Math.random() * 70;
    s.className = "burst";
    s.textContent = em;
    s.style.cssText =
      "left:" +
      x +
      "px;top:" +
      y +
      "px;--dx:" +
      Math.cos(a) * r +
      "px;--dy:" +
      (Math.sin(a) * r - 30) +
      "px;--r:" +
      (Math.random() * 360 - 180) +
      "deg";
    document.body.appendChild(s);
    setTimeout(() => {
      s.remove();
    }, 950);
  }
}

function subjectMetaForCard(subjectId: string): SubjectTuple {
  if (state.S[subjectId] && !(subjectId === "tp" && !state.S.mel)) return state.S[subjectId];
  const ac = getAcademicSubjects().find((x) => x.id === subjectId);
  if (ac) return [ac.name, ac.icon, ac.color, fgOf(ac.color), "bob"];
  return [subjectName(subjectId), "📝", "#3B6FE0", "#fff", "bob"];
}

function renderModeBanner(
  holiday: HolidayEvent | null,
  examWeek: ExamWeekEvent | null,
  upcomingExam: UpcomingExamInfo | null,
  todayStr: string
): void {
  const ban = $("scheduleModeBanner");
  if (!ban) return;
  if (isLife()) {
    ban.hidden = true;
    return;
  }

  if (holiday) {
    const resInfo = getHolidayResumeInfo(holiday, todayStr || dateKey());
    ban.hidden = false;
    const resumeCopy = resInfo
      ? "Reprise prévue le " +
        esc(niceDate(resInfo.resumeDate)) +
        " (" +
        (resInfo.daysRemaining === 1 ? "demain" : "dans " + resInfo.daysRemaining + " jours") +
        "). "
      : "";
    ban.innerHTML =
      "<div><strong>🏖️ " +
      esc(holiday.label) +
      " — Emploi du temps scolaire en pause</strong><span>" +
      resumeCopy +
      "Tes journées sont libres pour l’Univers 2 !</span></div><button type='button' id='banEvBtn'>🗓️ Gérer</button>";
    const btn = $("banEvBtn");
    if (btn) btn.onclick = () => openEventsModal(holiday.id);
  } else if (examWeek) {
    ban.hidden = false;
    ban.innerHTML =
      "<div><strong>📝 Mode Compositions · " +
      esc(examWeek.label) +
      "</strong><span>Du " +
      esc(niceDate(examWeek.startDate)) +
      " au " +
      esc(niceDate(examWeek.endDate)) +
      " (Lundi → Jeudi). Planning standard suspendu.</span></div><button type='button' id='banEvBtn'>🗓️ Modifier</button>";
    const btn = $("banEvBtn");
    if (btn) btn.onclick = () => openEventsModal(examWeek.id);
  } else if (upcomingExam && upcomingExam.daysRemaining <= 14) {
    ban.hidden = false;
    ban.innerHTML =
      "<div><strong>⏳ J-" +
      upcomingExam.daysRemaining +
      " avant « " +
      esc(upcomingExam.event.label) +
      " »</strong><span>Session du " +
      esc(niceDate(upcomingExam.event.startDate)) +
      " au " +
      esc(niceDate(upcomingExam.event.endDate)) +
      ".</span></div><button type='button' id='banEvBtn'>🗓️ Voir</button>";
    const btn = $("banEvBtn");
    if (btn) btn.onclick = () => openEventsModal(upcomingExam.event.id);
  } else {
    ban.hidden = true;
  }
}

export function renderSchedule(): void {
  const curS = activeS();
  const curB = activeB();
  const days = activeDays();
  const todayStr = dateKey();
  const holiday = !isLife() ? getActiveHoliday(todayStr) : null;
  const examWeek = !isLife() && !holiday ? getActiveExamWeek(todayStr) : null;
  const upcomingExam = !isLife() && !holiday && !examWeek ? getUpcomingExamWeek(todayStr) : null;

  renderModeBanner(holiday, examWeek, upcomingExam, todayStr);

  const tl = $("tl");
  const tb = $("tabs");
  const lg = $("l");
  if (!tl || !tb || !lg) return;
  const td = todayNum();
  tl.classList.toggle("is-paused", Boolean(holiday));

  if (examWeek) {
    const examDays = ["Lundi", "Mardi", "Mercredi", "Jeudi"];
    if (state.sel < 1 || state.sel > 4) state.sel = td >= 1 && td <= 4 ? td : 1;
    const examBlocks: ScheduleBlock[] = [];
    EXAM_DAY_KEYS.forEach((dk) => {
      examWeek.days[dk].forEach((item) => {
        examBlocks.push([Number(dk), item.subjectId, item.start, item.end]);
      });
    });

    T0 = 7;
    T1 = 19;
    examBlocks.forEach((b) => {
      T0 = Math.min(T0, Math.floor(b[2]));
      T1 = Math.max(T1, Math.ceil(b[3]));
    });
    tl.style.setProperty("--rows", String(T1 - T0));
    tl.classList.remove("cols-6", "cols-7");
    tl.classList.add("cols-4");

    let eh = "<div class='dh'></div>";
    examDays.forEach((n, i) => {
      eh +=
        "<div class='dh" +
        (td === i + 1 ? " today" : "") +
        (state.sel === i + 1 ? " on" : "") +
        "' data-d='" +
        (i + 1) +
        "'>" +
        n +
        "</div>";
    });
    eh += "<div class='gut'>";
    for (let i = T0; i < T1; i++) eh += "<div class='hl'>" + i + "h</div>";
    eh += "</div>";
    for (let d = 1; d <= 4; d++) {
      eh +=
        "<div class='col" +
        (td === d ? " today" : "") +
        (state.sel === d ? " on" : "") +
        "' data-d='" +
        d +
        "'></div>";
    }
    tl.innerHTML = eh;

    examBlocks.forEach((b, idx) => {
      const sm = subjectMetaForCard(b[1]);
      const isShort = b[3] - b[2] <= 0.75;
      const el = document.createElement("div");
      el.className = "b exam-card" + (isShort ? " is-short" : "");
      el.style.cssText =
        "--c:" +
        sm[2] +
        ";--f:" +
        sm[3] +
        ";top:calc(" +
        (b[2] - T0) +
        "*var(--h) + 2px);height:calc(" +
        (b[3] - b[2]) +
        "*var(--h) - 4px);animation-delay:" +
        idx * 0.06 +
        "s";
      el.innerHTML =
        "<span class='ic " +
        sm[4] +
        "'>" +
        esc(sm[1]) +
        "</span><div class='t'><b>" +
        esc(sm[0]) +
        "</b><span>" +
        fh(b[2]) +
        " – " +
        fh(b[3]) +
        "</span><span class='subbadge'>📝 Épreuve</span></div>";
      el.onclick = () => openEventsModal(examWeek.id);
      const col = tl.querySelector(".col[data-d='" + b[0] + "']");
      if (col) col.appendChild(el);
    });

    tb.innerHTML = "";
    examDays.forEach((n, i) => {
      const x = document.createElement("button");
      x.textContent = n.slice(0, 3);
      x.className = state.sel === i + 1 ? "on" : "";
      x.onclick = () => {
        state.sel = i + 1;
        Array.from(tb.children).forEach((y, j) => {
          y.className = j === i ? "on" : "";
        });
        tl.querySelectorAll<HTMLElement>(".dh[data-d],.col").forEach((y) => {
          y.classList.toggle("on", Number(y.dataset.d) === state.sel);
        });
      };
      tb.appendChild(x);
    });
    lg.innerHTML = "";
    hk = "";
    tick();
    return;
  }

  const numDays = days.length;
  if (state.sel < 1 || state.sel > numDays) state.sel = 1;

  T0 = 7;
  T1 = 19;
  curB.forEach((b) => {
    T0 = Math.min(T0, Math.floor(b[2]));
    T1 = Math.max(T1, Math.ceil(b[3]));
  });
  tl.style.setProperty("--rows", String(T1 - T0));
  tl.classList.remove("cols-4");
  tl.classList.toggle("cols-6", numDays === 6);
  tl.classList.toggle("cols-7", numDays === 7);

  let h = "<div class='dh'></div>";
  days.forEach((n, i) => {
    h +=
      "<div class='dh" +
      (td === i + 1 ? " today" : "") +
      (state.sel === i + 1 ? " on" : "") +
      "' data-d='" +
      (i + 1) +
      "'>" +
      n +
      "</div>";
  });
  h += "<div class='gut'>";
  for (let j = T0; j < T1; j++) h += "<div class='hl'>" + j + "h</div>";
  h += "</div>";
  for (let cDay = 1; cDay <= numDays; cDay++) {
    h +=
      "<div class='col" +
      (td === cDay ? " today" : "") +
      (state.sel === cDay ? " on" : "") +
      "' data-d='" +
      cDay +
      "'></div>";
  }
  tl.innerHTML = h;

  let k = 0;
  const counts = homeworkCounts();
  const tKey = dateKey();

  curB.forEach((b, i) => {
    const s = curS[b[1]];
    if (!s) return;
    const isShort = b[3] - b[2] <= 0.75;
    const e = document.createElement("div");
    e.className = "b" + (b[1] === "free" ? " free" : "") + (isShort ? " is-short" : "");
    e.style.cssText =
      "--c:" +
      s[2] +
      ";--f:" +
      s[3] +
      ";top:calc(" +
      (b[2] - T0) +
      "*var(--h) + 2px);height:calc(" +
      (b[3] - b[2]) +
      "*var(--h) - 4px);animation-delay:" +
      k++ * 0.06 +
      "s";
    const info = nextClassInfo(b[1], curB);

    if (!isLife()) {
      const count = counts[b[1]] || 0;
      const quiz = getQuizAlertForSubject(b[1], todayStr);
      const quizHtml = quiz ? "<span class='quiz-badge'>⚡ Interro</span>" : "";
      e.innerHTML =
        "<span class='ic " +
        s[4] +
        "'>" +
        esc(s[1]) +
        "</span><div class='t'><b>" +
        esc(s[0]) +
        "</b><span>" +
        fh(b[2]) +
        " – " +
        fh(b[3]) +
        "</span><div><span class='subbadge " +
        (count ? "" : "none") +
        "'>" +
        (count ? count + " devoir" + (count > 1 ? "s" : "") + " à faire" : "Aucun devoir") +
        "</span>" +
        quizHtml +
        "</div><span class='next-subject'>" +
        esc(countdownText(info)) +
        "</span></div>";
    } else {
      const isTodayBlock = b[0] === td;
      const doneToday = isTodayBlock && isLifeBlockDone(tKey, b);
      e.innerHTML =
        "<span class='ic " +
        s[4] +
        "'>" +
        esc(s[1]) +
        "</span><div class='t'><b>" +
        esc(s[0]) +
        "</b><span>" +
        fh(b[2]) +
        " – " +
        fh(b[3]) +
        "</span>" +
        (isTodayBlock
          ? "<button type='button' class='life-done-btn" +
            (doneToday ? " checked" : "") +
            "'>" +
            (doneToday ? "✅ Fait" : "○ Fait") +
            "</button>"
          : "<span class='next-subject'>" + esc(countdownText(info)) + "</span>") +
        "</div>";
      if (isTodayBlock) {
        const doneBtn = e.querySelector<HTMLButtonElement>(".life-done-btn");
        if (doneBtn) {
          doneBtn.onclick = (ev) => {
            ev.stopPropagation();
            toggleLifeBlockDone(tKey, b);
            emit("life:changed");
          };
        }
      }
    }

    const icEl = e.querySelector<HTMLElement>(".ic");
    if (icEl) {
      icEl.onclick = (ev) => {
        ev.stopPropagation();
        burst(ev.clientX, ev.clientY, s[1]);
      };
    }
    e.onclick = (ev) => {
      ev.stopPropagation();
      openSlotModal(i);
    };
    const targetCol = tl.querySelector(".col[data-d='" + b[0] + "']");
    if (targetCol) targetCol.appendChild(e);
  });

  tl.querySelectorAll<HTMLElement>(".col[data-d]").forEach((col) => {
    const dayNum = Number(col.dataset.d);
    if (!col.children.length && (isLife() || dayNum === 6)) {
      const hint = document.createElement("div");
      hint.className = "col-empty-hint";
      hint.textContent =
        dayNum === 6 && !isLife()
          ? "➕ Cliquer pour ajouter un cours / TD"
          : "➕ Cliquer pour planifier";
      col.appendChild(hint);
    }
    col.onclick = (ev) => {
      const target = ev.target as Element | null;
      if (target?.closest(".b")) return;
      const rect = col.getBoundingClientRect();
      const relY = Math.max(0, ev.clientY - rect.top);
      const rowPx = rect.height / Math.max(1, T1 - T0);
      const clickedHour = Math.min(T1 - 1, Math.max(T0, Math.floor(T0 + relY / rowPx)));
      openSlotModal(-1, dayNum, clickedHour);
    };
  });

  tb.innerHTML = "";
  tb.setAttribute("role", "tablist");
  tb.setAttribute("aria-label", "Choisir le jour à afficher");
  days.forEach((n, i) => {
    const x = document.createElement("button");
    x.textContent = n.slice(0, 3);
    x.className = state.sel === i + 1 ? "on" : "";
    x.setAttribute("role", "tab");
    x.setAttribute("aria-label", n);
    x.setAttribute("aria-selected", state.sel === i + 1 ? "true" : "false");
    x.onclick = () => {
      state.sel = i + 1;
      Array.from(tb.children).forEach((y, j) => {
        const on = j === i;
        y.className = on ? "on" : "";
        y.setAttribute("aria-selected", on ? "true" : "false");
      });
      tl.querySelectorAll<HTMLElement>(".dh[data-d],.col").forEach((y) => {
        y.classList.toggle("on", Number(y.dataset.d) === state.sel);
      });
      if (mobileQuery.matches) {
        x.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
      }
    };
    tb.appendChild(x);
  });

  lg.innerHTML = "";
  Object.keys(curS).forEach((q) => {
    if (q === "free") return;
    const s = curS[q];
    const c = document.createElement("span");
    c.className = "chip";
    c.style.cssText = "background:" + s[2] + ";color:" + s[3];
    c.textContent = s[1] + " " + s[0];
    lg.appendChild(c);
  });
  hk = "";
  tick();
}

export function tick(): void {
  const H = $("hero");
  const tl = $("tl");
  if (!H || !tl) return;
  const todayStr = dateKey();

  if (!isLife()) {
    const holiday = getActiveHoliday(todayStr);
    if (holiday) {
      const resInfo = getHolidayResumeInfo(holiday, todayStr);
      const resumeCopy = resInfo
        ? "Reprise des cours le " +
          esc(niceDate(resInfo.resumeDate)) +
          " (" +
          (resInfo.daysRemaining === 1 ? "demain" : "dans " + resInfo.daysRemaining + " jours") +
          ") · "
        : "";
      H.innerHTML =
        "<div class='hero' style='background:linear-gradient(135deg,#06B6D4,#3B82F6);color:#fff'><div class='big'>🏖️</div><div class='grow'><div class='lab'>MODE CONGÉS</div><h2>" +
        esc(holiday.label) +
        "</h2><p>" +
        resumeCopy +
        "Appui long sur la capsule = Univers Libre</p></div></div>";
      hk = "";
      document.querySelector(".now")?.remove();
      emit("tick");
      return;
    }

    const examWeek = getActiveExamWeek(todayStr);
    if (examWeek) {
      const examS: SubjectMap = {};
      const examB: ScheduleBlock[] = [];
      EXAM_DAY_KEYS.forEach((dk) => {
        examWeek.days[dk].forEach((item) => {
          examS[item.subjectId] = subjectMetaForCard(item.subjectId);
          examB.push([Number(dk), item.subjectId, item.start, item.end]);
        });
      });
      const exStatus = getSlotStatus(examS, examB, ["Lundi", "Mardi", "Mercredi", "Jeudi"]);
      const eb = exStatus.cur || exStatus.nx;
      if (exStatus.empty || !eb) {
        H.innerHTML =
          "<div class='hero' style='background:var(--card);color:var(--tx)'><div class='big'>📝</div><div class='grow'><div class='lab'>MODE COMPOSITIONS</div><h2>" +
          esc(examWeek.label) +
          "</h2><p>Aucune épreuve planifiée.</p></div></div>";
      } else {
        const en = new Date();
        const et = en.getHours() + en.getMinutes() / 60;
        const es = examS[eb[1]];
        H.innerHTML =
          "<div class='hero' style='background:linear-gradient(135deg," +
          es[2] +
          "," +
          es[2] +
          "cc);color:" +
          es[3] +
          "'><div class='big'>📝</div><div class='grow'><div class='lab'>" +
          (exStatus.cur ? "<span class='dot'></span>ÉPREUVE EN COURS" : "PROCHAINE ÉPREUVE") +
          "</div><h2>" +
          esc(es[0]) +
          "</h2><p>" +
          (exStatus.cur
            ? "Encore " + dur(eb[3] - et) + " · fin à " + fh(eb[3])
            : "Dans " + dur(exStatus.best) + " · " + fh(eb[2]) + " – " + fh(eb[3])) +
          "</p></div></div>";
      }
      hk = "";
      emit("tick");
      return;
    }
  }

  const curS = activeS();
  const curB = activeB();
  const days = activeDays();
  const status = getSlotStatus(curS, curB, days);
  const b = status.cur || status.nx;
  if (status.empty || !b) {
    H.innerHTML = isLife()
      ? "<div class='hero' style='background:var(--card);color:var(--tx)'><div class='big'>🌿</div><div class='grow'><div class='lab'>LIBRE &amp; HABITUDES</div><h2>Planning 7 jours vierge</h2><p>Clique sur un jour de la grille, sur ➕ ou va dans « Habitudes &amp; Suivi » pour planifier librement tes activités.</p></div></div>"
      : "<div class='hero' style='background:var(--card);color:var(--tx)'><div class='big'>📅</div><div class='grow'><div class='lab'>EMPLOI DU TEMPS</div><h2>Aucun cours programmé</h2><p>Ajoute un cours avec le bouton ➕ ou en cliquant sur la grille.</p></div></div>";
    hk = "";
    emit("tick");
    return;
  }

  const n = new Date();
  const d = todayNum();
  const t = n.getHours() + n.getMinutes() / 60;
  const cur = status.cur;
  const best = status.best;
  const s = curS[b[1]];
  const key = (isLife() ? "L" : "S") + (cur ? "c" : "n") + b.join();
  if (key !== hk) {
    hk = key;
    H.innerHTML =
      "<div class='hero' style='background:linear-gradient(135deg," +
      s[2] +
      "," +
      s[2] +
      "cc);color:" +
      s[3] +
      "'><div class='big'>" +
      esc(s[1]) +
      "</div><div class='grow'><div class='lab'>" +
      (cur ? "<span class='dot'></span>EN COURS" : "À SUIVRE") +
      "</div><h2>" +
      esc(s[0]) +
      "</h2><p id='pt'></p>" +
      (cur ? "<div class='pb'><div id='pf'></div></div>" : "") +
      "</div></div>";
  }
  const p = $("pt");
  if (p) {
    if (cur) {
      p.textContent = "Encore " + dur(b[3] - t) + " · fin à " + fh(b[3]);
      const pf = $("pf");
      if (pf) pf.style.width = ((t - b[2]) / (b[3] - b[2])) * 100 + "%";
    } else {
      p.textContent =
        "Dans " +
        dur(best) +
        " · " +
        (best >= 24 || b[0] !== d ? days[b[0] - 1] + " " : "") +
        fh(b[2]) +
        " – " +
        fh(b[3]);
    }
  }
  document.querySelector(".now")?.remove();
  const c = tl.querySelector(".col.today");
  if (c && t >= T0 && t < T1) {
    const o = document.createElement("div");
    o.className = "now";
    o.style.top = "calc(" + (t - T0) + "*var(--h))";
    c.appendChild(o);
  }
  emit("tick");
}

function syncCustomActivityVisibility(): void {
  const wrap = $("bCustomWrap");
  const selEl = $<HTMLSelectElement>("bs");
  if (!wrap || !selEl) return;
  wrap.hidden = !isLife() || selEl.value !== "__custom__";
}

export function openSlotModal(
  i: number,
  presetDay?: number,
  presetStart?: number,
  presetCatId?: string | null
): void {
  const curS = activeS();
  const curB = activeB();
  const days = activeDays();
  const keys = Object.keys(curS);
  if (!isLife() && !keys.length) {
    alert("Ajoute d’abord une matière dans 🎨.");
    $("mat")?.click();
    return;
  }

  const bsLab = $("bsLab");
  const bs = $<HTMLSelectElement>("bs");
  const bd = $<HTMLSelectElement>("bd");
  const bt = $("bt");
  const b1 = $<HTMLInputElement>("b1");
  const b2 = $<HTMLInputElement>("b2");
  const bIcon = $<HTMLInputElement>("bCustomIcon");
  const bName = $<HTMLInputElement>("bCustomName");
  const bColor = $<HTMLInputElement>("bCustomColor");
  const be = $("be");
  const bdl = $("bdl");
  const dlg = $<HTMLDialogElement>("dB");
  if (!bs || !bd || !b1 || !b2 || !dlg) return;

  if (bsLab) bsLab.textContent = isLife() ? "Activité" : "Matière";
  if (!isLife()) {
    bs.innerHTML = keys
      .map((k) => "<option value='" + esc(k) + "'>" + esc(curS[k][1]) + " " + esc(curS[k][0]) + "</option>")
      .join("");
  } else {
    let optsHtml = "";
    if (keys.length) {
      optsHtml +=
        "<optgroup label='Mes activités'>" +
        keys
          .map(
            (k) =>
              "<option value='" +
              esc(k) +
              "'>" +
              esc(curS[k][1]) +
              " " +
              esc(curS[k][0]) +
              "</option>"
          )
          .join("") +
        "</optgroup>";
    }
    optsHtml += "<option value='__custom__'>➕ Créer une activité libre…</option>";
    const unusedPresets = LIFE_PRESETS.filter((p) => !curS[p.id]);
    if (unusedPresets.length) {
      optsHtml +=
        "<optgroup label='Panoplie prête à l’emploi'>" +
        unusedPresets
          .map(
            (p) =>
              "<option value='preset:" +
              esc(p.id) +
              "'>" +
              esc(p.icon + " " + p.name) +
              "</option>"
          )
          .join("") +
        "</optgroup>";
    }
    bs.innerHTML = optsHtml;
  }

  bd.innerHTML = days
    .map((n, j) => "<option value='" + (j + 1) + "'>" + n + "</option>")
    .join("");
  ed = i;

  const dDay =
    presetDay !== undefined && presetDay >= 1 && presetDay <= days.length
      ? presetDay
      : state.sel;
  const dStart = presetStart !== undefined && Number.isFinite(presetStart) ? presetStart : 8;
  const dEnd = Math.min(23.5, dStart + 2);
  const dCat =
    presetCatId && curS[presetCatId]
      ? presetCatId
      : keys.length
        ? keys[0]
        : "__custom__";
  const b: ScheduleBlock = i >= 0 ? curB[i] : [dDay, dCat, dStart, dEnd];

  if (bt) {
    bt.textContent =
      i >= 0
        ? isLife()
          ? "✏️ Modifier l’activité"
          : "✏️ Modifier le cours"
        : isLife()
          ? "➕ Ajouter une activité"
          : "➕ Ajouter un cours";
  }
  bs.value = b[1];
  bd.value = String(b[0]);
  b1.value = t2s(b[2]);
  b2.value = t2s(b[3]);
  if (bIcon) bIcon.value = "🌿";
  if (bName) bName.value = "";
  if (bColor) bColor.value = PAL[Math.floor(Math.random() * PAL.length)];
  if (be) be.textContent = "";
  if (bdl) bdl.style.display = i >= 0 ? "" : "none";
  syncCustomActivityVisibility();
  dlg.showModal();
}

export function setupScheduleControls(): void {
  if (typeof mobileQuery.addEventListener === "function") {
    mobileQuery.addEventListener("change", setDisplayMode);
  }

  const bs = $<HTMLSelectElement>("bs");
  const add = $("add");
  const bcx = $("bcx");
  const bdl = $("bdl");
  const bsv = $("bsv");
  const mat = $("mat");
  const madd = $("madd");
  const ml = $("ml");
  const mok = $("mok");
  const mrs = $("mrs");
  const prt = $("prt");
  const th = $("th");

  if (bs) bs.onchange = syncCustomActivityVisibility;
  if (add) add.onclick = () => openSlotModal(-1);
  if (bcx) bcx.onclick = () => $<HTMLDialogElement>("dB")?.close();
  if (bdl) {
    bdl.onclick = () => {
      activeB().splice(ed, 1);
      saveActive();
      $<HTMLDialogElement>("dB")?.close();
      emit("schedule:changed");
    };
  }
  if (bsv) {
    bsv.onclick = () => {
      const curS = activeS();
      const curB = activeB();
      const d = Number($<HTMLSelectElement>("bd")?.value);
      const s = s2t($<HTMLInputElement>("b1")?.value || "");
      const e = s2t($<HTMLInputElement>("b2")?.value || "");
      let k = $<HTMLSelectElement>("bs")?.value || "";
      const be = $("be");

      if (Number.isNaN(s) || Number.isNaN(e)) {
        if (be) be.textContent = "Choisis une heure de début et de fin.";
        return;
      }
      if (e <= s) {
        if (be) be.textContent = "La fin doit être après le début.";
        return;
      }

      if (isLife() && k === "__custom__") {
        const nameEl = $<HTMLInputElement>("bCustomName");
        const name = nameEl?.value.trim() || "";
        const icon = $<HTMLInputElement>("bCustomIcon")?.value.trim() || "🌿";
        const color = $<HTMLInputElement>("bCustomColor")?.value || "#10B981";
        if (!name) {
          if (be) be.textContent = "Donne un nom à cette activité.";
          nameEl?.focus();
          return;
        }
        k = "act-" + Date.now().toString(36) + Math.floor(Math.random() * 999);
        curS[k] = [name, icon, color, fgOf(color), "bob"];
      } else if (isLife() && k.startsWith("preset:")) {
        const pid = k.slice(7);
        const preset = LIFE_PRESETS.find((p) => p.id === pid);
        if (!preset) {
          if (be) be.textContent = "Activité introuvable.";
          return;
        }
        if (!curS[preset.id]) {
          curS[preset.id] = [
            preset.name,
            preset.icon,
            preset.color,
            fgOf(preset.color),
            preset.anim || "bob"
          ];
        }
        k = preset.id;
      }

      const o = curB.find((b, j) => j !== ed && b[0] === d && s < b[3] && e > b[2]);
      if (o) {
        if (be) {
          be.textContent =
            "Ce créneau chevauche : " + curS[o[1]][0] + " (" + fh(o[2]) + " – " + fh(o[3]) + ")";
        }
        return;
      }
      const nb: ScheduleBlock = [d, k, s, e];
      if (ed >= 0) curB[ed] = nb;
      else curB.push(nb);
      saveActive();
      state.sel = d;
      $<HTMLDialogElement>("dB")?.close();
      emit("schedule:changed");
    };
  }

  function row(k: string, s: [string, string, string]): string {
    return (
      "<div class='mr' data-k='" +
      esc(k) +
      "'><input class='me' maxlength='4' value=\"" +
      esc(s[1]) +
      "\"><input class='mn' placeholder='Nom' value=\"" +
      esc(s[0]) +
      "\"><input class='mc' type='color' value='" +
      esc(s[2]) +
      "'><button type='button' class='mx' title='Supprimer'>🗑️</button></div>"
    );
  }

  if (mat && ml) {
    mat.onclick = () => {
      const curS = activeS();
      const mt = $("mt");
      const ms = $("ms");
      if (mt) mt.textContent = isLife() ? "🎨 Mes activités (7j)" : "🎨 Mes matières";
      if (ms) {
        ms.textContent = isLife()
          ? "Ajoute ou personnalise les catégories de ton planning 7 jours."
          : "Change le nom, l'emoji ou la couleur, ajoute-en de nouvelles.";
      }
      ml.innerHTML = Object.keys(curS)
        .filter((k) => k !== "free")
        .map((k) => row(k, [curS[k][0], curS[k][1], curS[k][2]]))
        .join("");
      $<HTMLDialogElement>("dM")?.showModal();
    };
  }

  if (madd && ml) {
    madd.onclick = () => {
      const d = document.createElement("div");
      d.innerHTML = row("", [
        "",
        isLife() ? "🌿" : "📚",
        PAL[Math.floor(Math.random() * PAL.length)]
      ]);
      if (d.firstChild) ml.appendChild(d.firstChild);
      ml.scrollTop = 9999;
    };
  }

  if (ml) {
    ml.onclick = (e) => {
      const target = e.target as HTMLElement | null;
      if (!target || !target.classList.contains("mx")) return;
      const r = target.parentElement;
      if (!r) return;
      const k = r.dataset.k;
      if (k) {
        const curS = activeS();
        const curB = activeB();
        const n = curB.filter((b) => b[1] === k).length;
        if (
          n &&
          !confirm(
            "Cette catégorie a " +
              n +
              " créneau(x) dans ta semaine. La supprimer supprimera aussi ces créneaux. Continuer ?"
          )
        ) {
          return;
        }
        delete curS[k];
        if (isLife()) state.lifeData.B = state.lifeData.B.filter((b) => b[1] !== k);
        else state.B = state.B.filter((b) => b[1] !== k);
      }
      r.remove();
    };
  }

  if (mok && ml) {
    mok.onclick = () => {
      const curS = activeS();
      Array.from(ml.children).forEach((child) => {
        const r = child as HTMLElement;
        const k = r.dataset.k || "";
        const n = r.querySelector<HTMLInputElement>(".mn")?.value.trim() || "";
        const e =
          r.querySelector<HTMLInputElement>(".me")?.value.trim() || (isLife() ? "🌿" : "📚");
        const c = r.querySelector<HTMLInputElement>(".mc")?.value || "#10B981";
        if (!n) return;
        if (k) {
          const s = curS[k];
          if (!s) return;
          if (s[2] !== c) {
            s[2] = c;
            s[3] = fgOf(c);
          }
          s[0] = n;
          s[1] = e;
        } else {
          curS["s" + Date.now() + Math.floor(Math.random() * 999)] = [n, e, c, fgOf(c), "bob"];
        }
      });
      saveActive();
      $<HTMLDialogElement>("dM")?.close();
      emit("schedule:changed");
    };
  }

  if (mrs) {
    mrs.onclick = () => {
      const msg = isLife()
        ? "Vider complètement l’univers Libre & Habitudes (planning 7j, habitudes et historique) ?"
        : "Remettre l'emploi du temps scolaire d'origine ? Tes modifications de créneaux/matières seront perdues.";
      if (!confirm(msg)) return;
      if (isLife()) {
        try {
          localStorage.removeItem(LIFE_KEY);
        } catch {
          // Ignoré
        }
        loadLifeData();
      } else {
        try {
          localStorage.removeItem(SCHOOL_KEY);
        } catch {
          // Ignoré
        }
        loadSchedule();
      }
      $<HTMLDialogElement>("dM")?.close();
      emit("schedule:changed");
    };
  }

  if (prt) prt.onclick = openPrintModal;
  if (th) {
    th.onclick = () => {
      const r = document.documentElement;
      const dk = r.dataset.theme
        ? r.dataset.theme === "dark"
        : matchMedia("(prefers-color-scheme:dark)").matches;
      r.dataset.theme = dk ? "light" : "dark";
      try {
        localStorage.setItem("edt-th", r.dataset.theme);
      } catch {
        // Ignoré
      }
    };
  }
  try {
    const sv = localStorage.getItem("edt-th");
    if (sv) document.documentElement.dataset.theme = sv;
  } catch {
    // Ignoré
  }
}
