import { $, esc, pad, dateKey } from "./utils";
import {
  state,
  COEF_KEY,
  saveGrades,
  syncGradeSubjects,
  subjectName,
  coefficient,
  normalizeSemester,
  emit,
  type GradeItem,
  type GradeType
} from "./store";
import {
  computeSubjectStats,
  computeSemesterSummary,
  fmtGrade,
  fmtPoints,
  gradeTypeLabel,
  type SubjectStats
} from "./recommendations";
import { SoundEngine } from "./audio";

type GradeMode = "interro" | "devoir";

const GRADE_TARGET_KEY = "edt-grade-target-v1";
const GRADE_TARGETS = [10, 12, 14, 16] as const;
type GradeTarget = (typeof GRADE_TARGETS)[number];

let gradeEditId: string | null = null;
let activeGradeMode: GradeMode = "interro";

function isGradeTarget(n: number): n is GradeTarget {
  return n === 10 || n === 12 || n === 14 || n === 16;
}

function readGradeTarget(): GradeTarget {
  try {
    const n = Number(localStorage.getItem(GRADE_TARGET_KEY));
    if (isGradeTarget(n)) return n;
  } catch {
    /* stockage indisponible */
  }
  return 10;
}

function saveGradeTarget(n: GradeTarget): void {
  try {
    localStorage.setItem(GRADE_TARGET_KEY, String(n));
  } catch {
    /* stockage indisponible */
  }
}

interface MissingTarget {
  labels: string[];
  required: number;
  maxAverage: number;
  reachable: boolean;
}

function joinFr(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return items[0] + " et " + items[1];
  return items.slice(0, -1).join(", ") + " et " + items[items.length - 1];
}

function missingTarget(st: SubjectStats, target: number): MissingTarget | null {
  const slots: Array<{ value: number | null; label: string }> = [
    { value: st.moyInterros, label: "la moyenne des interros" },
    { value: st.d1, label: "Devoir 1" },
    { value: st.d2, label: "Devoir 2" }
  ];
  const missing = slots.filter((slot) => slot.value === null);
  if (missing.length === 0) return null;
  const knownSum = slots.reduce((sum, slot) => sum + (slot.value ?? 0), 0);
  const required = (3 * target - knownSum) / missing.length;
  return {
    labels: missing.map((slot) => slot.label),
    required,
    maxAverage: (knownSum + 20 * missing.length) / 3,
    reachable: required <= 20 + 1e-6
  };
}

function targetBadgeHtml(st: SubjectStats, target: number): string {
  const need = missingTarget(st, target);
  if (!need) return "";
  if (need.reachable) {
    const shown = Math.min(20, Math.max(0, need.required));
    const where =
      need.labels.length > 1
        ? "chaque épreuve restante (" + joinFr(need.labels) + ")"
        : joinFr(need.labels);
    const assured = need.required < -1e-6 ? " (déjà assuré)" : "";
    return (
      "<span class='grade-badge target'>Objectif " +
      String(target) +
      " : " +
      esc(fmtGrade(shown)) +
      " sur " +
      esc(where) +
      assured +
      "</span>"
    );
  }
  return (
    "<span class='grade-badge target-cap'>Max. atteignable : " +
    esc(fmtGrade(need.maxAverage)) +
    " avec 20/20 sur les épreuves restantes</span>"
  );
}

