import { $, dateKey } from "./utils";
import { SoundEngine } from "./audio";

const BACKUP_KEYS: readonly string[] = [
  "edt-meta-v1",
  "edt-data",
  "edt-life-data",
  "edt-homework-v1",
  "edt-grades-v1",
  "edt-grade-coefficients-v1",
  "edt-events-v1",
  "edt-guideline-done-v1",
  "edt-th",
  "edt-audio-v1",
  "edt-homework-reminders-v1"
];

interface DrawerDragState {
  pointerId: number;
  mode: "opening" | "closing";
  startX: number;
  startY: number;
  lastX: number;
  lastT: number;
  vx: number;
  width: number;
  active: boolean;
}

let isOpen = false;
let drag: DrawerDragState | null = null;

function isReducedMotion(): boolean {
  return Boolean(
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function hasBlockingOverlay(): boolean {
  if (document.querySelector("dialog[open]")) return true;
  const sp = $("splashScreen");
  const kn = $("keynoteOverlay");
  if (sp && !sp.hidden) return true;
  if (kn && !kn.hidden) return true;
  return false;
}

function rubberBand(overPx: number): number {
  if (overPx <= 0) return 0;
  return Math.min(44, Math.sqrt(overPx) * 2.4);
}

function setWaveCurve(bendPx: number, yPct: number): void {
  const path = $("drawerWavePath");
  if (!path) return;
  const b = Math.max(0, Math.min(36, bendPx));
  const y = Math.max(10, Math.min(90, yPct));
  path.setAttribute("d", "M0 0 Q " + b.toFixed(1) + " " + y.toFixed(1) + " 0 100 Z");
}

function applyDragVisual(tx: number, progress: number, bendPx: number, yPct: number): void {
  const drawer = $("elasticDrawer");
  const backdrop = $("drawerBackdrop");
  if (!drawer || !backdrop) return;
  drawer.style.transform = "translate3d(" + tx.toFixed(1) + "px, 0, 0)";
  backdrop.style.opacity = String(Math.max(0, Math.min(1, progress)));
  if (!isReducedMotion()) setWaveCurve(bendPx, yPct);
}

export function setDrawerOpen(open: boolean, silent?: boolean): void {
  const drawer = $("elasticDrawer");
  const backdrop = $("drawerBackdrop");
  const toggle = $("drawerToggle");
  if (!drawer || !backdrop) return;

  const changed = Boolean(open) !== isOpen;
  isOpen = Boolean(open);
  drawer.classList.remove("is-dragging");
  drawer.classList.add("is-spring");
  drawer.style.transform = "";
  backdrop.style.opacity = "";

  drawer.classList.toggle("open", isOpen);
  // Retire le focus du bouton fermer pour éviter le warning aria-hidden
  if (
    !isOpen &&
    document.activeElement instanceof HTMLElement &&
    document.activeElement.closest("#elasticDrawer")
  ) {
    if (toggle) toggle.focus();
    else document.activeElement.blur();
  }
  drawer.setAttribute("aria-hidden", isOpen ? "false" : "true");
  drawer.inert = !isOpen;
  backdrop.hidden = !isOpen;
  backdrop.classList.toggle("open", isOpen);
  if (toggle) toggle.setAttribute("aria-expanded", isOpen ? "true" : "false");

  setWaveCurve(0, 50);
  if (!silent && changed) {
    SoundEngine.island(isOpen);
    if (typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(8);
      } catch {
        // Vibration refusée ou indisponible
      }
    }
  }
}

export function syncDrawerBadges(): void {
  const upd = $("btnUpdate");
  const toggle = $("drawerToggle");
  const handle = $("drawerEdgeHandle");
  const hasUpd = Boolean(upd && !upd.hidden);
  if (toggle) toggle.classList.toggle("has-badge", hasUpd);
  if (handle) handle.classList.toggle("has-badge", hasUpd);
  const slot = $("pwaBar");
  const inst = $("btnInstall");
  if (slot && inst && upd) slot.hidden = inst.hidden && upd.hidden;
}

function exportBackup(): void {
  const payload: { app: string; exportedAt: string; keys: Record<string, string> } = {
    app: "My EDT",
    exportedAt: new Date().toISOString(),
    keys: {}
  };
  BACKUP_KEYS.forEach((k) => {
    try {
      const val = localStorage.getItem(k);
      if (val !== null) payload.keys[k] = val;
    } catch {
      // Ignoré
    }
  });
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "my-edt-sauvegarde-" + dateKey() + ".json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 2000);
  SoundEngine.success();
}

function importBackup(file: File): void {
  const reader = new FileReader();
  reader.onerror = () => {
    alert("Lecture du fichier impossible.");
  };
  reader.onload = () => {
    try {
      const parsed: unknown = JSON.parse(String(reader.result || "{}"));
      if (
        !parsed ||
        typeof parsed !== "object" ||
        Array.isArray(parsed) ||
        !("keys" in parsed)
      ) {
        alert("Fichier de sauvegarde invalide.");
        return;
      }
      const keysObj = (parsed as { keys: unknown }).keys;
      if (!keysObj || typeof keysObj !== "object" || Array.isArray(keysObj)) {
        alert("Fichier de sauvegarde invalide.");
        return;
      }
      if (
        !confirm(
          "Restaurer cette sauvegarde ? Tes données actuelles sur cet appareil seront remplacées."
        )
      ) {
        return;
      }
      const map = keysObj as Record<string, unknown>;
      BACKUP_KEYS.forEach((k) => {
        if (typeof map[k] === "string") {
          try {
            localStorage.setItem(k, map[k] as string);
          } catch {
            // Stockage indisponible ou saturé
          }
        }
      });
      SoundEngine.success();
      alert("Sauvegarde restaurée ! L’application va se recharger.");
      window.location.reload();
    } catch {
      alert("Ce fichier JSON n’est pas reconnu par My EDT.");
    }
  };
  reader.readAsText(file);
}

export function setupDrawerControls(): void {
  const drawer = $("elasticDrawer");
  const backdrop = $("drawerBackdrop");
  const toggle = $("drawerToggle");
  const closeBtn = $("drawerClose");
  const handle = $("drawerEdgeHandle");
  if (!drawer || !backdrop) return;

  if (toggle) {
    toggle.onclick = () => {
      SoundEngine.click();
      setDrawerOpen(!isOpen);
    };
  }
  if (closeBtn) {
    closeBtn.onclick = () => {
      SoundEngine.click();
      setDrawerOpen(false);
    };
  }
  if (handle) {
    handle.onclick = () => {
      SoundEngine.click();
      setDrawerOpen(true);
    };
  }
  backdrop.onclick = () => {
    setDrawerOpen(false);
  };

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isOpen) setDrawerOpen(false);
  });

  drawer.addEventListener("click", (e) => {
    const target = e.target as Element | null;
    if (!target) return;
    const proxy = target.closest<HTMLElement>("[data-proxy-btn]");
    if (proxy && !target.closest("button") && proxy.dataset.proxyBtn) {
      const targetBtn = $(proxy.dataset.proxyBtn);
      if (targetBtn) targetBtn.click();
      return;
    }
    const closes = target.closest(
      "#add, #evBtn, #mat, #prt, #footerKeynote, [data-legal-tab], #btnInstall"
    );
    if (closes) setDrawerOpen(false, true);
  });

  const expBtn = $("btnExportData");
  const impBtn = $("btnImportData");
  const impFile = $<HTMLInputElement>("importFileInput");
  if (expBtn) expBtn.onclick = exportBackup;
  if (impBtn && impFile) {
    impBtn.onclick = () => {
      SoundEngine.click();
      impFile.click();
    };
    impFile.onchange = () => {
      const f = impFile.files && impFile.files[0];
      if (f) importBackup(f);
      impFile.value = "";
    };
  }

  /* Geste Elastic UI depuis le bord GAUCHE (aucun conflit avec la scrollbar à droite) */
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button && e.button !== 0) return;
      if (hasBlockingOverlay()) return;
      const target = e.target as Element | null;

      const onHandle = Boolean(target?.closest("#drawerEdgeHandle"));
      const fromEdge = !isOpen && (onHandle || e.clientX <= 24);
      const fromOpenDrawer =
        isOpen && (Boolean(target?.closest("#elasticDrawer")) || target === backdrop);
      if (!fromEdge && !fromOpenDrawer) return;
      if (fromOpenDrawer && target?.closest("input, select, textarea")) return;

      const width = drawer.offsetWidth || 340;
      drag = {
        pointerId: e.pointerId,
        mode: isOpen ? "closing" : "opening",
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastT: performance.now(),
        vx: 0,
        width,
        active: onHandle
      };
    },
    { passive: true }
  );

  document.addEventListener(
    "pointermove",
    (e) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;

      if (!drag.active) {
        if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) {
          drag = null;
          return;
        }
        if (Math.abs(dx) < 8) return;
        if (drag.mode === "opening" && dx < 0) {
          drag = null;
          return;
        }
        drag.active = true;
        drawer.classList.remove("is-spring");
        drawer.classList.add("is-dragging");
        backdrop.hidden = false;
      }

      const now = performance.now();
      const dt = Math.max(8, now - drag.lastT);
      drag.vx = (e.clientX - drag.lastX) / dt;
      drag.lastX = e.clientX;
      drag.lastT = now;

      const yPct = (e.clientY / Math.max(1, window.innerHeight)) * 100;
      const W = drag.width;

      if (drag.mode === "opening") {
        const pull = Math.max(0, dx);
        if (pull <= W) {
          const tx = -(W - pull);
          const prog = pull / W;
          const bend = Math.sin(prog * Math.PI) * 22;
          applyDragVisual(tx, prog, bend, yPct);
        } else {
          const over = rubberBand(pull - W);
          applyDragVisual(over * 0.45, 1, 14 + over * 0.45, yPct);
        }
      } else {
        if (dx <= 0) {
          const closeShift = Math.min(W, -dx);
          const rem = 1 - closeShift / W;
          applyDragVisual(-closeShift, rem, Math.sin(rem * Math.PI) * 14, yPct);
        } else {
          const overOpen = rubberBand(dx);
          applyDragVisual(overOpen * 0.35, 1, 10 + overOpen * 0.4, yPct);
        }
      }
    },
    { passive: true }
  );

  function endDrag(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const d = drag;
    drag = null;
    if (!d.active) return;

    const dx = e.clientX - d.startX;
    const W = d.width;
    const shouldOpen =
      d.mode === "opening"
        ? d.vx > 0.32 || dx > W * 0.36
        : !(d.vx < -0.32 || -dx > W * 0.34);
    setDrawerOpen(shouldOpen);
  }

  document.addEventListener("pointerup", endDrag, { passive: true });
  document.addEventListener("pointercancel", endDrag, { passive: true });

  syncDrawerBadges();
}
