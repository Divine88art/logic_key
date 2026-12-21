import { $ } from "./utils";
import { state, activeTitle, getAcademicSubjects, computeHabitStreak } from "./store";
import { SoundEngine } from "./audio";

export type HolidayPhase = "xmas" | "newyear";

/* Clés dynamiques : la saison court du 15 déc (année N) au 4 janv (année N+1). */
function holidaySeason(): number {
  const d = new Date();
  return d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear();
}

function optOutKey(): string {
  return "edt-holiday-optout-" + holidaySeason();
}

function seenGreetingKey(): string {
  return "edt-holiday-seen-" + holidaySeason();
}

/* Purge des clés de saisons précédentes (dont les anciennes clés codées en dur "…-2026"). */
function cleanupLegacyHolidayKeys(): void {
  try {
    const curOpt = optOutKey();
    const curSeen = seenGreetingKey();
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k !== curOpt && k !== curSeen && /^edt-holiday-(optout|seen)-/.test(k)) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // Stockage indisponible
  }
}

export function getHolidayPhase(now?: Date): HolidayPhase | null {
  const d = now || new Date();
  const m = d.getMonth();
  const day = d.getDate();
  if (m === 11 && day >= 15) return "xmas";
  if (m === 0 && day <= 4) return "newyear";
  return null;
}

export function isHolidayThemeActive(now?: Date): boolean {
  const phase = getHolidayPhase(now);
  if (!phase) return false;
  try {
    return localStorage.getItem(optOutKey()) !== "1";
  } catch {
    return true;
  }
}

export function setHolidayOptOut(disabled: boolean): void {
  try {
    if (disabled) localStorage.setItem(optOutKey(), "1");
    else localStorage.removeItem(optOutKey());
  } catch {
    // Stockage indisponible
  }
  syncHolidayEnvironment();
}

function buildPositiveRecap(): string[] {
  const hwList = Array.isArray(state.homework) ? state.homework : [];
  const doneHw = hwList.filter((h) => h && h.status === "done").length;
  const subjectsCount = getAcademicSubjects().length;
  const habits = Array.isArray(state.lifeData.habits) ? state.lifeData.habits : [];
  const bestStreak = habits.reduce((best, h) => Math.max(best, computeHabitStreak(h.id)), 0);

  const items: string[] = [];
  if (doneHw > 0) {
    items.push("✅ " + doneHw + " devoir" + (doneHw > 1 ? "s" : "") + " accompli" + (doneHw > 1 ? "s" : ""));
  }
  if (subjectsCount > 0) items.push("📚 " + subjectsCount + " matières suivies");
  if (habits.length > 0) {
    items.push("🌿 " + habits.length + " habitude" + (habits.length > 1 ? "s" : ""));
  }
  if (bestStreak > 0) items.push("🔥 Série record : " + bestStreak + " j");
  return items;
}