export function renderGrades(): void {
  syncGradeSubjects();
  const gradeSem = $<HTMLSelectElement>("gradeSemester");
  const recSem = $<HTMLSelectElement>("recSemester");
  if (gradeSem) gradeSem.value = String(state.activeSemester);
  if (recSem) recSem.value = String(state.activeSemester);

  const target = readGradeTarget();
  const gradeTarget = $<HTMLSelectElement>("gradeTarget");
  if (gradeTarget) gradeTarget.value = String(target);

  const summary = computeSemesterSummary(state.activeSemester);
  const semGrades = state.grades.filter(
    (g) => normalizeSemester(g.semester) === state.activeSemester
  );
  const interroCount = semGrades.filter((g) => g.type === "interro").length;
  const devoirCount = semGrades.filter(
    (g) => g.type === "devoir1" || g.type === "devoir2"
  ).length;

  const avgDisplay =
    summary.status === "ok"
      ? fmtGrade(summary.generalAverage)
      : summary.status === "waiting"
        ? "En attente"
        : "—";
  const avgSub =
    summary.status === "ok"
      ? summary.completeCount === summary.activeCount
        ? "Officielle · " + fmtPoints(summary.totalWeighted) + " pts / " + summary.totalCoef + " coef."
        : "Provisoire (" +
          summary.completeCount +
          "/" +
          summary.activeCount +
          " matières) · " +
          fmtPoints(summary.totalWeighted) +
          " / " +
          summary.totalCoef +
          " coef."
      : summary.status === "waiting"
        ? "En attente : " + summary.startedIncomplete.length + " matière(s) incomplète(s)"
        : "Saisis tes interrogations et tes 2 devoirs";

  let projectionReachable = true;
  let projectionWeighted = 0;
  let projectionCoef = 0;
  let activeSeen = 0;

  const rowsHtml = state.gradeSubjects
    .map((s) => {
      const st = computeSubjectStats(s.id, state.activeSemester);
      if (s.active) {
        activeSeen += 1;
        if (st.complete && st.average !== null) {
          if (st.average + 1e-6 < target) projectionReachable = false;
          projectionWeighted += st.average * st.coef;
          projectionCoef += st.coef;
        } else {
          const need = missingTarget(st, target);
          if (!need || !need.reachable) projectionReachable = false;
          projectionWeighted += target * st.coef;
          projectionCoef += st.coef;
        }
      }
      const interroCell =
        st.moyInterros !== null
          ? fmtGrade(st.moyInterros) + " <small>(" + st.interros.length + ")</small>"
          : "<span class='grade-missing-dash'>—</span>";
      const d1Cell =
        st.d1 !== null ? fmtGrade(st.d1) : "<span class='grade-missing-dash'>—</span>";
      const d2Cell =
        st.d2 !== null ? fmtGrade(st.d2) : "<span class='grade-missing-dash'>—</span>";
      let moyCell: string;
      let coefCell: string;
      if (st.complete && st.average !== null) {
        moyCell =
          "<span class='grade-badge " +
          (st.average < 10 ? "low" : "ok") +
          "'>" +
          fmtGrade(st.average) +
          "</span>";
        coefCell = "<strong>" + fmtPoints(st.weighted) + "</strong>";
      } else if (st.hasAny) {
        moyCell =
          "<span class='grade-wait-muted' title='Manque : " +
          esc(st.missing.join(", ")) +
          "'>attente</span>";
        coefCell = "<span class='grade-missing-dash'>—</span>";
      } else {
        moyCell = "<span class='grade-missing-dash'>—</span>";
        coefCell = "<span class='grade-missing-dash'>—</span>";
      }
      const targetBadge = s.active && !st.complete ? targetBadgeHtml(st, target) : "";
      return (
        "<tr><td><strong>" +
        esc(s.name) +
        "</strong>" +
        (s.active ? "" : " <small>(ancienne)</small>") +
        targetBadge +
        "</td><td>" +
        (s.active ? st.coef : "—") +
        "</td><td>" +
        interroCell +
        "</td><td>" +
        d1Cell +
        "</td><td>" +
        d2Cell +
        "</td><td>" +
        moyCell +
        "</td><td>" +
        coefCell +
        "</td></tr>"
      );
    })
    .join("");

  const avgBox = $("gradeAverages");
  if (avgBox) {
    avgBox.innerHTML =
      "<div style='overflow-x:auto'><table class='grade-table'><thead><tr><th>Matière</th><th>Coef.</th><th>Moy. Interros</th><th>Devoir 1</th><th>Devoir 2</th><th>Moy. matière</th><th>Points</th></tr></thead><tbody>" +
      rowsHtml +
      "</tbody></table></div>";
  }

  const projectionCard =
    projectionReachable && activeSeen > 0 && projectionCoef > 0
      ? "<div class='grade-stat projection'><strong>" +
        fmtGrade(projectionWeighted / projectionCoef) +
        "</strong><span>Projection semestre · si chaque matière atteint l'objectif " +
        String(target) +
        "/20</span></div>"
      : "";

  const sumBox = $("gradeSummary");
  if (sumBox) {
    sumBox.innerHTML =
      "<div class='grade-stat'><strong>" +
      avgDisplay +
      "</strong><span>Moyenne générale · Semestre " +
      state.activeSemester +
      " (" +
      avgSub +
      ")</span></div>" +
      "<div class='grade-stat'><strong>" +
      summary.completeCount +
      "/" +
      summary.activeCount +
      "</strong><span>Matières complètes (Interros + 2 devoirs)</span></div>" +
      "<div class='grade-stat'><strong>" +
      semGrades.length +
      "</strong><span>Notes saisies (" +
      interroCount +
      " interros · " +
      devoirCount +
      " devoirs)</span></div>" +
      projectionCard;
  }

  const list = semGrades.slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const listBox = $("gradeList");
  if (listBox) {
    listBox.innerHTML = list.length
      ? list
          .map(
            (g) =>
              "<div class='grade-row'><div><strong>" +
              esc(g.title) +
              "</strong> <span class='grade-badge " +
              (g.type === "interro" ? "interro" : "devoir") +
              "'>" +
              esc(gradeTypeLabel(g.type)) +
              "</span><small>" +
              esc(subjectName(g.subjectId)) +
              " · " +
              esc(g.date || "") +
              "</small></div><strong>" +
              Number(g.value).toLocaleString("fr-FR") +
              "/20</strong><span><button type='button' data-edit-grade='" +
              esc(g.id) +
              "' aria-label='Modifier'>✏️</button> <button type='button' data-delete-grade='" +
              esc(g.id) +
              "' aria-label='Supprimer'>🗑️</button></span></div>"
          )
          .join("")
      : "<div class='grade-empty'>Aucune note pour le Semestre " +
        state.activeSemester +
        ". Utilise la saisie rapide ci-dessus !</div>";
  }

  const activeOpts = state.gradeSubjects
    .filter((s) => s.active)
    .map((s) => '<option value="' + esc(s.id) + '">' + esc(s.name) + "</option>")
    .join("");

  const gradeSubject = $<HTMLSelectElement>("gradeSubject");
  if (gradeSubject) gradeSubject.innerHTML = activeOpts;
  const qSub = $<HTMLSelectElement>("gqSub");
  if (qSub) {
    const prev = qSub.value;
    qSub.innerHTML = activeOpts;
    if (prev && Array.from(qSub.options).some((o) => o.value === prev)) qSub.value = prev;
  }
}

