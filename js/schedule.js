import { $, esc, fh, dur, t2s, s2t, fgOf, todayNum, dateKey, niceDate } from "./utils.js";
import {
 state, isLife, activeDays, activeS, activeB, saveActive,
 loadSchedule, loadLifeData, SCHOOL_KEY, LIFE_KEY, LIFE_PRESETS,
 getAcademicSubjects, subjectName, homeworkCounts, nextClassInfo, countdownText, getSlotStatus,
 isLifeBlockDone, toggleLifeBlockDone, emit
} from "./store.js";
import {
 getActiveHoliday, getHolidayResumeInfo, getActiveExamWeek,
 getUpcomingExamWeek, getQuizAlertForSubject, openEventsModal
} from "./events.js";
import { openPrintModal } from "./pdfExport.js";

var T0 = 7, T1 = 19, hk = "", ed = -1;
var PAL = ["#10B981", "#06B6D4", "#3B82F6", "#8B5CF6", "#F59E0B", "#EC4899", "#E76F51", "#16A085"];
export var mobileQuery = window.matchMedia("(max-width: 720px)");

export function setDisplayMode(e) {
 var mobile = e.matches, tb = $("tabs");
 document.documentElement.classList.toggle("mobile", mobile);
 document.body.dataset.display = mobile ? "mobile" : "desktop";
 tb.setAttribute("aria-hidden", mobile ? "false" : "true");
 if (mobile) {
  var active = tb.querySelector(".on");
  if (active) requestAnimationFrame(function () { active.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" }); });
 }
}

function burst(x, y, em) {
 for (var i = 0; i < 9; i++) {
  var s = document.createElement("span"), a = Math.random() * 6.28, r = 50 + Math.random() * 70;
  s.className = "burst";
  s.textContent = em;
  s.style.cssText = "left:" + x + "px;top:" + y + "px;--dx:" + Math.cos(a) * r + "px;--dy:" + (Math.sin(a) * r - 30) + "px;--r:" + (Math.random() * 360 - 180) + "deg";
  document.body.appendChild(s);
  setTimeout(function (el) { return function () { el.remove(); }; }(s), 950);
 }
}

function subjectMetaForCard(subjectId) {
 if (state.S[subjectId] && !(subjectId === "tp" && !state.S.mel)) return state.S[subjectId];
 var ac = getAcademicSubjects().find(function (x) { return x.id === subjectId; });
 if (ac) return [ac.name, ac.icon, ac.color, fgOf(ac.color), "bob"];
 return [subjectName(subjectId), "📝", "#3B6FE0", "#fff", "bob"];
}

function renderModeBanner(holiday, examWeek, upcomingExam, todayStr) {
 var ban = $("scheduleModeBanner");
 if (!ban) return;
 if (isLife()) { ban.hidden = true; return; }

 if (holiday) {
  var resInfo = getHolidayResumeInfo(holiday, todayStr || dateKey());
  ban.hidden = false;
  ban.innerHTML = "<div><strong>🏖️ " + esc(holiday.label) + " — Emploi du temps scolaire en pause</strong><span>Reprise prévue le " + esc(niceDate(resInfo.resumeDate)) + " (" + (resInfo.daysRemaining === 1 ? "demain" : "dans " + resInfo.daysRemaining + " jours") + "). Tes journées sont libres pour l’Univers 2 !</span></div><button type='button' id='banEvBtn'>🗓️ Gérer</button>";
  $("banEvBtn").onclick = function () { openEventsModal(holiday.id); };
 } else if (examWeek) {
  ban.hidden = false;
  ban.innerHTML = "<div><strong>📝 Mode Compositions · " + esc(examWeek.label) + "</strong><span>Du " + esc(niceDate(examWeek.startDate)) + " au " + esc(niceDate(examWeek.endDate)) + " (Lundi → Jeudi). Planning standard suspendu.</span></div><button type='button' id='banEvBtn'>🗓️ Modifier</button>";
  $("banEvBtn").onclick = function () { openEventsModal(examWeek.id); };
 } else if (upcomingExam && upcomingExam.daysRemaining <= 14) {
  ban.hidden = false;
  ban.innerHTML = "<div><strong>⏳ J-" + upcomingExam.daysRemaining + " avant « " + esc(upcomingExam.event.label) + " »</strong><span>Session du " + esc(niceDate(upcomingExam.event.startDate)) + " au " + esc(niceDate(upcomingExam.event.endDate)) + ".</span></div><button type='button' id='banEvBtn'>🗓️ Voir</button>";
  $("banEvBtn").onclick = function () { openEventsModal(upcomingExam.event.id); };
 } else {
  ban.hidden = true;
 }
}

export function renderSchedule() {
 var curS = activeS(), curB = activeB(), days = activeDays();
 var todayStr = dateKey();
 var holiday = !isLife() ? getActiveHoliday(todayStr) : null;
 var examWeek = (!isLife() && !holiday) ? getActiveExamWeek(todayStr) : null;
 var upcomingExam = (!isLife() && !holiday && !examWeek) ? getUpcomingExamWeek(todayStr) : null;

 renderModeBanner(holiday, examWeek, upcomingExam, todayStr);

 var tl = $("tl"), tb = $("tabs"), lg = $("l"), td = todayNum();
 tl.classList.toggle("is-paused", !!holiday);

 if (examWeek) {
  var examDays = ["Lundi", "Mardi", "Mercredi", "Jeudi"];
  if (state.sel < 1 || state.sel > 4) state.sel = (td >= 1 && td <= 4) ? td : 1;
  var examBlocks = [];
  ["1", "2", "3", "4"].forEach(function (dk) {
   (examWeek.days[dk] || []).forEach(function (item) {
    examBlocks.push([Number(dk), item.subjectId, item.start, item.end]);
   });
  });

  T0 = 7; T1 = 19;
  examBlocks.forEach(function (b) { T0 = Math.min(T0, Math.floor(b[2])); T1 = Math.max(T1, Math.ceil(b[3])); });
  tl.style.setProperty("--rows", T1 - T0);
  tl.classList.remove("cols-6", "cols-7");
  tl.classList.add("cols-4");

  var eh = "<div class='dh'></div>";
  examDays.forEach(function (n, i) { eh += "<div class='dh" + (td == i + 1 ? " today" : "") + (state.sel == i + 1 ? " on" : "") + "' data-d='" + (i + 1) + "'>" + n + "</div>"; });
  eh += "<div class='gut'>";
  for (var i = T0; i < T1; i++) eh += "<div class='hl'>" + i + "h</div>";
  eh += "</div>";
  for (var d = 1; d <= 4; d++) eh += "<div class='col" + (td == d ? " today" : "") + (state.sel == d ? " on" : "") + "' data-d='" + d + "'></div>";
  tl.innerHTML = eh;

  examBlocks.forEach(function (b, idx) {
   var sm = subjectMetaForCard(b[1]);
   var isShort = (b[3] - b[2]) <= 0.75;
   var el = document.createElement("div");
   el.className = "b exam-card" + (isShort ? " is-short" : "");
   el.style.cssText = "--c:" + sm[2] + ";--f:" + sm[3] + ";top:calc(" + (b[2] - T0) + "*var(--h) + 2px);height:calc(" + (b[3] - b[2]) + "*var(--h) - 4px);animation-delay:" + (idx * 0.06) + "s";
   el.innerHTML = "<span class='ic " + sm[4] + "'>" + esc(sm[1]) + "</span><div class='t'><b>" + esc(sm[0]) + "</b><span>" + fh(b[2]) + " – " + fh(b[3]) + "</span><span class='subbadge'>📝 Épreuve</span></div>";
   el.onclick = function () { openEventsModal(examWeek.id); };
   var col = tl.querySelector(".col[data-d='" + b[0] + "']");
   if (col) col.appendChild(el);
  });

  tb.innerHTML = "";
  examDays.forEach(function (n, i) {
   var x = document.createElement("button");
   x.textContent = n.slice(0, 3);
   x.className = state.sel == i + 1 ? "on" : "";
   x.onclick = function () {
    state.sel = i + 1;
    [].forEach.call(tb.children, function (y, j) { y.className = j == i ? "on" : ""; });
    [].forEach.call(tl.querySelectorAll(".dh[data-d],.col"), function (y) { y.classList[y.dataset.d == state.sel ? "add" : "remove"]("on"); });
   };
   tb.appendChild(x);
  });
  lg.innerHTML = "";
  hk = "";
  tick();
  return;
 }

 var numDays = days.length;
 if (state.sel < 1 || state.sel > numDays) state.sel = 1;

 T0 = 7; T1 = 19;
 curB.forEach(function (b) { T0 = Math.min(T0, Math.floor(b[2])); T1 = Math.max(T1, Math.ceil(b[3])); });
 tl.style.setProperty("--rows", T1 - T0);
 tl.classList.remove("cols-4");
 tl.classList.toggle("cols-6", numDays === 6);
 tl.classList.toggle("cols-7", numDays === 7);

 var h = "<div class='dh'></div>";
 days.forEach(function (n, i) { h += "<div class='dh" + (td == i + 1 ? " today" : "") + (state.sel == i + 1 ? " on" : "") + "' data-d='" + (i + 1) + "'>" + n + "</div>"; });
 h += "<div class='gut'>";
 for (var j = T0; j < T1; j++) h += "<div class='hl'>" + j + "h</div>";
 h += "</div>";
 for (var cDay = 1; cDay <= numDays; cDay++) h += "<div class='col" + (td == cDay ? " today" : "") + (state.sel == cDay ? " on" : "") + "' data-d='" + cDay + "'></div>";
 tl.innerHTML = h;

 var k = 0, counts = homeworkCounts(), tKey = dateKey();
 curB.forEach(function (b, i) {
  var s = curS[b[1]]; if (!s) return;
  var isShort = (b[3] - b[2]) <= 0.75;
  var e = document.createElement("div");
  e.className = "b" + (b[1] == "free" ? " free" : "") + (isShort ? " is-short" : "");
  e.style.cssText = "--c:" + s[2] + ";--f:" + s[3] + ";top:calc(" + (b[2] - T0) + "*var(--h) + 2px);height:calc(" + (b[3] - b[2]) + "*var(--h) - 4px);animation-delay:" + (k++ * 0.06) + "s";
  var info = nextClassInfo(b[1], curB);

  if (!isLife()) {
   var count = counts[b[1]] || 0;
   var quiz = getQuizAlertForSubject(b[1], todayStr);
   var quizHtml = quiz ? "<span class='quiz-badge'>⚡ Interro</span>" : "";
   e.innerHTML = "<span class='ic " + s[4] + "'>" + esc(s[1]) + "</span><div class='t'><b>" + esc(s[0]) + "</b><span>" + fh(b[2]) + " – " + fh(b[3]) + "</span><div><span class='subbadge " + (count ? "" : "none") + "'>" + (count ? count + " devoir" + (count > 1 ? "s" : "") + " à faire" : "Aucun devoir") + "</span>" + quizHtml + "</div><span class='next-subject'>" + esc(countdownText(info)) + "</span></div>";
  } else {
   var isTodayBlock = b[0] === td;
   var doneToday = isTodayBlock && isLifeBlockDone(tKey, b);
   e.innerHTML = "<span class='ic " + s[4] + "'>" + esc(s[1]) + "</span><div class='t'><b>" + esc(s[0]) + "</b><span>" + fh(b[2]) + " – " + fh(b[3]) + "</span>" + (isTodayBlock ? "<button type='button' class='life-done-btn" + (doneToday ? " checked" : "") + "'>" + (doneToday ? "✅ Fait" : "○ Fait") + "</button>" : "<span class='next-subject'>" + esc(countdownText(info)) + "</span>") + "</div>";
   if (isTodayBlock) {
    e.querySelector(".life-done-btn").onclick = function (ev) {
     ev.stopPropagation();
     toggleLifeBlockDone(tKey, b);
     emit("life:changed");
    };
   }
  }

  e.querySelector(".ic").onclick = function (ev) { ev.stopPropagation(); burst(ev.clientX, ev.clientY, s[1]); };
  e.onclick = function (ev) { ev.stopPropagation(); openSlotModal(i); };
  var targetCol = tl.querySelector(".col[data-d='" + b[0] + "']");
  if (targetCol) targetCol.appendChild(e);
 });

 [].forEach.call(tl.querySelectorAll(".col[data-d]"), function (col) {
  var dayNum = +col.dataset.d;
  if (!col.children.length && (isLife() || dayNum === 6)) {
   var hint = document.createElement("div");
   hint.className = "col-empty-hint";
   hint.textContent = dayNum === 6 && !isLife()
    ? "➕ Cliquer pour ajouter un cours / TD"
    : "➕ Cliquer pour planifier";
   col.appendChild(hint);
  }
  col.onclick = function (ev) {
   if (ev.target.closest(".b")) return;
   var rect = col.getBoundingClientRect();
   var relY = Math.max(0, ev.clientY - rect.top);
   var rowPx = rect.height / Math.max(1, T1 - T0);
   var clickedHour = Math.min(T1 - 1, Math.max(T0, Math.floor(T0 + relY / rowPx)));
   openSlotModal(-1, dayNum, clickedHour);
  };
 });

 tb.innerHTML = "";
 tb.setAttribute("role", "tablist");
 tb.setAttribute("aria-label", "Choisir le jour à afficher");
 days.forEach(function (n, i) {
  var x = document.createElement("button");
  x.textContent = n.slice(0, 3);
  x.className = state.sel == i + 1 ? "on" : "";
  x.setAttribute("role", "tab");
  x.setAttribute("aria-label", n);
  x.setAttribute("aria-selected", state.sel == i + 1 ? "true" : "false");
  x.onclick = function () {
   state.sel = i + 1;
   [].forEach.call(tb.children, function (y, j) { var on = j == i; y.className = on ? "on" : ""; y.setAttribute("aria-selected", on ? "true" : "false"); });
   [].forEach.call(tl.querySelectorAll(".dh[data-d],.col"), function (y) { y.classList[y.dataset.d == state.sel ? "add" : "remove"]("on"); });
   if (mobileQuery.matches) x.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  };
  tb.appendChild(x);
 });

 lg.innerHTML = "";
 Object.keys(curS).forEach(function (q) {
  if (q == "free") return;
  var s = curS[q], c = document.createElement("span");
  c.className = "chip";
  c.style.cssText = "background:" + s[2] + ";color:" + s[3];
  c.textContent = s[1] + " " + s[0];
  lg.appendChild(c);
 });
 hk = "";
 tick();
}

export function tick() {
 var H = $("hero"), tl = $("tl"), todayStr = dateKey();

 if (!isLife()) {
  var holiday = getActiveHoliday(todayStr);
  if (holiday) {
   var resInfo = getHolidayResumeInfo(holiday, todayStr);
   H.innerHTML = "<div class='hero' style='background:linear-gradient(135deg,#06B6D4,#3B82F6);color:#fff'><div class='big'>🏖️</div><div class='grow'><div class='lab'>MODE CONGÉS</div><h2>" + esc(holiday.label) + "</h2><p>Reprise des cours le " + esc(niceDate(resInfo.resumeDate)) + " (" + (resInfo.daysRemaining === 1 ? "demain" : "dans " + resInfo.daysRemaining + " jours") + ") · Appui long sur la capsule = Univers Libre</p></div></div>";
   hk = "";
   var o0 = document.querySelector(".now"); if (o0) o0.remove();
   emit("tick");
   return;
  }

  var examWeek = getActiveExamWeek(todayStr);
  if (examWeek) {
   var examS = {}, examB = [];
   ["1", "2", "3", "4"].forEach(function (dk) {
    (examWeek.days[dk] || []).forEach(function (item) {
     examS[item.subjectId] = subjectMetaForCard(item.subjectId);
     examB.push([Number(dk), item.subjectId, item.start, item.end]);
    });
   });
   var exStatus = getSlotStatus(examS, examB, ["Lundi", "Mardi", "Mercredi", "Jeudi"]);
   if (exStatus.empty) {
    H.innerHTML = "<div class='hero' style='background:var(--card);color:var(--tx)'><div class='big'>📝</div><div class='grow'><div class='lab'>MODE COMPOSITIONS</div><h2>" + esc(examWeek.label) + "</h2><p>Aucune épreuve planifiée.</p></div></div>";
   } else {
    var en = new Date(), et = en.getHours() + en.getMinutes() / 60;
    var eb = exStatus.cur || exStatus.nx, es = examS[eb[1]];
    H.innerHTML = "<div class='hero' style='background:linear-gradient(135deg," + es[2] + "," + es[2] + "cc);color:" + es[3] + "'><div class='big'>📝</div><div class='grow'><div class='lab'>" + (exStatus.cur ? "<span class='dot'></span>ÉPREUVE EN COURS" : "PROCHAINE ÉPREUVE") + "</div><h2>" + esc(es[0]) + "</h2><p>" + (exStatus.cur ? "Encore " + dur(eb[3] - et) + " · fin à " + fh(eb[3]) : "Dans " + dur(exStatus.best) + " · " + fh(eb[2]) + " – " + fh(eb[3])) + "</p></div></div>";
   }
   hk = "";
   emit("tick");
   return;
  }
 }

 var curS = activeS(), curB = activeB(), days = activeDays();
 var status = getSlotStatus(curS, curB, days);
 if (status.empty) {
  H.innerHTML = isLife()
   ? "<div class='hero' style='background:var(--card);color:var(--tx)'><div class='big'>🌿</div><div class='grow'><div class='lab'>LIBRE &amp; HABITUDES</div><h2>Planning 7 jours vierge</h2><p>Clique sur un jour de la grille, sur ➕ ou va dans « Habitudes &amp; Suivi » pour planifier librement tes activités.</p></div></div>"
   : "<div class='hero' style='background:var(--card);color:var(--tx)'><div class='big'>📅</div><div class='grow'><div class='lab'>EMPLOI DU TEMPS</div><h2>Aucun cours programmé</h2><p>Ajoute un cours avec le bouton ➕ ou en cliquant sur la grille.</p></div></div>";
  hk = "";
  emit("tick");
  return;
 }

 var n = new Date(), d = todayNum(), t = n.getHours() + n.getMinutes() / 60;
 var cur = status.cur, nx = status.nx, best = status.best;
 var b = cur || nx, s = curS[b[1]], key = (isLife() ? "L" : "S") + (cur ? "c" : "n") + b.join();
 if (key != hk) {
  hk = key;
  H.innerHTML = "<div class='hero' style='background:linear-gradient(135deg," + s[2] + "," + s[2] + "cc);color:" + s[3] + "'><div class='big'>" + esc(s[1]) + "</div><div class='grow'><div class='lab'>" + (cur ? "<span class='dot'></span>EN COURS" : "À SUIVRE") + "</div><h2>" + esc(s[0]) + "</h2><p id='pt'></p>" + (cur ? "<div class='pb'><div id='pf'></div></div>" : "") + "</div></div>";
 }
 var p = $("pt");
 if (cur) {
  p.textContent = "Encore " + dur(b[3] - t) + " · fin à " + fh(b[3]);
  $("pf").style.width = ((t - b[2]) / (b[3] - b[2]) * 100) + "%";
 } else {
  p.textContent = "Dans " + dur(best) + " · " + (best >= 24 || b[0] != d ? days[b[0] - 1] + " " : "") + fh(b[2]) + " – " + fh(b[3]);
 }
 var o = document.querySelector(".now"); if (o) o.remove();
 var c = tl.querySelector(".col.today");
 if (c && t >= T0 && t < T1) {
  o = document.createElement("div");
  o.className = "now";
  o.style.top = "calc(" + (t - T0) + "*var(--h))";
  c.appendChild(o);
 }
 emit("tick");
}

function syncCustomActivityVisibility() {
 var wrap = $("bCustomWrap"), selEl = $("bs");
 if (!wrap || !selEl) return;
 wrap.hidden = !isLife() || selEl.value !== "__custom__";
}

export function openSlotModal(i, presetDay, presetStart, presetCatId) {
 var curS = activeS(), curB = activeB(), days = activeDays(), keys = Object.keys(curS);
 if (!isLife() && !keys.length) { alert("Ajoute d’abord une matière dans 🎨."); $("mat").click(); return; }

 $("bsLab").textContent = isLife() ? "Activité" : "Matière";
 if (!isLife()) {
  $("bs").innerHTML = keys.map(function (k) { return "<option value='" + esc(k) + "'>" + esc(curS[k][1]) + " " + esc(curS[k][0]) + "</option>"; }).join("");
 } else {
  var optsHtml = "";
  if (keys.length) {
   optsHtml += "<optgroup label='Mes activités'>" + keys.map(function (k) { return "<option value='" + esc(k) + "'>" + esc(curS[k][1]) + " " + esc(curS[k][0]) + "</option>"; }).join("") + "</optgroup>";
  }
  optsHtml += "<option value='__custom__'>➕ Créer une activité libre…</option>";
  var unusedPresets = LIFE_PRESETS.filter(function (p) { return !curS[p.id]; });
  if (unusedPresets.length) {
   optsHtml += "<optgroup label='Panoplie prête à l’emploi'>" + unusedPresets.map(function (p) { return "<option value='preset:" + esc(p.id) + "'>" + esc(p.icon + " " + p.name) + "</option>"; }).join("") + "</optgroup>";
  }
  $("bs").innerHTML = optsHtml;
 }

 $("bd").innerHTML = days.map(function (n, j) { return "<option value='" + (j + 1) + "'>" + n + "</option>"; }).join("");
 ed = i;

 var dDay = (presetDay >= 1 && presetDay <= days.length) ? presetDay : state.sel;
 var dStart = Number.isFinite(presetStart) ? presetStart : 8, dEnd = Math.min(23.5, dStart + 2);
 var dCat = (presetCatId && curS[presetCatId]) ? presetCatId : (keys.length ? keys[0] : "__custom__");
 var b = i >= 0 ? curB[i] : [dDay, dCat, dStart, dEnd];

 $("bt").textContent = i >= 0 ? (isLife() ? "✏️ Modifier l’activité" : "✏️ Modifier le cours") : (isLife() ? "➕ Ajouter une activité" : "➕ Ajouter un cours");
 $("bs").value = b[1]; $("bd").value = b[0]; $("b1").value = t2s(b[2]); $("b2").value = t2s(b[3]);
 $("bCustomIcon").value = "🌿"; $("bCustomName").value = ""; $("bCustomColor").value = PAL[Math.floor(Math.random() * PAL.length)];
 $("be").textContent = ""; $("bdl").style.display = i >= 0 ? "" : "none";
 syncCustomActivityVisibility();
 $("dB").showModal();
}

export function setupScheduleControls() {
 if (mobileQuery.addEventListener) mobileQuery.addEventListener("change", setDisplayMode);
 else mobileQuery.addListener(setDisplayMode);

 $("bs").onchange = syncCustomActivityVisibility;
 $("add").onclick = function () { openSlotModal(-1); };
 $("bcx").onclick = function () { $("dB").close(); };
 $("bdl").onclick = function () { activeB().splice(ed, 1); saveActive(); $("dB").close(); emit("schedule:changed"); };
 $("bsv").onclick = function () {
  var curS = activeS(), curB = activeB(), d = +$("bd").value, s = s2t($("b1").value), e = s2t($("b2").value), k = $("bs").value;
  if (isNaN(s) || isNaN(e)) { $("be").textContent = "Choisis une heure de début et de fin."; return; }
  if (e <= s) { $("be").textContent = "La fin doit être après le début."; return; }

  if (isLife() && k === "__custom__") {
   var name = $("bCustomName").value.trim(), icon = $("bCustomIcon").value.trim() || "🌿", color = $("bCustomColor").value || "#10B981";
   if (!name) { $("be").textContent = "Donne un nom à cette activité."; $("bCustomName").focus(); return; }
   k = "act-" + Date.now().toString(36) + Math.floor(Math.random() * 999);
   curS[k] = [name, icon, color, fgOf(color), "bob"];
  } else if (isLife() && k.indexOf("preset:") === 0) {
   var pid = k.slice(7), preset = LIFE_PRESETS.find(function (p) { return p.id === pid; });
   if (!preset) { $("be").textContent = "Activité introuvable."; return; }
   if (!curS[preset.id]) curS[preset.id] = [preset.name, preset.icon, preset.color, fgOf(preset.color), preset.anim || "bob"];
   k = preset.id;
  }

  var o = curB.filter(function (b, j) { return j != ed && b[0] == d && s < b[3] && e > b[2]; })[0];
  if (o) { $("be").textContent = "Ce créneau chevauche : " + curS[o[1]][0] + " (" + fh(o[2]) + " – " + fh(o[3]) + ")"; return; }
  var nb = [d, k, s, e]; if (ed >= 0) curB[ed] = nb; else curB.push(nb);
  saveActive(); state.sel = d; $("dB").close(); emit("schedule:changed");
 };

 function row(k, s) { return "<div class='mr' data-k='" + esc(k) + "'><input class='me' maxlength='4' value=\"" + esc(s[1]) + "\"><input class='mn' placeholder='Nom' value=\"" + esc(s[0]) + "\"><input class='mc' type='color' value='" + esc(s[2]) + "'><button type='button' class='mx' title='Supprimer'>🗑️</button></div>"; }

 $("mat").onclick = function () {
  var curS = activeS();
  $("mt").textContent = isLife() ? "🎨 Mes activités (7j)" : "🎨 Mes matières";
  $("ms").textContent = isLife() ? "Ajoute ou personnalise les catégories de ton planning 7 jours." : "Change le nom, l'emoji ou la couleur, ajoute-en de nouvelles.";
  $("ml").innerHTML = Object.keys(curS).filter(function (k) { return k != "free"; }).map(function (k) { return row(k, curS[k]); }).join("");
  $("dM").showModal();
 };
 $("madd").onclick = function () {
  var d = document.createElement("div"); d.innerHTML = row("", ["", isLife() ? "🌿" : "📚", PAL[Math.floor(Math.random() * PAL.length)]]);
  $("ml").appendChild(d.firstChild); $("ml").scrollTop = 9999;
 };
 $("ml").onclick = function (e) {
  if (!e.target.classList.contains("mx")) return;
  var r = e.target.parentNode, k = r.dataset.k;
  if (k) {
   var curS = activeS(), curB = activeB(), n = curB.filter(function (b) { return b[1] == k; }).length;
   if (n && !confirm("Cette catégorie a " + n + " créneau(x) dans ta semaine. La supprimer supprimera aussi ces créneaux. Continuer ?")) return;
   delete curS[k];
   if (isLife()) state.lifeData.B = state.lifeData.B.filter(function (b) { return b[1] != k; }); else state.B = state.B.filter(function (b) { return b[1] != k; });
  }
  r.remove();
 };
 $("mok").onclick = function () {
  var curS = activeS();
  [].forEach.call($("ml").children, function (r) {
   var k = r.dataset.k, n = r.querySelector(".mn").value.trim(), e = r.querySelector(".me").value.trim() || (isLife() ? "🌿" : "📚"), c = r.querySelector(".mc").value;
   if (!n) return;
   if (k) { var s = curS[k]; if (!s) return; if (s[2] != c) { s[2] = c; s[3] = fgOf(c); } s[0] = n; s[1] = e; }
   else curS["s" + Date.now() + Math.floor(Math.random() * 999)] = [n, e, c, fgOf(c), "bob"];
  });
  saveActive(); $("dM").close(); emit("schedule:changed");
 };
 $("mrs").onclick = function () {
  var msg = isLife() ? "Vider complètement l’univers Libre & Habitudes (planning 7j, habitudes et historique) ?" : "Remettre l'emploi du temps scolaire d'origine ? Tes modifications de créneaux/matières seront perdues.";
  if (!confirm(msg)) return;
  if (isLife()) { try { localStorage.removeItem(LIFE_KEY); } catch (e) {} loadLifeData(); }
  else { try { localStorage.removeItem(SCHOOL_KEY); } catch (e) {} loadSchedule(); }
  $("dM").close(); emit("schedule:changed");
 };

 $("prt").onclick = function () { openPrintModal(); };
 $("th").onclick = function () {
  var r = document.documentElement, dk = r.dataset.theme ? r.dataset.theme == "dark" : matchMedia("(prefers-color-scheme:dark)").matches;
  r.dataset.theme = dk ? "light" : "dark";
  try { localStorage.setItem("edt-th", r.dataset.theme); } catch (e) {}
 };
 try { var sv = localStorage.getItem("edt-th"); if (sv) document.documentElement.dataset.theme = sv; } catch (e) {}
}
