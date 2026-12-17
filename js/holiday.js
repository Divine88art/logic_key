import { $ } from "./utils.js";
import { state, activeTitle, getAcademicSubjects, computeHabitStreak } from "./store.js";
import { SoundEngine } from "./audio.js";

/* Clés dynamiques : la saison de fêtes court du 15 décembre (année N) au 4 janvier (année N+1).
   On rattache préférence de thème et accusé de voeux à l'année du décembre qui ouvre la saison,
   pour qu'ils se réinitialisent naturellement à chaque nouvelle saison (plus de clé codée en dur). */
function holidaySeason() {
 var d = new Date();
 return d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear();
}
function optOutKey() { return "edt-holiday-optout-" + holidaySeason(); }
function seenGreetingKey() { return "edt-holiday-seen-" + holidaySeason(); }

/* Purge des clés de saisons précédentes (dont les anciennes clés codées en dur "…-2026"). */
function cleanupLegacyHolidayKeys() {
 try {
  var curOpt = optOutKey(), curSeen = seenGreetingKey(), k, i;
  for (i = localStorage.length - 1; i >= 0; i--) {
   k = localStorage.key(i);
   if (k && k !== curOpt && k !== curSeen && /^edt-holiday-(optout|seen)-/.test(k)) {
    localStorage.removeItem(k);
   }
  }
 } catch (e) {}
}

export function getHolidayPhase(now) {
 var d = now || new Date();
 var m = d.getMonth();
 var day = d.getDate();
 if (m === 11 && day >= 15) return "xmas";
 if (m === 0 && day <= 4) return "newyear";
 return null;
}

export function isHolidayThemeActive(now) {
 var phase = getHolidayPhase(now);
 if (!phase) return false;
 try { return localStorage.getItem(optOutKey()) !== "1"; }
 catch (e) { return true; }
}

export function setHolidayOptOut(disabled) {
 try {
  if (disabled) localStorage.setItem(optOutKey(), "1");
  else localStorage.removeItem(optOutKey());
 } catch (e) {}
 syncHolidayEnvironment();
}

function buildPositiveRecap() {
 var hwList = Array.isArray(state.homework) ? state.homework : [];
 var doneHw = hwList.filter(function (h) { return h && h.status === "done"; }).length;
 var subjectsCount = getAcademicSubjects().length;
 var habits = Array.isArray(state.lifeData.habits) ? state.lifeData.habits : [];
 var bestStreak = habits.reduce(function (best, h) {
  return Math.max(best, computeHabitStreak(h.id));
 }, 0);

 var items = [];
 if (doneHw > 0) items.push("✅ " + doneHw + " devoir" + (doneHw > 1 ? "s" : "") + " accompli" + (doneHw > 1 ? "s" : ""));
 if (subjectsCount > 0) items.push("📚 " + subjectsCount + " matières suivies");
 if (habits.length > 0) items.push("🌿 " + habits.length + " habitude" + (habits.length > 1 ? "s" : ""));
 if (bestStreak > 0) items.push("🔥 Série record : " + bestStreak + " j");
 return items;
}

export function openHolidayGreeting() {
 var phase = getHolidayPhase() || "xmas";
 var dlg = $("dHoliday");
 if (!dlg) return;

 var badge = $("holBadge"), title = $("holTitle"), body = $("holBody"), recapBox = $("holRecap"), cta = $("holClose");
 var toggleBtn = $("holToggleTheme");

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
  toggleBtn.textContent = isHolidayThemeActive() ? "Masquer le thème fêtes" : "Réactiver le thème fêtes";
 }

 if (recapBox) {
  var items = buildPositiveRecap();
  if (items.length > 0) {
   recapBox.hidden = false;
   recapBox.innerHTML =
    "<div class='hol-recap-label'>Tes repères positifs sur cet appareil</div>" +
    "<div class='hol-recap-pills'>" + items.map(function (t) { return "<span>" + t + "</span>"; }).join("") + "</div>";
  } else {
   recapBox.hidden = true;
  }
 }

 SoundEngine.playHolidayChime();
 if (!dlg.open) dlg.showModal();
 try { localStorage.setItem(seenGreetingKey(), phase); } catch (e) {}
}

export function syncHolidayEnvironment() {
 cleanupLegacyHolidayKeys();
 var phase = getHolidayPhase();
 var active = isHolidayThemeActive();
 var root = document.documentElement;

 root.classList.toggle("season-festive", active);
 root.dataset.holidayPhase = active && phase ? phase : "";

 if (!phase) {
  try {
   localStorage.removeItem(optOutKey());
   localStorage.removeItem(seenGreetingKey());
  } catch (e) {}
 }

 var trigger = $("islandHoliday");
 if (trigger) {
  trigger.hidden = !phase;
  trigger.textContent = phase === "newyear" ? "✨ Vœux & Reprise" : "🎄 Vœux BSC";
 }

 var spSub = $("splashTitleSub");
 if (spSub && active) {
  spSub.textContent = activeTitle() + (phase === "newyear" ? " · Édition Nouvelle Année" : " · Édition Fêtes");
 }
}

export function maybeOpenHolidayGreeting() {
 var phase = getHolidayPhase();
 if (!phase || !isHolidayThemeActive()) return;
 var seen = null;
 try { seen = localStorage.getItem(seenGreetingKey()); } catch (e) {}
 if (seen !== phase) openHolidayGreeting();
}

export function setupHolidayControls() {
 syncHolidayEnvironment();

 var trigger = $("islandHoliday");
 if (trigger) {
  trigger.onclick = function (e) {
   e.stopPropagation();
   SoundEngine.click();
   openHolidayGreeting();
  };
 }

 var closeBtn = $("holClose");
 if (closeBtn) {
  closeBtn.onclick = function () {
   SoundEngine.click();
   var dlg = $("dHoliday");
   if (dlg && dlg.open) dlg.close();
  };
 }

 var toggleBtn = $("holToggleTheme");
 if (toggleBtn) {
  toggleBtn.onclick = function () {
   SoundEngine.click();
   var nextDisabled = isHolidayThemeActive();
   setHolidayOptOut(nextDisabled);
   toggleBtn.textContent = nextDisabled ? "Réactiver le thème fêtes" : "Masquer le thème fêtes";
  };
 }

 document.addEventListener("visibilitychange", function () {
  if (!document.hidden) syncHolidayEnvironment();
 });
}