export function renderCoefficients(): void {
  const box = $("gradeCoefficientList");
  if (!box) return;
  box.innerHTML =
    "<div style='overflow-x:auto'><table class='grade-table'><thead><tr><th>Matière de l’emploi du temps</th><th>Coefficient</th></tr></thead><tbody>" +
    state.gradeSubjects
      .filter((s) => s.active)
      .map(
        (s) =>
          "<tr><td>" +
          esc(s.name) +
          '</td><td><input type="number" min="0" max="20" step="0.5" data-coef="' +
          esc(s.id) +
          '" value="' +
          coefficient(s.id) +
          '" aria-label="Coefficient ' +
          esc(s.name) +
          '"></td></tr>'
      )
      .join("") +
    "</tbody></table></div>";
}

function updateDevoirSlotOptions(subjectId: string, editingGrade: GradeItem | null): void {
  const slotSel = $<HTMLSelectElement>("gradeSlot");
  if (!slotSel) return;
  const sem = state.activeSemester;
  const taken1 = state.grades.some(
    (g) =>
      g.subjectId === subjectId &&
      normalizeSemester(g.semester) === sem &&
      g.type === "devoir1" &&
      (!editingGrade || g.id !== editingGrade.id)
  );
  const taken2 = state.grades.some(
    (g) =>
      g.subjectId === subjectId &&
      normalizeSemester(g.semester) === sem &&
      g.type === "devoir2" &&
      (!editingGrade || g.id !== editingGrade.id)
  );
  slotSel.options[0].textContent = taken1 ? "Devoir 1 (déjà saisi)" : "Devoir 1";
  slotSel.options[0].disabled = taken1;
  slotSel.options[1].textContent = taken2 ? "Devoir 2 (déjà saisi)" : "Devoir 2";
  slotSel.options[1].disabled = taken2;
  if (editingGrade && (editingGrade.type === "devoir1" || editingGrade.type === "devoir2")) {
    slotSel.value = editingGrade.type;
  } else if (!taken1) {
    slotSel.value = "devoir1";
  } else if (!taken2) {
    slotSel.value = "devoir2";
  } else {
    slotSel.value = "devoir1";
  }
}

