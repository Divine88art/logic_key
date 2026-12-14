import { $, esc, pad, dateKey } from "./utils.js";
import {
 state, COEF_KEY, saveGrades, syncGradeSubjects, subjectName, coefficient, normalizeSemester, emit
} from "./store.js";
import {
 computeSubjectStats, computeSemesterSummary, fmtGrade, fmtPoints, gradeTypeLabel
} from "./recommendations.js";
import { SoundEngine } from "./audio.js";

var gradeEditId = null;
var activeGradeMode = "interro";

export function renderGrades() {
 syncGradeSubjects();
 $("gradeSemester").value = String(state.activeSemester);
 $("recSemester").value = String(state.activeSemester);

 var summary = computeSemesterSummary(state.activeSemester);
 var semGrades = state.grades.filter(function (g) { return normalizeSemester(g.semester) === state.activeSemester; });
 var interroCount = semGrades.filter(function (g) { return g.type === "interro"; }).length;
 var devoirCount = semGrades.filter(function (g) { return g.type === "devoir1" || g.type === "devoir2"; }).length;

 var avgDisplay = summary.status === "ok" ? fmtGrade(summary.generalAverage) : summary.status === "waiting" ? "En attente" : "—";
 var avgSub = summary.status === "ok"
  ? (summary.completeCount === summary.activeCount ? "Officielle · " + fmtPoints(summary.totalWeighted) + " pts / " + summary.totalCoef + " coef." : "Provisoire (" + summary.completeCount + "/" + summary.activeCount + " matières) · " + fmtPoints(summary.totalWeighted) + " / " + summary.totalCoef + " coef.")
  : summary.status === "waiting" ? "En attente : " + summary.startedIncomplete.length + " matière(s) incomplète(s)" : "Saisis tes interrogations et tes 2 devoirs";

 $("gradeSummary").innerHTML =
  "<div class='grade-stat'><strong>" + avgDisplay + "</strong><span>Moyenne générale · Semestre " + state.activeSemester + " (" + avgSub + ")</span></div>" +
  "<div class='grade-stat'><strong>" + summary.completeCount + "/" + summary.activeCount + "</strong><span>Matières complètes (Interros + 2 devoirs)</span></div>" +
  "<div class='grade-stat'><strong>" + semGrades.length + "</strong><span>Notes saisies (" + interroCount + " interros · " + devoirCount + " devoirs)</span></div>";

 var rowsHtml = state.gradeSubjects.map(function (s) {
  var st = computeSubjectStats(s.id, state.activeSemester);
  var interroCell = st.moyInterros !== null ? fmtGrade(st.moyInterros) + " <small>(" + st.interros.length + ")</small>" : "<span class='grade-missing-dash'>—</span>";
  var d1Cell = st.d1 !== null ? fmtGrade(st.d1) : "<span class='grade-missing-dash'>—</span>";
  var d2Cell = st.d2 !== null ? fmtGrade(st.d2) : "<span class='grade-missing-dash'>—</span>";
  var moyCell, coefCell;
  if (st.complete) {
   moyCell = "<span class='grade-badge " + (st.average < 10 ? "low" : "ok") + "'>" + fmtGrade(st.average) + "</span>";
   coefCell = "<strong>" + fmtPoints(st.weighted) + "</strong>";
  } else if (st.hasAny) {
   moyCell = "<span class='grade-wait-muted' title='Manque : " + esc(st.missing.join(", ")) + "'>attente</span>";
   coefCell = "<span class='grade-missing-dash'>—</span>";
  } else {
   moyCell = "<span class='grade-missing-dash'>—</span>";
   coefCell = "<span class='grade-missing-dash'>—</span>";
  }
  return "<tr><td><strong>" + esc(s.name) + "</strong>" + (s.active ? "" : " <small>(ancienne)</small>") + "</td><td>" + (s.active ? st.coef : "—") + "</td><td>" + interroCell + "</td><td>" + d1Cell + "</td><td>" + d2Cell + "</td><td>" + moyCell + "</td><td>" + coefCell + "</td></tr>";
 }).join("");

 $("gradeAverages").innerHTML = "<div style='overflow-x:auto'><table class='grade-table'><thead><tr><th>Matière</th><th>Coef.</th><th>Moy. Interros</th><th>Devoir 1</th><th>Devoir 2</th><th>Moy. matière</th><th>Points</th></tr></thead><tbody>" + rowsHtml + "</tbody></table></div>";

 var list = semGrades.slice().sort(function (a, b) { return (b.date || "").localeCompare(a.date || ""); });
 $("gradeList").innerHTML = list.length ? list.map(function (g) {
  return "<div class='grade-row'><div><strong>" + esc(g.title) + "</strong> <span class='grade-badge " + (g.type === "interro" ? "interro" : "devoir") + "'>" + esc(gradeTypeLabel(g.type)) + "</span><small>" + esc(subjectName(g.subjectId)) + " · " + esc(g.date || "") + "</small></div><strong>" + Number(g.value).toLocaleString("fr-FR") + "/20</strong><span><button type='button' data-edit-grade='" + esc(g.id) + "' aria-label='Modifier'>✏️</button> <button type='button' data-delete-grade='" + esc(g.id) + "' aria-label='Supprimer'>🗑️</button></span></div>";
 }).join("") : "<div class='grade-empty'>Aucune note pour le Semestre " + state.activeSemester + ". Utilise la saisie rapide ci-dessus !</div>";

 var activeOpts = state.gradeSubjects.filter(function (s) { return s.active; }).map(function (s) {
  return '<option value="' + esc(s.id) + '">' + esc(s.name) + "</option>";
 }).join("");

 $("gradeSubject").innerHTML = activeOpts;
 var qSub = $("gqSub");
 if (qSub) {
  var prev = qSub.value;
  qSub.innerHTML = activeOpts;
  if (prev && Array.prototype.some.call(qSub.options, function (o) { return o.value === prev; })) qSub.value = prev;
 }
}