export function openHolidayGreeting(): void {
  const phase: HolidayPhase = getHolidayPhase() || "xmas";
  const dlg = $<HTMLDialogElement>("dHoliday");
  if (!dlg) return;

  const badge = $("holBadge");
  const title = $("holTitle");
  const body = $("holBody");
  const recapBox = $("holRecap");
  const cta = $("holClose");
  const toggleBtn = $("holToggleTheme");

  if (phase === "newyear") {
    if (badge) badge.textContent = "✨ BONNE ANNÉE · CAP SUR LA REPRISE";
    if (title) title.textContent = "Bonne année et cap sur la reprise !";
    if (body) {
      body.textContent =
        "Bumball Studios Craft te souhaite une année lumineuse, sereine et pleine de réussite dans tes projets. " +
        "Prends deux minutes pour jeter un œil à tes prochains créneaux et aborder la reprise l’esprit léger. " +
        "Dès le 5 janvier, ton interface retrouvera automatiquement son apparence habituelle.";
    }
    if (cta) cta.textContent = "C’est parti 🚀";
  } else {
    if (badge) badge.textContent = "🎄 ÉDITION FÊTES · BUMBALL STUDIOS CRAFT";
    if (title) title.textContent = "Joyeuses fêtes de fin d’année !";
    if (body) {
      body.textContent =
        "Cette année encore, tu as avancé cours après cours, devoir après devoir, avec régularité et détermination. " +
        "Toute l’équipe de Bumball Studios Craft te souhaite de merveilleuses fêtes, du repos bien mérité et de beaux moments " +
        "entouré de tes proches. Profite de cette pause : My EDT veille sur ton rythme en silence et se remettra " +
        "automatiquement en mode normal dès la rentrée.";
    }
    if (cta) cta.textContent = "Merci, bonnes fêtes ! ✨";
  }

  if (toggleBtn) {
    toggleBtn.textContent = isHolidayThemeActive()
      ? "Masquer le thème fêtes"
      : "Réactiver le thème fêtes";
  }

  if (recapBox) {
    const items = buildPositiveRecap();
    if (items.length > 0) {
      recapBox.hidden = false;
      recapBox.innerHTML =
        "<div class='hol-recap-label'>Tes repères positifs sur cet appareil</div>" +
        "<div class='hol-recap-pills'>" +
        items.map((t) => "<span>" + t + "</span>").join("") +
        "</div>";
    } else {
      recapBox.hidden = true;
    }
  }

  SoundEngine.playHolidayChime();
  if (!dlg.open) dlg.showModal();
  try {
    localStorage.setItem(seenGreetingKey(), phase);
  } catch {
    // Stockage indisponible
  }
}

export function syncHolidayEnvironment(): void {
  cleanupLegacyHolidayKeys();
  const phase = getHolidayPhase();
  const active = isHolidayThemeActive();
  const root = document.documentElement;

  root.classList.toggle("season-festive", active);
  root.dataset.holidayPhase = active && phase ? phase : "";

  if (!phase) {
    try {
      localStorage.removeItem(optOutKey());
      localStorage.removeItem(seenGreetingKey());
    } catch {
      // Stockage indisponible
    }
  }

  const trigger = $("islandHoliday");
  if (trigger) {
    trigger.hidden = !phase;
    trigger.textContent = phase === "newyear" ? "✨ Vœux & Reprise" : "🎄 Vœux BSC";
  }

  const spSub = $("splashTitleSub");
  if (spSub && active) {
    spSub.textContent =
      activeTitle() + (phase === "newyear" ? " · Édition Nouvelle Année" : " · Édition Fêtes");
  }
}

export function maybeOpenHolidayGreeting(): void {
  const phase = getHolidayPhase();
  if (!phase || !isHolidayThemeActive()) return;
  let seen: string | null = null;
  try {
    seen = localStorage.getItem(seenGreetingKey());
  } catch {
    seen = null;
  }
  if (seen !== phase) openHolidayGreeting();
}

export function setupHolidayControls(): void {
  syncHolidayEnvironment();

  const trigger = $("islandHoliday");
  if (trigger) {
    trigger.onclick = (e) => {
      e.stopPropagation();
      SoundEngine.click();
      openHolidayGreeting();
    };
  }

  const closeBtn = $("holClose");
  if (closeBtn) {
    closeBtn.onclick = () => {
      SoundEngine.click();
      const dlg = $<HTMLDialogElement>("dHoliday");
      if (dlg && dlg.open) dlg.close();
    };
  }

  const toggleBtn = $("holToggleTheme");
  if (toggleBtn) {
    toggleBtn.onclick = () => {
      SoundEngine.click();
      const nextDisabled = isHolidayThemeActive();
      setHolidayOptOut(nextDisabled);
      toggleBtn.textContent = nextDisabled
        ? "Réactiver le thème fêtes"
        : "Masquer le thème fêtes";
    };
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) syncHolidayEnvironment();
  });
}