export function openGradeModal(mode: GradeMode, editGrade?: GradeItem | null): void {
  renderGrades();
  gradeEditId = editGrade ? editGrade.id : null;
  activeGradeMode = editGrade
    ? editGrade.type === "interro"
      ? "interro"
      : "devoir"
    : mode;

  const form = $<HTMLFormElement>("gradeForm");
  const dateIn = $<HTMLInputElement>("gradeDate");
  const errEl = $("gradeError");
  const gradeSelect = $<HTMLSelectElement>("gradeSubject");
  const slotWrap = $("gradeSlotWrap");
  const titleIn = $<HTMLInputElement>("gradeTitle");
  const valIn = $<HTMLInputElement>("gradeValue");
  const dlgTitle = $("gradeDialogTitle");
  const dlg = $<HTMLDialogElement>("gradeDialog");
  if (!form || !dateIn || !gradeSelect || !titleIn || !valIn || !dlg) return;

  form.reset();
  const now = new Date();
  dateIn.value = editGrade
    ? editGrade.date || ""
    : now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
  if (errEl) errEl.textContent = "";

  if (editGrade && !Array.from(gradeSelect.options).some((o) => o.value === editGrade.subjectId)) {
    const archivedOption = document.createElement("option");
    archivedOption.value = editGrade.subjectId;
    archivedOption.textContent = subjectName(editGrade.subjectId) + " (ancienne matière)";
    gradeSelect.appendChild(archivedOption);
  }
  if (editGrade) gradeSelect.value = editGrade.subjectId;

  const isDevoir = activeGradeMode === "devoir";
  if (slotWrap) slotWrap.hidden = !isDevoir;
  titleIn.placeholder = isDevoir ? "Ex. : Devoir surveillé" : "Ex. : Interrogation écrite";
  if (editGrade) {
    valIn.value = String(editGrade.value);
    titleIn.value = editGrade.title;
    if (dlgTitle) {
      dlgTitle.textContent = isDevoir
        ? "✏️ Modifier un devoir (Sem. " + state.activeSemester + ")"
        : "✏️ Modifier une interrogation (Sem. " + state.activeSemester + ")";
    }
  } else if (dlgTitle) {
    dlgTitle.textContent = isDevoir
      ? "＋ Ajouter un devoir (Sem. " + state.activeSemester + ")"
      : "＋ Ajouter une note d'interrogation (Sem. " + state.activeSemester + ")";
  }
  if (isDevoir) updateDevoirSlotOptions(gradeSelect.value, editGrade || null);
  dlg.showModal();
}

