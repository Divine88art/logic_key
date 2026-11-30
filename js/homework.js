import { $, esc, pad, niceDate, localDateTime } from "./utils.js";
import { state, getAcademicSubjects, saveHomework, homeworkIsOverdue, subjectLabel, emit } from "./store.js";

var PHOTO_DB = "edt-homework-photos-v1";
var PHOTO_STORE = "photos";
var homeworkEditId = null;
var homeworkFilter = "upcoming";
var pendingPhotoData = null;
var photoLoadToken = 0;

function openPhotoDB() {
 return new Promise(function (resolve, reject) {
  if (!window.indexedDB) { reject(new Error("IndexedDB indisponible")); return; }
  var req = indexedDB.open(PHOTO_DB, 1);
  req.onupgradeneeded = function () {
   var db = req.result;
   if (!db.objectStoreNames.contains(PHOTO_STORE)) db.createObjectStore(PHOTO_STORE);
  };
  req.onsuccess = function () { resolve(req.result); };
  req.onerror = function () { reject(req.error || new Error("Ouverture IndexedDB impossible")); };
 });
}

function photoDBAction(mode, id, value) {
 return openPhotoDB().then(function (db) {
  return new Promise(function (resolve, reject) {
   var tx = db.transaction(PHOTO_STORE, mode === "get" ? "readonly" : "readwrite");
   var store = tx.objectStore(PHOTO_STORE);
   var req = mode === "put" ? store.put(value, id) : mode === "delete" ? store.delete(id) : store.get(id);
   req.onsuccess = function () { resolve(req.result); };
   req.onerror = function () { reject(req.error || new Error("Erreur photo")); };
   tx.oncomplete = function () { db.close(); };
   tx.onerror = function () { db.close(); reject(tx.error || new Error("Transaction photo impossible")); };
  });
 });
}

function compressPhoto(file) {
 return new Promise(function (resolve, reject) {
  if (!file) { resolve(null); return; }
  if (!file.type || file.type.indexOf("image/") !== 0) { reject(new Error("Choisis un fichier image.")); return; }
  if (file.size > 8 * 1024 * 1024) { reject(new Error("Image trop volumineuse (maximum 8 Mo avant compression).")); return; }
  var reader = new FileReader();
  reader.onerror = function () { reject(new Error("Lecture de l’image impossible.")); };
  reader.onload = function () {
   var img = new Image();
   img.onerror = function () { reject(new Error("Image illisible.")); };
   img.onload = function () {
    var max = 1400, scale = Math.min(1, max / Math.max(img.width, img.height));
    var canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    var ctx = canvas.getContext("2d");
    if (!ctx) { reject(new Error("Compression d’image indisponible.")); return; }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    resolve(canvas.toDataURL("image/jpeg", 0.78));
   };
   img.src = reader.result;
  };
  reader.readAsDataURL(file);
 });
}

function setupPhotoPreview(data) {
 var img = $("hwPhotoPreview");
 img.src = data || "";
 img.style.display = data ? "block" : "none";
}

export function openHomework(id) {
 var subjects = getAcademicSubjects();
 if (!subjects.length) { alert("Ajoute d'abord une matière dans la gestion des matières."); return; }
 homeworkEditId = id || null;
 pendingPhotoData = null;
 var token = ++photoLoadToken;
 $("hwPhoto").value = "";
 setupPhotoPreview(null);
 $("hwPhotoRemove").style.display = "none";
 var x = id ? state.homework.find(function (y) { return y.id === id; }) : null;
 $("hwSubject").innerHTML = subjects.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.icon + " " + s.name) + "</option>"; }).join("");
 $("hwDialogTitle").textContent = x ? "✏️ Modifier le devoir" : "＋ Ajouter un devoir";
 $("hwSubject").value = x && subjects.some(function (s) { return s.id === x.subjectId; }) ? x.subjectId : subjects[0].id;
 $("hwTitle").value = x ? x.title : "";
 var now = new Date();
 $("hwDate").value = x ? x.dueDate : now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
 $("hwTime").value = x ? (x.dueTime || "") : "";
 $("hwPriority").value = x ? x.priority || "medium" : "medium";
 $("hwNotes").value = x ? x.notes || "" : "";
 $("hwError").textContent = "";
 $("hwDelete").style.display = x ? "" : "none";
 $("dH").showModal();
 if (x) {
  photoDBAction("get", x.id).then(function (data) {
   if (token !== photoLoadToken) return;
   if (data) {
    pendingPhotoData = data;
    setupPhotoPreview(data);
    $("hwPhotoRemove").style.display = "";
   }
  }).catch(function () {});
 }
}

