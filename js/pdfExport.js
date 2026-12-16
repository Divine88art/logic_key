import { $, esc, fh, fgOf, dateKey, niceDate } from "./utils.js";
import { state, isLife, activeDays, activeS, activeB, activeTitle, getAcademicSubjects, subjectName } from "./store.js";
import { getActiveExamWeek } from "./events.js";
import { SoundEngine } from "./audio.js";

function cardMeta(id, curS) {
 if (curS[id]) return curS[id];
 var ac = getAcademicSubjects().find(function (x) { return x.id === id; });
 if (ac) return [ac.name, ac.icon, ac.color, fgOf(ac.color)];
 return [subjectName(id), "📝", "#3B6FE0", "#fff"];
}

function getPrintData() {
 var todayStr = dateKey();
 var examWeek = !isLife() ? getActiveExamWeek(todayStr) : null;

 if (examWeek) {
  var exS = {}, exB = [];
  ["1", "2", "3", "4"].forEach(function (dk) {
   (examWeek.days[dk] || []).forEach(function (item) {
    exS[item.subjectId] = cardMeta(item.subjectId, state.S);
    exB.push([Number(dk), item.subjectId, item.start, item.end]);
   });
  });
  return {
   days: ["Lundi", "Mardi", "Mercredi", "Jeudi"],
   S: exS,
   B: exB,
   subtitle: examWeek.label + " · Du " + niceDate(examWeek.startDate) + " au " + niceDate(examWeek.endDate)
  };
 }

 return {
  days: activeDays(),
  S: activeS(),
  B: activeB(),
  subtitle: isLife() ? "Planning personnel · 7 jours" : "Emploi du temps hebdomadaire"
 };
}

function buildSheetMarkup(orientation, customTitle, showLegend) {
 var data = getPrintData();
 var days = data.days, curS = data.S, curB = data.B;
 var t0 = 7, t1 = 19;
 curB.forEach(function (b) { t0 = Math.min(t0, Math.floor(b[2])); t1 = Math.max(t1, Math.ceil(b[3])); });
 var rows = Math.max(8, t1 - t0);
 var rowPx = orientation === "portrait" ? 42 : 34;

 var totalHours = curB.reduce(function (a, b) { return b[1] === "free" ? a : a + (b[3] - b[2]); }, 0);

 var colsHtml = "<div class='ps-gut' style='--ps-rows:" + rows + ";--ps-h:" + rowPx + "px'>";
 for (var h = t0; h < t1; h++) colsHtml += "<div class='ps-hl'>" + h + "h</div>";
 colsHtml += "</div>";

 days.forEach(function (dayName, idx) {
  var dayNum = idx + 1;
  var blocks = curB.filter(function (b) { return b[0] === dayNum && curS[b[1]]; });
  colsHtml += "<div class='ps-col' style='--ps-rows:" + rows + ";--ps-h:" + rowPx + "px'>";
  blocks.forEach(function (b) {
   var s = cardMeta(b[1], curS);
   var durH = b[3] - b[2];
   var topPx = (b[2] - t0) * rowPx + 1;
   var heightPx = Math.max(24, durH * rowPx - 3);
   var isCompact = heightPx < 40;
   colsHtml += "<div class='ps-block" + (b[1] === "free" ? " free" : "") + (isCompact ? " compact" : "") + "' style='top:" + topPx + "px;height:" + heightPx + "px;background:" + s[2] + ";color:" + s[3] + "'>" +
    "<span class='ps-ic'>" + esc(s[1]) + "</span>" +
    "<div class='ps-txt'><strong>" + esc(s[0]) + "</strong><span>" + fh(b[2]) + "–" + fh(b[3]) + "</span></div>" +
    "</div>";
  });
  colsHtml += "</div>";
 });

 var headersHtml = "<div></div>" + days.map(function (n) { return "<div class='ps-dh'>" + n + "</div>"; }).join("");

 var legendHtml = "";
 if (showLegend) {
  var chips = Object.keys(curS).filter(function (k) { return k !== "free"; }).map(function (k) {
   var s = curS[k];
   return "<span class='ps-chip' style='background:" + s[2] + ";color:" + s[3] + "'>" + esc(s[1] + " " + s[0]) + "</span>";
  }).join("");
  if (chips) legendHtml = "<div class='ps-legend'>" + chips + "</div>";
 }

 return "<div class='print-sheet " + orientation + "' style='--ps-rows:" + rows + ";--ps-h:" + rowPx + "px'>" +
  "<div class='ps-head'>" +
  "<div><h2>" + esc(customTitle || activeTitle()) + "</h2><p>" + esc(data.subtitle) + "</p></div>" +
  "<div class='ps-meta'><strong>" + Math.round(totalHours * 10) / 10 + " h</strong><span>My EDT · Bumball Studios Craft</span></div>" +
  "</div>" +
  "<div class='ps-grid cols-" + days.length + "'>" + headersHtml + colsHtml + "</div>" +
  legendHtml +
  "</div>";
}

function updateDynamicPageRule(orientation) {
 var styleEl = $("printPageStyle");
 if (!styleEl) {
  styleEl = document.createElement("style");
  styleEl.id = "printPageStyle";
  document.head.appendChild(styleEl);
 }
 styleEl.textContent = "@page { size: A4 " + (orientation === "portrait" ? "portrait" : "landscape") + "; margin: 8mm; }";
}

function refreshPreview() {
 var orient = $("printOrientation").value;
 var title = $("printTitleInput").value.trim() || activeTitle();
 var showLegend = $("printShowLegend").checked;
 var markup = buildSheetMarkup(orient, title, showLegend);
 $("printPreviewBox").innerHTML = markup;
 $("printSheet").innerHTML = markup;
 updateDynamicPageRule(orient);
}

export function openPrintModal() {
 var daysCount = activeDays().length;
 $("printTitleInput").value = activeTitle();
 $("printOrientation").value = daysCount >= 6 ? "landscape" : "portrait";
 $("printShowLegend").checked = true;
 refreshPreview();
 $("dPrint").showModal();
}

export function setupPdfExportControls() {
 var cancel = $("printCancel"), go = $("printLaunch");
 if ($("printOrientation")) $("printOrientation").onchange = refreshPreview;
 if ($("printTitleInput")) $("printTitleInput").oninput = refreshPreview;
 if ($("printShowLegend")) $("printShowLegend").onchange = refreshPreview;
 if (cancel) cancel.onclick = function () { SoundEngine.click(); $("dPrint").close(); };
 if (go) {
  go.onclick = function () {
   SoundEngine.click();
   refreshPreview();
   $("dPrint").close();
   setTimeout(function () { window.print(); }, 80);
  };
 }
}