export function renderCoefficients() {
 $("gradeCoefficientList").innerHTML = "<div style='overflow-x:auto'><table class='grade-table'><thead><tr><th>Matière de l’emploi du temps</th><th>Coefficient</th></tr></thead><tbody>" + state.gradeSubjects.filter(function (s) { return s.active; }).map(function (s) {
  return '<tr><td>' + esc(s.name) + '</td><td><input type="number" min="0" max="20" step="0.5" data-coef="' + esc(s.id) + '" value="' + coefficient(s.id) + '" aria-label="Coefficient ' + esc(s.name) + '"></td></tr>';
 }).join("") + "</tbody></table></div>";
}

function updateDevoirSlotOptions(subjectId, editingGrade) {
 var slotSel = $("gradeSlot"); if (!slotSel) return;
 var sem = state.activeSemester;
 var taken1 = state.grades.some(function (g) { return g.subjectId === subjectId && normalizeSemester(g.semester) === sem && g.type === "devoir1" && (!editingGrade || g.id !== editingGrade.id); });
 var taken2 = state.grades.some(function (g) { return g.subjectId === subjectId && normalizeSemester(g.semester) === sem && g.type === "devoir2" && (!editingGrade || g.id !== editingGrade.id); });
 slotSel.options[0].textContent = taken1 ? "Devoir 1 (déjà saisi)" : "Devoir 1"; slotSel.options[0].disabled = taken1;
 slotSel.options[1].textContent = taken2 ? "Devoir 2 (déjà saisi)" : "Devoir 2"; slotSel.options[1].disabled = taken2;
 if (editingGrade && (editingGrade.type === "devoir1" || editingGrade.type === "devoir2")) slotSel.value = editingGrade.type;
 else if (!taken1) slotSel.value = "devoir1";
 else if (!taken2) slotSel.value = "devoir2";
 else slotSel.value = "devoir1";
}