export function refreshHomeworkSubjectFilter() {
 var f = $("hwSubjectFilter");
 if (!f) return;
 var current = f.value;
 f.innerHTML = '<option value="">Toutes les matières</option>';
 getAcademicSubjects().forEach(function (s) {
  var o = document.createElement("option");
  o.value = s.id;
  o.textContent = s.icon + " " + s.name;
  f.appendChild(o);
 });
 if (Array.prototype.some.call(f.options, function (o) { return o.value === current; })) f.value = current;
}

export function renderHomework() {
 var pending = state.homework.filter(function (x) { return x.status !== "done"; });
 var overdue = pending.filter(homeworkIsOverdue);
 $("hwStats").innerHTML = "<div class='hwstat'><strong>" + pending.length + "</strong><span>À terminer</span></div><div class='hwstat'><strong>" + overdue.length + "</strong><span>En retard</span></div><div class='hwstat'><strong>" + state.homework.filter(function (x) { return x.status === "done"; }).length + "</strong><span>Terminés</span></div>";

 var searchText = (($("hwSearch") && $("hwSearch").value) || "").trim().toLocaleLowerCase();
 var subjectFilter = ($("hwSubjectFilter") && $("hwSubjectFilter").value) || "";
 var list = state.homework.filter(function (x) {
  var statusOk = homeworkFilter === "done" ? x.status === "done" : homeworkFilter === "overdue" ? homeworkIsOverdue(x) : homeworkFilter === "upcoming" ? x.status !== "done" && !homeworkIsOverdue(x) : true;
  var subjectOk = !subjectFilter || x.subjectId === subjectFilter;
  var hay = [x.title, x.notes, subjectLabel(x.subjectId)].join(" ").toLocaleLowerCase();
  return statusOk && subjectOk && (!searchText || hay.indexOf(searchText) !== -1);
 });
 list.sort(function (a, b) {
  if (a.status !== b.status) return a.status === "done" ? 1 : -1;
  return (localDateTime(a.dueDate, a.dueTime) || new Date(8640000000000000)) - (localDateTime(b.dueDate, b.dueTime) || new Date(8640000000000000));
 });

 $("hwList").innerHTML = "";
 if (!list.length) {
  var msg = (searchText || subjectFilter)
   ? "Aucun devoir ne correspond à ta recherche ou à ce filtre."
   : homeworkFilter === "overdue" ? "Aucun devoir en retard. Bien joué ! 🎉"
   : homeworkFilter === "done" ? "Aucun devoir terminé pour le moment."
   : homeworkFilter === "upcoming" ? "Tout est à jour ! Ajoute un devoir quand tu en reçois un. ✨"
   : "Aucun devoir enregistré pour le moment.";
  $("hwList").innerHTML = "<div class='hwempty'><div style='font-size:2rem'>📝</div><p>" + msg + "</p></div>";
  return;
 }

 list.forEach(function (x) {
  var over = homeworkIsOverdue(x), done = x.status === "done", card = document.createElement("article");
  card.className = "hwcard";
  var check = document.createElement("input");
  check.type = "checkbox"; check.className = "hwcheck"; check.checked = done;
  check.setAttribute("aria-label", (done ? "Marquer comme à faire : " : "Marquer comme terminé : ") + x.title);
  check.onchange = function () {
   x.status = check.checked ? "done" : "pending";
   saveHomework();
   emit("homework:changed");
  };

  var main = document.createElement("div");
  var title = document.createElement("div"); title.className = "hwtitle"; title.textContent = x.title;
  if (done) title.style.textDecoration = "line-through";
  var meta = document.createElement("div"); meta.className = "hwmeta";
  var subj = document.createElement("span"); subj.textContent = subjectLabel(x.subjectId); meta.appendChild(subj);
  var due = document.createElement("span"); due.textContent = "📅 " + niceDate(x.dueDate) + (x.dueTime ? " · " + x.dueTime : ""); meta.appendChild(due);
  var tags = document.createElement("div"); tags.className = "hwmeta";
  var pr = document.createElement("span"); pr.className = "hwtag " + (x.priority || "medium"); pr.textContent = { high: "Priorité haute", medium: "Priorité normale", low: "Priorité basse" }[x.priority] || "Priorité normale"; tags.appendChild(pr);
  var st = document.createElement("span"); st.className = "hwtag " + (done ? "done" : over ? "overdue" : ""); st.textContent = done ? "Terminé" : over ? "En retard" : "À faire"; tags.appendChild(st);
  main.appendChild(title); main.appendChild(meta); main.appendChild(tags);
  if (x.notes) { var note = document.createElement("div"); note.className = "hwdesc"; note.textContent = x.notes; main.appendChild(note); }

  photoDBAction("get", x.id).then(function (data) {
   if (data && card.isConnected) {
    var im = document.createElement("img"); im.className = "hwphoto"; im.src = data; im.alt = "Photo de l’exercice : " + x.title;
    im.onclick = function () {
     var w = window.open();
     if (w) { w.document.title = "Photo du devoir"; var big = w.document.createElement("img"); big.src = data; big.style.maxWidth = "100%"; big.style.height = "auto"; w.document.body.appendChild(big); }
    };
    main.appendChild(im);
   }
  }).catch(function () {});

  var acts = document.createElement("div"); acts.className = "hwacts";
  var edit = document.createElement("button"); edit.type = "button"; edit.textContent = "✏️";
  edit.title = "Modifier le devoir"; edit.setAttribute("aria-label", "Modifier " + x.title);
  edit.onclick = function () { openHomework(x.id); };
  acts.appendChild(edit);
  card.appendChild(check); card.appendChild(main); card.appendChild(acts);
  $("hwList").appendChild(card);
 });
}

