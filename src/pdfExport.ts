import { $, esc, fh, fgOf, dateKey, niceDate } from "./utils";
import {
  state,
  isLife,
  activeDays,
  activeS,
  activeB,
  activeTitle,
  getAcademicSubjects,
  subjectName,
  type ScheduleBlock,
  type SubjectMap,
  type SubjectTuple
} from "./store";
import { getActiveExamWeek, type ExamDayKey } from "./events";
import { SoundEngine } from "./audio";

type PrintOrientation = "landscape" | "portrait";

interface PrintData {
  days: string[];
  S: SubjectMap;
  B: ScheduleBlock[];
  subtitle: string;
}

const EXAM_DAY_KEYS: readonly ExamDayKey[] = ["1", "2", "3", "4"];

function cardMeta(id: string, curS: SubjectMap): SubjectTuple {
  if (curS[id]) return curS[id];
  const ac = getAcademicSubjects().find((x) => x.id === id);
  if (ac) return [ac.name, ac.icon, ac.color, fgOf(ac.color), "bob"];
  return [subjectName(id), "📝", "#3B6FE0", "#fff", "bob"];
}

function getPrintData(): PrintData {
  const todayStr = dateKey();
  const examWeek = !isLife() ? getActiveExamWeek(todayStr) : null;

  if (examWeek) {
    const exS: SubjectMap = {};
    const exB: ScheduleBlock[] = [];
    EXAM_DAY_KEYS.forEach((dk) => {
      examWeek.days[dk].forEach((item) => {
        exS[item.subjectId] = cardMeta(item.subjectId, state.S);
        exB.push([Number(dk), item.subjectId, item.start, item.end]);
      });
    });
    return {
      days: ["Lundi", "Mardi", "Mercredi", "Jeudi"],
      S: exS,
      B: exB,
      subtitle:
        examWeek.label +
        " · Du " +
        niceDate(examWeek.startDate) +
        " au " +
        niceDate(examWeek.endDate)
    };
  }

  return {
    days: activeDays(),
    S: activeS(),
    B: activeB(),
    subtitle: isLife() ? "Planning personnel · 7 jours" : "Emploi du temps hebdomadaire"
  };
}

function buildSheetMarkup(
  orientation: PrintOrientation,
  customTitle: string,
  showLegend: boolean
): string {
  const data = getPrintData();
  const { days, S: curS, B: curB } = data;
  let t0 = 7;
  let t1 = 19;
  curB.forEach((b) => {
    t0 = Math.min(t0, Math.floor(b[2]));
    t1 = Math.max(t1, Math.ceil(b[3]));
  });
  const rows = Math.max(8, t1 - t0);
  const rowPx = orientation === "portrait" ? 42 : 34;

  const totalHours = curB.reduce((a, b) => (b[1] === "free" ? a : a + (b[3] - b[2])), 0);

  let colsHtml =
    "<div class='ps-gut' style='--ps-rows:" + rows + ";--ps-h:" + rowPx + "px'>";
  for (let h = t0; h < t1; h++) colsHtml += "<div class='ps-hl'>" + h + "h</div>";
  colsHtml += "</div>";

  days.forEach((_, idx) => {
    const dayNum = idx + 1;
    const blocks = curB.filter((b) => b[0] === dayNum && Boolean(curS[b[1]]));
    colsHtml +=
      "<div class='ps-col' style='--ps-rows:" + rows + ";--ps-h:" + rowPx + "px'>";
    blocks.forEach((b) => {
      const s = cardMeta(b[1], curS);
      const durH = b[3] - b[2];
      const topPx = (b[2] - t0) * rowPx + 1;
      const heightPx = Math.max(24, durH * rowPx - 3);
      const isCompact = heightPx < 40;
      colsHtml +=
        "<div class='ps-block" +
        (b[1] === "free" ? " free" : "") +
        (isCompact ? " compact" : "") +
        "' style='top:" +
        topPx +
        "px;height:" +
        heightPx +
        "px;background:" +
        s[2] +
        ";color:" +
        s[3] +
        "'>" +
        "<span class='ps-ic'>" +
        esc(s[1]) +
        "</span>" +
        "<div class='ps-txt'><strong>" +
        esc(s[0]) +
        "</strong><span>" +
        fh(b[2]) +
        "–" +
        fh(b[3]) +
        "</span></div>" +
        "</div>";
    });
    colsHtml += "</div>";
  });

  const headersHtml =
    "<div></div>" + days.map((n) => "<div class='ps-dh'>" + n + "</div>").join("");

  let legendHtml = "";
  if (showLegend) {
    const chips = Object.keys(curS)
      .filter((k) => k !== "free")
      .map((k) => {
        const s = curS[k];
        return (
          "<span class='ps-chip' style='background:" +
          s[2] +
          ";color:" +
          s[3] +
          "'>" +
          esc(s[1] + " " + s[0]) +
          "</span>"
        );
      })
      .join("");
    if (chips) legendHtml = "<div class='ps-legend'>" + chips + "</div>";
  }

  return (
    "<div class='print-sheet " +
    orientation +
    "' style='--ps-rows:" +
    rows +
    ";--ps-h:" +
    rowPx +
    "px'>" +
    "<div class='ps-head'>" +
    "<div><h2>" +
    esc(customTitle || activeTitle()) +
    "</h2><p>" +
    esc(data.subtitle) +
    "</p></div>" +
    "<div class='ps-meta'><strong>" +
    Math.round(totalHours * 10) / 10 +
    " h</strong><span>My EDT · Bumball Studios Craft</span></div>" +
    "</div>" +
    "<div class='ps-grid cols-" +
    days.length +
    "'>" +
    headersHtml +
    colsHtml +
    "</div>" +
    legendHtml +
    "</div>"
  );
}

