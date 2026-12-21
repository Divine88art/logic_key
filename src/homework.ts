import { $, esc, pad, niceDate, localDateTime } from "./utils";
import {
  state,
  getAcademicSubjects,
  saveHomework,
  homeworkIsOverdue,
  subjectLabel,
  emit,
  type HomeworkItem,
  type HomeworkPriority
} from "./store";

type HomeworkFilter = "upcoming" | "overdue" | "done" | "all";
type PhotoDbMode = "get" | "put" | "delete";

const PHOTO_DB = "edt-homework-photos-v1";
const PHOTO_STORE = "photos";

let homeworkEditId: string | null = null;
let homeworkFilter: HomeworkFilter = "upcoming";
let pendingPhotoData: string | null = null;
let photoLoadToken = 0;

function openPhotoDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("IndexedDB indisponible"));
      return;
    }
    const req = indexedDB.open(PHOTO_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PHOTO_STORE)) db.createObjectStore(PHOTO_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Ouverture IndexedDB impossible"));
  });
}

function photoDBAction(
  mode: PhotoDbMode,
  id: string,
  value?: string
): Promise<string | undefined> {
  return openPhotoDB().then(
    (db) =>
      new Promise<string | undefined>((resolve, reject) => {
        const tx = db.transaction(PHOTO_STORE, mode === "get" ? "readonly" : "readwrite");
        const store = tx.objectStore(PHOTO_STORE);
        const req =
          mode === "put"
            ? store.put(value, id)
            : mode === "delete"
              ? store.delete(id)
              : store.get(id);
        req.onsuccess = () => {
          resolve(typeof req.result === "string" ? req.result : undefined);
        };
        req.onerror = () => reject(req.error || new Error("Erreur photo"));
        tx.oncomplete = () => db.close();
        tx.onerror = () => {
          db.close();
          reject(tx.error || new Error("Transaction photo impossible"));
        };
      })
  );
}