export function openGradeModal(mode, editGrade) {
 renderGrades();
 gradeEditId = editGrade ? editGrade.id : null;
 activeGradeMode = editGrade ? (editGrade.type === "interro" ? "interro" : "devoir") : mode;
 $("gradeForm").reset();
 var now = new Date();
 $("gradeDate").value = editGrade ? (editGrade.date || "") : now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
 $("gradeError").textContent = "";
 var gradeSelect = $("gradeSubject");
 if (editGrade && !Array.prototype.some.call(gradeSelect.options, function (o) { return o.value === editGrade.subjectId; })) {
  var archivedOption = document.createElement("option"); archivedOption.value = editGrade.subjectId;
  archivedOption.textContent = subjectName(editGrade.subjectId) + " (ancienne matière)"; gradeSelect.appendChild(archivedOption);
 }
 if (editGrade) gradeSelect.value = editGrade.subjectId;
 var isDevoir = activeGradeMode === "devoir";
 $("gradeSlotWrap").hidden = !isDevoir;
 $("gradeTitle").placeholder = isDevoir ? "Ex. : Devoir surveillé" : "Ex. : Interrogation écrite";
 if (editGrade) {
  $("gradeValue").value = editGrade.value; $("gradeTitle").value = editGrade.title;
  $("gradeDialogTitle").textContent = isDevoir ? "✏️ Modifier un devoir (Sem. " + state.activeSemester + ")" : "✏️ Modifier une interrogation (Sem. " + state.activeSemester + ")";
 } else {
  $("gradeDialogTitle").textContent = isDevoir ? "＋ Ajouter un devoir (Sem. " + state.activeSemester + ")" : "＋ Ajouter une note d'interrogation (Sem. " + state.activeSemester + ")";
 }
 if (isDevoir) updateDevoirSlotOptions(gradeSelect.value, editGrade);
 $("gradeDialog").showModal();
}