function updateDynamicPageRule(orientation: PrintOrientation): void {
  let styleEl = $<HTMLStyleElement>("printPageStyle");
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.id = "printPageStyle";
    document.head.appendChild(styleEl);
  }
  styleEl.textContent =
    "@page { size: A4 " +
    (orientation === "portrait" ? "portrait" : "landscape") +
    "; margin: 8mm; }";
}

function refreshPreview(): void {
  const orientSel = $<HTMLSelectElement>("printOrientation");
  const titleInput = $<HTMLInputElement>("printTitleInput");
  const legendChk = $<HTMLInputElement>("printShowLegend");
  const previewBox = $("printPreviewBox");
  const printSheet = $("printSheet");
  if (!orientSel || !titleInput || !legendChk || !previewBox || !printSheet) return;

  const orient: PrintOrientation =
    orientSel.value === "portrait" ? "portrait" : "landscape";
  const title = titleInput.value.trim() || activeTitle();
  const showLegend = legendChk.checked;
  const markup = buildSheetMarkup(orient, title, showLegend);
  previewBox.innerHTML = markup;
  printSheet.innerHTML = markup;
  updateDynamicPageRule(orient);
}

export function openPrintModal(): void {
  const titleInput = $<HTMLInputElement>("printTitleInput");
  const orientSel = $<HTMLSelectElement>("printOrientation");
  const legendChk = $<HTMLInputElement>("printShowLegend");
  const dlg = $<HTMLDialogElement>("dPrint");
  if (!titleInput || !orientSel || !legendChk || !dlg) return;

  const daysCount = activeDays().length;
  titleInput.value = activeTitle();
  orientSel.value = daysCount >= 6 ? "landscape" : "portrait";
  legendChk.checked = true;
  refreshPreview();
  dlg.showModal();
}

export function setupPdfExportControls(): void {
  const orientSel = $<HTMLSelectElement>("printOrientation");
  const titleInput = $<HTMLInputElement>("printTitleInput");
  const legendChk = $<HTMLInputElement>("printShowLegend");
  const cancel = $("printCancel");
  const go = $("printLaunch");

  if (orientSel) orientSel.onchange = refreshPreview;
  if (titleInput) titleInput.oninput = refreshPreview;
  if (legendChk) legendChk.onchange = refreshPreview;
  if (cancel) {
    cancel.onclick = () => {
      SoundEngine.click();
      $<HTMLDialogElement>("dPrint")?.close();
    };
  }
  if (go) {
    go.onclick = () => {
      SoundEngine.click();
      refreshPreview();
      $<HTMLDialogElement>("dPrint")?.close();
      setTimeout(() => {
        window.print();
      }, 80);
    };
  }
}