export function setupGradesControls(): void {
  const gradeSem = $<HTMLSelectElement>("gradeSemester");
  const recSem = $<HTMLSelectElement>("recSemester");
  const gradeTarget = $<HTMLSelectElement>("gradeTarget");
  const addInterro = $("gradeAddInterro");
  const addDevoir = $("gradeAddDevoir");
  const subSel = $<HTMLSelectElement>("gradeSubject");
  const cancelBtn = $("gradeCancel");
  const qForm = $<HTMLFormElement>("gradeQuickForm");
  const form = $<HTMLFormElement>("gradeForm");
  const listBox = $("gradeList");
  const coefToggle = $("gradeSubjectsToggle");
  const coefSave = $("gradeCoeffSave");

  if (gradeSem) {
    gradeSem.onchange = () => {
      state.activeSemester = normalizeSemester(gradeSem.value);
      emit("grades:changed");
    };
  }
  if (gradeTarget) {
    gradeTarget.value = String(readGradeTarget());
    gradeTarget.onchange = () => {
      const n = Number(gradeTarget.value);
      saveGradeTarget(isGradeTarget(n) ? n : 10);
      renderGrades();
    };
  }
  if (recSem) {
    recSem.onchange = () => {
      state.activeSemester = normalizeSemester(recSem.value);
      emit("grades:changed");
    };
  }
  if (addInterro) addInterro.onclick = () => openGradeModal("interro", null);
  if (addDevoir) addDevoir.onclick = () => openGradeModal("devoir", null);
  if (subSel) {
    subSel.onchange = () => {
      if (activeGradeMode === "devoir") {
        const old = gradeEditId ? state.grades.find((x) => x.id === gradeEditId) || null : null;
        updateDevoirSlotOptions(subSel.value, old);
      }
    };
  }
  if (cancelBtn) cancelBtn.onclick = () => $<HTMLDialogElement>("gradeDialog")?.close();

  /* Saisie rapide en 1 ligne */
  if (qForm) {
    qForm.onsubmit = (e) => {
      e.preventDefault();
      const sub = $<HTMLSelectElement>("gqSub")?.value || "";
      const typeRaw = $<HTMLSelectElement>("gqType")?.value || "interro";
      const type: GradeType =
        typeRaw === "devoir1" || typeRaw === "devoir2" ? typeRaw : "interro";
      const valEl = $<HTMLInputElement>("gqVal");
      const rawVal = valEl?.value.trim() || "";
      const v = Number(rawVal);
      const titleEl = $<HTMLInputElement>("gqTitle");
      const title = titleEl?.value.trim() || gradeTypeLabel(type);
      const errEl = $("gqErr");
      if (errEl) errEl.textContent = "";

      if (!sub) {
        if (errEl) errEl.textContent = "Choisis une matière.";
        return;
      }
      if (rawVal === "" || !Number.isFinite(v) || v < 0 || v > 20) {
        if (errEl) errEl.textContent = "Note invalide (0 à 20).";
        valEl?.focus();
        return;
      }
      if (type === "devoir1" || type === "devoir2") {
        const exists = state.grades.some(
          (g) =>
            g.subjectId === sub &&
            normalizeSemester(g.semester) === state.activeSemester &&
            g.type === type
        );
        if (exists) {
          if (errEl) {
            errEl.textContent =
              gradeTypeLabel(type) +
              " déjà saisi pour " +
              subjectName(sub) +
              " (modifie-le ci-dessous ou choisis l’autre devoir).";
          }
          return;
        }
      }
      state.grades.push({
        id: "gr-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        semester: state.activeSemester,
        subjectId: sub,
        type,
        value: v,
        title,
        date: dateKey()
      });
      if (saveGrades()) {
        if (valEl) valEl.value = "";
        if (titleEl) titleEl.value = "";
        SoundEngine.success();
        emit("grades:changed");
      }
    };
  }

  if (form) {
    form.onsubmit = (e) => {
      e.preventDefault();
      const errEl = $("gradeError");
      const rawVal = $<HTMLInputElement>("gradeValue")?.value.trim() || "";
      const v = Number(rawVal);
      const sub = $<HTMLSelectElement>("gradeSubject")?.value || "";
      const title = $<HTMLInputElement>("gradeTitle")?.value.trim() || "";
      const date = $<HTMLInputElement>("gradeDate")?.value || "";

      if (!title) {
        if (errEl) errEl.textContent = "Indique l’intitulé de l’évaluation.";
        return;
      }
      if (rawVal === "" || !Number.isFinite(v) || v < 0 || v > 20) {
        if (errEl) errEl.textContent = "La note doit être comprise entre 0 et 20.";
        return;
      }

      const old = gradeEditId ? state.grades.find((x) => x.id === gradeEditId) || null : null;
      const slotVal = $<HTMLSelectElement>("gradeSlot")?.value;
      const type: GradeType =
        activeGradeMode === "devoir"
          ? slotVal === "devoir2"
            ? "devoir2"
            : "devoir1"
          : "interro";

      if (type === "devoir1" || type === "devoir2") {
        const existingDevoirs = state.grades.filter(
          (g) =>
            g.subjectId === sub &&
            normalizeSemester(g.semester) === state.activeSemester &&
            (g.type === "devoir1" || g.type === "devoir2") &&
            (!old || g.id !== old.id)
        );
        if (existingDevoirs.length >= 2) {
          if (errEl) {
            errEl.textContent =
              "Maximum 2 devoirs par matière et par semestre atteint. Modifie ou supprime un devoir existant.";
          }
          return;
        }
        if (existingDevoirs.some((g) => g.type === type)) {
          if (errEl) {
            errEl.textContent =
              gradeTypeLabel(type) + " est déjà saisi pour cette matière ce semestre.";
          }
          return;
        }
      }

      const item: GradeItem = {
        id: old
          ? old.id
          : "gr-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        semester: old ? normalizeSemester(old.semester) : state.activeSemester,
        subjectId: sub,
        type,
        value: v,
        title,
        date
      };
      if (old) state.grades[state.grades.indexOf(old)] = item;
      else state.grades.push(item);

      if (saveGrades()) {
        $<HTMLDialogElement>("gradeDialog")?.close();
        gradeEditId = null;
        SoundEngine.success();
        emit("grades:changed");
      }
    };
  }

  if (listBox) {
    listBox.onclick = (e) => {
      const target = e.target as Element | null;
      const edit = target?.closest<HTMLElement>("[data-edit-grade]");
      const del = target?.closest<HTMLElement>("[data-delete-grade]");
      if (edit?.dataset.editGrade) {
        const g = state.grades.find((x) => x.id === edit.dataset.editGrade);
        if (g) openGradeModal(g.type === "interro" ? "interro" : "devoir", g);
      }
      if (del?.dataset.deleteGrade) {
        const id = del.dataset.deleteGrade;
        if (confirm("Supprimer cette note ?")) {
          state.grades = state.grades.filter((x) => x.id !== id);
          saveGrades();
          emit("grades:changed");
        }
      }
    };
  }

  if (coefToggle) {
    coefToggle.onclick = () => {
      const panel = $("gradeCoefficients");
      if (!panel) return;
      panel.hidden = !panel.hidden;
      if (!panel.hidden) renderCoefficients();
    };
  }

  if (coefSave) {
    coefSave.onclick = () => {
      const coefList = $("gradeCoefficientList");
      if (!coefList) return;
      const inputs = coefList.querySelectorAll<HTMLInputElement>("[data-coef]");
      const next: Record<string, number> = {};
      for (let i = 0; i < inputs.length; i++) {
        const n = Number(inputs[i].value);
        if (!Number.isFinite(n) || n < 0 || n > 20) {
          alert("Chaque coefficient doit être compris entre 0 et 20.");
          return;
        }
        const id = inputs[i].dataset.coef;
        if (id) next[id] = n;
      }
      try {
        localStorage.setItem(COEF_KEY, JSON.stringify(next));
        state.gradeCoefficients = next;
        SoundEngine.success();
        emit("grades:changed");
        alert("Coefficients enregistrés.");
      } catch {
        alert("Impossible d'enregistrer les coefficients.");
      }
    };
  }
}