function compressPhoto(file: File | undefined): Promise<string | null> {
  return new Promise((resolve, reject) => {
    if (!file) {
      resolve(null);
      return;
    }
    if (!file.type || !file.type.startsWith("image/")) {
      reject(new Error("Choisis un fichier image."));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      reject(new Error("Image trop volumineuse (maximum 8 Mo avant compression)."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Lecture de l’image impossible."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Image illisible."));
      img.onload = () => {
        const max = 1400;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Compression d’image indisponible."));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

function setupPhotoPreview(data: string | null): void {
  const img = $<HTMLImageElement>("hwPhotoPreview");
  if (!img) return;
  img.src = data || "";
  img.style.display = data ? "block" : "none";
}

export function openHomework(id?: string | null): void {
  const subjects = getAcademicSubjects();
  if (!subjects.length) {
    alert("Ajoute d'abord une matière dans la gestion des matières.");
    return;
  }
  homeworkEditId = id || null;
  pendingPhotoData = null;
  const token = ++photoLoadToken;

  const photoInput = $<HTMLInputElement>("hwPhoto");
  const photoRemove = $("hwPhotoRemove");
  const subjectSel = $<HTMLSelectElement>("hwSubject");
  const titleIn = $<HTMLInputElement>("hwTitle");
  const dateIn = $<HTMLInputElement>("hwDate");
  const timeIn = $<HTMLInputElement>("hwTime");
  const prioritySel = $<HTMLSelectElement>("hwPriority");
  const notesIn = $<HTMLTextAreaElement>("hwNotes");
  const errEl = $("hwError");
  const delBtn = $("hwDelete");
  const dlgTitle = $("hwDialogTitle");
  const dlg = $<HTMLDialogElement>("dH");
  if (!dlg || !subjectSel || !titleIn || !dateIn || !timeIn || !prioritySel || !notesIn) return;

  if (photoInput) photoInput.value = "";
  setupPhotoPreview(null);
  if (photoRemove) photoRemove.style.display = "none";

  const x = id ? state.homework.find((y) => y.id === id) || null : null;
  subjectSel.innerHTML = subjects
    .map((s) => '<option value="' + esc(s.id) + '">' + esc(s.icon + " " + s.name) + "</option>")
    .join("");
  if (dlgTitle) dlgTitle.textContent = x ? "✏️ Modifier le devoir" : "＋ Ajouter un devoir";
  subjectSel.value =
    x && subjects.some((s) => s.id === x.subjectId) ? x.subjectId : subjects[0].id;
  titleIn.value = x ? x.title : "";
  const now = new Date();
  dateIn.value = x
    ? x.dueDate
    : now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
  timeIn.value = x ? x.dueTime || "" : "";
  prioritySel.value = x ? x.priority || "medium" : "medium";
  notesIn.value = x ? x.notes || "" : "";
  if (errEl) errEl.textContent = "";
  if (delBtn) delBtn.style.display = x ? "" : "none";
  dlg.showModal();

  if (x) {
    photoDBAction("get", x.id)
      .then((data) => {
        if (token !== photoLoadToken) return;
        if (data) {
          pendingPhotoData = data;
          setupPhotoPreview(data);
          if (photoRemove) photoRemove.style.display = "";
        }
      })
      .catch(() => {});
  }
}

export function refreshHomeworkSubjectFilter(): void {
  const f = $<HTMLSelectElement>("hwSubjectFilter");
  if (!f) return;
  const current = f.value;
  f.innerHTML = '<option value="">Toutes les matières</option>';
  getAcademicSubjects().forEach((s) => {
    const o = document.createElement("option");
    o.value = s.id;
    o.textContent = s.icon + " " + s.name;
    f.appendChild(o);
  });
  if (Array.from(f.options).some((o) => o.value === current)) f.value = current;
}

export function renderHomework(): void {
  const statsBox = $("hwStats");
  const listBox = $("hwList");
  if (!statsBox || !listBox) return;

  const pending = state.homework.filter((x) => x.status !== "done");
  const overdue = pending.filter(homeworkIsOverdue);
  const doneCount = state.homework.filter((x) => x.status === "done").length;

  statsBox.innerHTML =
    "<div class='hwstat'><strong>" +
    pending.length +
    "</strong><span>À terminer</span></div><div class='hwstat'><strong>" +
    overdue.length +
    "</strong><span>En retard</span></div><div class='hwstat'><strong>" +
    doneCount +
    "</strong><span>Terminés</span></div>";

  const searchText = ($<HTMLInputElement>("hwSearch")?.value || "").trim().toLocaleLowerCase();
  const subjectFilter = $<HTMLSelectElement>("hwSubjectFilter")?.value || "";
  const list = state.homework.filter((x) => {
    const statusOk =
      homeworkFilter === "done"
        ? x.status === "done"
        : homeworkFilter === "overdue"
          ? homeworkIsOverdue(x)
          : homeworkFilter === "upcoming"
            ? x.status !== "done" && !homeworkIsOverdue(x)
            : true;
    const subjectOk = !subjectFilter || x.subjectId === subjectFilter;
    const hay = [x.title, x.notes || "", subjectLabel(x.subjectId)].join(" ").toLocaleLowerCase();
    return statusOk && subjectOk && (!searchText || hay.indexOf(searchText) !== -1);
  });
  list.sort((a, b) => {
    if (a.status !== b.status) return a.status === "done" ? 1 : -1;
    const da = localDateTime(a.dueDate, a.dueTime)?.getTime() ?? 8640000000000000;
    const db = localDateTime(b.dueDate, b.dueTime)?.getTime() ?? 8640000000000000;
    return da - db;
  });

  listBox.innerHTML = "";
  if (!list.length) {
    const msg =
      searchText || subjectFilter
        ? "Aucun devoir ne correspond à ta recherche ou à ce filtre."
        : homeworkFilter === "overdue"
          ? "Aucun devoir en retard. Bien joué ! 🎉"
          : homeworkFilter === "done"
            ? "Aucun devoir terminé pour le moment."
            : homeworkFilter === "upcoming"
              ? "Tout est à jour ! Ajoute un devoir quand tu en reçois un. ✨"
              : "Aucun devoir enregistré pour le moment.";
    listBox.innerHTML = "<div class='hwempty'><div style='font-size:2rem'>📝</div><p>" + msg + "</p></div>";
    return;
  }

  const priorityLabels: Record<HomeworkPriority, string> = {
    high: "Priorité haute",
    medium: "Priorité normale",
    low: "Priorité basse"
  };

  list.forEach((x) => {
    const over = homeworkIsOverdue(x);
    const done = x.status === "done";
    const card = document.createElement("article");
    card.className = "hwcard";

    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = "hwcheck";
    check.checked = done;
    check.setAttribute(
      "aria-label",
      (done ? "Marquer comme à faire : " : "Marquer comme terminé : ") + x.title
    );
    check.onchange = () => {
      x.status = check.checked ? "done" : "pending";
      saveHomework();
      emit("homework:changed");
    };

    const main = document.createElement("div");
    const title = document.createElement("div");
    title.className = "hwtitle";
    title.textContent = x.title;
    if (done) title.style.textDecoration = "line-through";
    const meta = document.createElement("div");
    meta.className = "hwmeta";
    const subj = document.createElement("span");
    subj.textContent = subjectLabel(x.subjectId);
    meta.appendChild(subj);
    const due = document.createElement("span");
    due.textContent = "📅 " + niceDate(x.dueDate) + (x.dueTime ? " · " + x.dueTime : "");
    meta.appendChild(due);

    const tags = document.createElement("div");
    tags.className = "hwmeta";
    const prKey: HomeworkPriority = x.priority || "medium";
    const pr = document.createElement("span");
    pr.className = "hwtag " + prKey;
    pr.textContent = priorityLabels[prKey] || "Priorité normale";
    tags.appendChild(pr);

    const st = document.createElement("span");
    st.className = "hwtag " + (done ? "done" : over ? "overdue" : "");
    st.textContent = done ? "Terminé" : over ? "En retard" : "À faire";
    tags.appendChild(st);

    main.appendChild(title);
    main.appendChild(meta);
    main.appendChild(tags);
    if (x.notes) {
      const note = document.createElement("div");
      note.className = "hwdesc";
      note.textContent = x.notes;
      main.appendChild(note);
    }

    photoDBAction("get", x.id)
      .then((data) => {
        if (data && card.isConnected) {
          const im = document.createElement("img");
          im.className = "hwphoto";
          im.src = data;
          im.alt = "Photo de l’exercice : " + x.title;
          im.onclick = () => {
            const w = window.open();
            if (w) {
              w.document.title = "Photo du devoir";
              const big = w.document.createElement("img");
              big.src = data;
              big.style.maxWidth = "100%";
              big.style.height = "auto";
              w.document.body.appendChild(big);
            }
          };
          main.appendChild(im);
        }
      })
      .catch(() => {});

    const acts = document.createElement("div");
    acts.className = "hwacts";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "✏️";
    edit.title = "Modifier le devoir";
    edit.setAttribute("aria-label", "Modifier " + x.title);
    edit.onclick = () => openHomework(x.id);
    acts.appendChild(edit);

    card.appendChild(check);
    card.appendChild(main);
    card.appendChild(acts);
    listBox.appendChild(card);
  });
}

export function setupHomeworkControls(): void {
  const addBtn = $("hwAdd");
  const cancelBtn = $("hwCancel");
  const filters = $("hwFilters");
  const search = $<HTMLInputElement>("hwSearch");
  const subFilter = $<HTMLSelectElement>("hwSubjectFilter");
  const photoIn = $<HTMLInputElement>("hwPhoto");
  const photoRm = $("hwPhotoRemove");
  const form = $<HTMLFormElement>("hwForm");
  const delBtn = $("hwDelete");

  if (addBtn) addBtn.onclick = () => openHomework(null);
  if (cancelBtn) cancelBtn.onclick = () => $<HTMLDialogElement>("dH")?.close();

  if (filters) {
    filters.onclick = (e) => {
      const target = e.target as Element | null;
      const b = target?.closest<HTMLButtonElement>("button[data-filter]");
      if (!b?.dataset.filter) return;
      homeworkFilter = b.dataset.filter as HomeworkFilter;
      filters.querySelectorAll<HTMLButtonElement>("button").forEach((x) => {
        x.classList.toggle("on", x === b);
      });
      renderHomework();
    };
  }

  if (search) search.oninput = renderHomework;
  if (subFilter) subFilter.onchange = renderHomework;

  if (photoIn) {
    photoIn.onchange = () => {
      const file = photoIn.files && photoIn.files[0];
      if (!file) return;
      const errEl = $("hwError");
      if (errEl) errEl.textContent = "Compression de la photo…";
      compressPhoto(file)
        .then((data) => {
          pendingPhotoData = data;
          setupPhotoPreview(data);
          if (photoRm) photoRm.style.display = "";
          if (errEl) errEl.textContent = "";
        })
        .catch((err: unknown) => {
          pendingPhotoData = null;
          setupPhotoPreview(null);
          if (errEl) {
            errEl.textContent =
              err instanceof Error ? err.message : "Impossible de traiter la photo.";
          }
          photoIn.value = "";
        });
    };
  }

  if (photoRm) {
    photoRm.onclick = () => {
      pendingPhotoData = "";
      if (photoIn) photoIn.value = "";
      setupPhotoPreview(null);
      photoRm.style.display = "none";
    };
  }

  if (form) {
    form.onsubmit = (e) => {
      e.preventDefault();
      const errEl = $("hwError");
      const title = $<HTMLInputElement>("hwTitle")?.value.trim() || "";
      const date = $<HTMLInputElement>("hwDate")?.value || "";
      const time = $<HTMLInputElement>("hwTime")?.value || "";
      const subjectId = $<HTMLSelectElement>("hwSubject")?.value || "";
      const priorityRaw = $<HTMLSelectElement>("hwPriority")?.value || "medium";
      const priority: HomeworkPriority =
        priorityRaw === "high" || priorityRaw === "low" ? priorityRaw : "medium";
      const notes = $<HTMLTextAreaElement>("hwNotes")?.value.trim() || "";

      if (!title) {
        if (errEl) errEl.textContent = "Donne un titre au devoir.";
        return;
      }
      if (!date) {
        if (errEl) errEl.textContent = "Choisis une date limite.";
        return;
      }
      if (!localDateTime(date, time)) {
        if (errEl) errEl.textContent = "La date ou l'heure n'est pas valide.";
        return;
      }

      const old = homeworkEditId
        ? state.homework.find((x) => x.id === homeworkEditId) || null
        : null;
      const item: HomeworkItem = {
        id: old
          ? old.id
          : "hw-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8),
        subjectId,
        title,
        dueDate: date,
        dueTime: time,
        priority,
        status: old ? old.status : "pending",
        notes,
        createdAt: old ? old.createdAt : new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      const saveBtn = $<HTMLButtonElement>("hwSave");
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = "Enregistrement…";
      }

      const photoJob: Promise<unknown> =
        pendingPhotoData === null
          ? Promise.resolve("keep")
          : pendingPhotoData === ""
            ? photoDBAction("delete", item.id).then(() => null)
            : photoDBAction("put", item.id, pendingPhotoData).then(() => true);

      photoJob
        .then(() => {
          if (old) state.homework[state.homework.indexOf(old)] = item;
          else state.homework.push(item);

          if (saveHomework()) {
            $<HTMLDialogElement>("dH")?.close();
            homeworkFilter = "all";
            filters?.querySelectorAll<HTMLButtonElement>("button").forEach((b) => {
              b.classList.toggle("on", b.dataset.filter === "all");
            });
            emit("homework:changed");
            emit("navigate", { universe: "school", view: "homework" });
          } else if (!old) {
            state.homework = state.homework.filter((y) => y.id !== item.id);
          }
        })
        .catch(() => {
          if (errEl) {
            errEl.textContent =
              "Impossible de sauvegarder la photo sur cet appareil. Essaie une image plus petite.";
          }
        })
        .finally(() => {
          if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.textContent = "Enregistrer";
          }
        });
    };
  }

  if (delBtn) {
    delBtn.onclick = () => {
      if (!homeworkEditId) return;
      const x = state.homework.find((y) => y.id === homeworkEditId);
      if (!x) return;
      if (confirm("Supprimer le devoir « " + x.title + " » ?")) {
        const idToRemove = homeworkEditId;
        state.homework = state.homework.filter((y) => y.id !== idToRemove);
        photoDBAction("delete", idToRemove).catch(() => {});
        if (saveHomework()) {
          $<HTMLDialogElement>("dH")?.close();
          emit("homework:changed");
        }
      }
    };
  }
}