export function setupHomeworkControls() {
 $("hwAdd").onclick = function () { openHomework(null); };
 $("hwCancel").onclick = function () { $("dH").close(); };
 $("hwFilters").onclick = function (e) {
  var b = e.target.closest("button[data-filter]"); if (!b) return;
  homeworkFilter = b.dataset.filter;
  [].forEach.call($("hwFilters").querySelectorAll("button"), function (x) { x.classList.toggle("on", x === b); });
  renderHomework();
 };
 $("hwSearch").oninput = renderHomework;
 $("hwSubjectFilter").onchange = renderHomework;

 $("hwPhoto").onchange = function () {
  var file = this.files && this.files[0]; if (!file) return;
  $("hwError").textContent = "Compression de la photo…";
  compressPhoto(file).then(function (data) {
   pendingPhotoData = data; setupPhotoPreview(data); $("hwPhotoRemove").style.display = ""; $("hwError").textContent = "";
  }).catch(function (err) {
   pendingPhotoData = null; setupPhotoPreview(null); $("hwError").textContent = err.message || "Impossible de traiter la photo."; $("hwPhoto").value = "";
  });
 };
 $("hwPhotoRemove").onclick = function () { pendingPhotoData = ""; $("hwPhoto").value = ""; setupPhotoPreview(null); this.style.display = "none"; };

 $("hwForm").onsubmit = function (e) {
  e.preventDefault();
  var title = $("hwTitle").value.trim(), date = $("hwDate").value, time = $("hwTime").value, subjectId = $("hwSubject").value;
  if (!title) { $("hwError").textContent = "Donne un titre au devoir."; return; }
  if (!date) { $("hwError").textContent = "Choisis une date limite."; return; }
  if (!localDateTime(date, time)) { $("hwError").textContent = "La date ou l'heure n'est pas valide."; return; }
  var old = homeworkEditId ? state.homework.find(function (x) { return x.id === homeworkEditId; }) : null;
  var item = {
   id: old ? old.id : ("hw-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8)),
   subjectId: subjectId, title: title, dueDate: date, dueTime: time, priority: $("hwPriority").value,
   status: old ? old.status : "pending", notes: $("hwNotes").value.trim(),
   createdAt: old ? old.createdAt : new Date().toISOString(), updatedAt: new Date().toISOString()
  };
  var saveBtn = $("hwSave"); saveBtn.disabled = true; saveBtn.textContent = "Enregistrement…";
  var photoJob = pendingPhotoData === null
   ? Promise.resolve("keep")
   : pendingPhotoData === "" ? photoDBAction("delete", item.id).then(function () { return null; }) : photoDBAction("put", item.id, pendingPhotoData).then(function () { return true; });
  photoJob.then(function () {
   if (old) state.homework[state.homework.indexOf(old)] = item; else state.homework.push(item);
   if (saveHomework()) {
    $("dH").close(); homeworkFilter = "all";
    [].forEach.call($("hwFilters").querySelectorAll("button"), function (b) { b.classList.toggle("on", b.dataset.filter === "all"); });
    emit("homework:changed");
    emit("navigate", { universe: "school", view: "homework" });
   } else if (!old) {
    state.homework = state.homework.filter(function (y) { return y.id !== item.id; });
   }
  }).catch(function () { $("hwError").textContent = "Impossible de sauvegarder la photo sur cet appareil. Essaie une image plus petite."; })
   .finally(function () { saveBtn.disabled = false; saveBtn.textContent = "Enregistrer"; });
 };

 $("hwDelete").onclick = function () {
  var x = state.homework.find(function (y) { return y.id === homeworkEditId; }); if (!x) return;
  if (confirm("Supprimer le devoir « " + x.title + " » ?")) {
   state.homework = state.homework.filter(function (y) { return y.id !== homeworkEditId; });
   photoDBAction("delete", homeworkEditId).catch(function () {});
   if (saveHomework()) { $("dH").close(); emit("homework:changed"); }
  }
 };
}