export function setupGradesControls() {
 $("gradeSemester").onchange = function () { state.activeSemester = normalizeSemester(this.value); emit("grades:changed"); };
 $("recSemester").onchange = function () { state.activeSemester = normalizeSemester(this.value); emit("grades:changed"); };
 $("gradeAddInterro").onclick = function () { openGradeModal("interro", null); };
 $("gradeAddDevoir").onclick = function () { openGradeModal("devoir", null); };
 $("gradeSubject").onchange = function () {
  if (activeGradeMode === "devoir") {
   var old = gradeEditId ? state.grades.find(function (x) { return x.id === gradeEditId; }) : null;
   updateDevoirSlotOptions(this.value, old);
  }
 };
 $("gradeCancel").onclick = function () { $("gradeDialog").close(); };

 /* Saisie rapide en 1 ligne */
 var qForm = $("gradeQuickForm");
 if (qForm) {
  qForm.onsubmit = function (e) {
   e.preventDefault();
   var sub = $("gqSub").value, type = $("gqType").value, rawVal = $("gqVal").value.trim(), v = Number(rawVal);
   var title = $("gqTitle").value.trim() || gradeTypeLabel(type);
   var errEl = $("gqErr");
   errEl.textContent = "";

   if (!sub) { errEl.textContent = "Choisis une matière."; return; }
   if (rawVal === "" || !Number.isFinite(v) || v < 0 || v > 20) {
    errEl.textContent = "Note invalide (0 à 20).";
    $("gqVal").focus();
    return;
   }
   if (type === "devoir1" || type === "devoir2") {
    var exists = state.grades.some(function (g) {
     return g.subjectId === sub && normalizeSemester(g.semester) === state.activeSemester && g.type === type;
    });
    if (exists) {
     errEl.textContent = gradeTypeLabel(type) + " déjà saisi pour " + subjectName(sub) + " (modifie-le ci-dessous ou choisis l’autre devoir).";
     return;
    }
   }
   state.grades.push({
    id: "gr-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    semester: state.activeSemester,
    subjectId: sub,
    type: type,
    value: v,
    title: title,
    date: dateKey()
   });
   if (saveGrades()) {
    $("gqVal").value = "";
    $("gqTitle").value = "";
    SoundEngine.success();
    emit("grades:changed");
   }
  };
 }

 $("gradeForm").onsubmit = function (e) {
  e.preventDefault();
  var rawVal = $("gradeValue").value.trim(), v = Number(rawVal), sub = $("gradeSubject").value, title = $("gradeTitle").value.trim(), date = $("gradeDate").value;
  if (!title) { $("gradeError").textContent = "Indique l’intitulé de l’évaluation."; return; }
  if (rawVal === "" || !Number.isFinite(v) || v < 0 || v > 20) { $("gradeError").textContent = "La note doit être comprise entre 0 et 20."; return; }
  var old = gradeEditId ? state.grades.find(function (x) { return x.id === gradeEditId; }) : null;
  var type = activeGradeMode === "devoir" ? $("gradeSlot").value : "interro";
  if (type === "devoir1" || type === "devoir2") {
   var existingDevoirs = state.grades.filter(function (g) {
    return g.subjectId === sub && normalizeSemester(g.semester) === state.activeSemester && (g.type === "devoir1" || g.type === "devoir2") && (!old || g.id !== old.id);
   });
   if (existingDevoirs.length >= 2) { $("gradeError").textContent = "Maximum 2 devoirs par matière et par semestre atteint. Modifie ou supprime un devoir existant."; return; }
   if (existingDevoirs.some(function (g) { return g.type === type; })) { $("gradeError").textContent = gradeTypeLabel(type) + " est déjà saisi pour cette matière ce semestre."; return; }
  }
  var item = {
   id: old ? old.id : ("gr-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)),
   semester: old ? normalizeSemester(old.semester) : state.activeSemester,
   subjectId: sub, type: type, value: v, title: title, date: date
  };
  if (old) state.grades[state.grades.indexOf(old)] = item; else state.grades.push(item);
  if (saveGrades()) { $("gradeDialog").close(); gradeEditId = null; SoundEngine.success(); emit("grades:changed"); }
 };

 $("gradeList").onclick = function (e) {
  var edit = e.target.closest("[data-edit-grade]"), del = e.target.closest("[data-delete-grade]");
  if (edit) { var g = state.grades.find(function (x) { return x.id === edit.dataset.editGrade; }); if (g) openGradeModal(g.type === "interro" ? "interro" : "devoir", g); }
  if (del) {
   var id = del.dataset.deleteGrade;
   if (confirm("Supprimer cette note ?")) { state.grades = state.grades.filter(function (x) { return x.id !== id; }); saveGrades(); emit("grades:changed"); }
  }
 };

 $("gradeSubjectsToggle").onclick = function () {
  $("gradeCoefficients").hidden = !$("gradeCoefficients").hidden;
  if (!$("gradeCoefficients").hidden) renderCoefficients();
 };
 $("gradeCoeffSave").onclick = function () {
  var inputs = $("gradeCoefficientList").querySelectorAll("[data-coef]"), next = {};
  for (var i = 0; i < inputs.length; i++) {
   var n = Number(inputs[i].value);
   if (!Number.isFinite(n) || n < 0 || n > 20) { alert("Chaque coefficient doit être compris entre 0 et 20."); return; }
   next[inputs[i].dataset.coef] = n;
  }
  try {
   localStorage.setItem(COEF_KEY, JSON.stringify(next));
   state.gradeCoefficients = next;
   SoundEngine.success();
   emit("grades:changed");
   alert("Coefficients enregistrés.");
  } catch (e) { alert("Impossible d'enregistrer les coefficients."); }
 };
}
