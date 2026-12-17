# AGENTS.md — My EDT (Bumball Studios Craft)

## Language & Communication
- **Response Language:** ALWAYS respond to the user in **French**, even though this file is written in English.
- **Clarity:** Before editing files, briefly list the targeted files and proposed changes in French.

## Architecture & Core Invariants (DO NOT BREAK)
- **Project:** My EDT — Offline-first PWA for school (Terminale F3 Electrotechnics) and personal life management (Dual Universe).
- **Zero-Build / Zero-Dependency:** Pure HTML5, CSS3, and native ES6 JavaScript (`type="module"`). **NEVER** introduce `npm`, `pnpm`, bundlers (Vite/Webpack), TypeScript, or UI frameworks.
- **Local-First Privacy:** 100% client-side storage (`localStorage` + `IndexedDB`). No external network calls, accounts, or analytics.
- **File Map:**
  - Root: `index.html`, `sw.js` (Service Worker), `manifest.webmanifest`, `style.css`.
  - `css/`: `overlays.css`, `events.css`, `drawer.css`, `ripple.css`, `print.css`.
  - `js/`: Core (`main.js`, `store.js`, `utils.js`), UI (`island.js`, `schedule.js`, `drawer.js`, `ripple.js`, `pwa.js`), Domain (`homework.js`, `grades.js`, `life.js`, `events.js`, `holiday.js`), UX/Services (`recommendations.js`, `reminders.js`, `notifyPrefs.js`, `audio.js`, `splash.js`, `keynote.js`, `keynote3d.js`, `legal.js`, `guideline.js`, `pdfExport.js`), Vendor (`vendor/three.esm.min.js`).
- **Critical Domain Rules:**
  1. **Service Worker (`sw.js`):** Whenever files are added, renamed, or deleted, update the precache asset list and bump the cache version (`edt-v...`) in `sw.js`.
  2. **TP / MEL Split:** Keep `TP / MEL` combined on the schedule grid, but ensure `getAcademicSubjects()` (`store.js`) splits them in Homework, Grades, and Recommendations.
  3. **Grades (`grades.js`):** Formula `(MoyInterros + Devoir 1 + Devoir 2) / 3` weighted by coefficient; keep "pending" state until all 3 components exist.
  4. **Events (`events.js`):** Skip Sundays when calculating return dates from holidays; switch to `.tl.cols-4` (Mon–Thu) during exam weeks.
  5. **Storage Keys:** Preserve backward compatibility for `edt-meta-v1`, `edt-data`, `edt-life-data`, `edt-homework-v1`, `edt-homework-photos-v1`, `edt-homework-reminders-sent-v1`, `edt-grades-v1`, `edt-grade-coefficients-v1`, `edt-events-v1`, `edt-seen-major-v1`, `edt-legal-consent-v1`.

## Dev Environment & Memory Safety (Chromebook Crostini)
- **OOM Prevention:** The host is a memory-constrained Chromebook (Crostini container). **NEVER** run broad recursive searches (`grep -rn` or `find` across whole directories without exclusions), spawn background dev servers, or load all files into context at once. Read only the specific target files needed for the active task.
- **Runtime Cleanup:** Ensure new UI features clean up event listeners, Web Audio nodes, and 3D/animation contexts on close (e.g., `destroyKeynote()`). Respect `prefers-reduced-motion`.

## Testing & Verification Checklist
- **Syntax & ES6 Imports:** Always verify explicit `.js` extensions on all relative imports (`import { x } from './module.js'`), mandatory without a bundler. Run `node --check js/<modified-file>.js` if Node is available, or verify syntax manually.
- **Offline Integrity:** Confirm `sw.js` cache array matches the exact directory structure.

## Multi-Agent Handoff & Evolution Rules
- **Seamless Continuity:** You share this workspace with other CLI agents (OpenCode / Grok Build). Rely on `git status`, `git diff`, and the **Current State & Changelog** section below to resume work without friction.
- **Updating `AGENTS.md`:** When completing a feature or major version upgrade:
  1. **Append/Update** the `Current State & Changelog` section below and refresh the `File Map` if files changed.
  2. **NEVER delete** the `Architecture & Core Invariants` or `Memory Safety` rules above—only extend them if a major upgrade introduces new permanent invariants.

## Current State & Changelog
- **Version:** v2.4.1 (SW cache `edt-v28`), Modular ES6 PWA with Dual Universe, 3D Keynote (`keynote3d.js` + Three.js ESM bundle local `vendor/three.esm.min.js`), PDF Export (`pdfExport.js`), Drawer navigation (`drawer.js`), Shockwave Ripple (`ripple.js`), Holiday Edition (`holiday.js`), Notify Prefs (`notifyPrefs.js`).
- **v2.4.1 (16 déc 2026) :** Fix `ERR_TOO_MANY_REDIRECTS` sur Cloudflare Pages — navigation SW sur `./` (plus de `./index.html`), `!res.redirected` exigé sur tous les `cache.put`/fallbacks, cache `edt-v28` (monotone après `edt-v27` de main), entrée morte `js/vendor/three.module.min.js` retirée de `OPTIONAL_VENDOR`. Bannière de mode : `todayStr` propagé à `renderModeBanner`/`getHolidayResumeInfo` (`schedule.js`). Split TP/MEL indépendant du libellé : condition réduite à `id === "tp" && !state.S.mel` (`store.js`, invariant TP/MEL conservé). Clés de saison fêtes dynamiques `edt-holiday-optout/-seen-<année>` + purge `cleanupLegacyHolidayKeys()` des anciennes clés codées en dur (`holiday.js`). `dispatchAlert` fiabilisé : réservation synchrone `inFlightKeys` avant tout `await` (anti-doublon concurrent) + notifications système bloquées isolées par try/catch (`reminders.js`). PDF : `--ps-rows`/`--ps-h` propagés sur `.print-sheet` pour l'héritage CSS d'impression (`pdfExport.js`). Île : bloc de vie « récent » élargi de 90 à 180 min (`island.js`). `grades.js` vérifié sans changement (sync `activeGradeMode` déjà présente). Branche `fix/cloudflare-sw-redirects` (fix SW seul, `edt-v25`) déjà poussée séparément.
- **Fix critique v2.2.0 :** Corrigé le blocage au démarrage (écran splash figé, bouton « Passer » inerte) causé par l'import ES6 manquant dans `js/holiday.js` — les trois fonctions `setupHolidayControls`, `maybeOpenHolidayGreeting`, `syncHolidayEnvironment` sont maintenant exportées et implémentées (thème fêtes 15 déc–4 janv, salutations contextuelles, synchronisation environnement).
- **v2.4.0 (15 déc 2026) :** Intégré le bundle ESM Three.js v0.172.0 local (`js/vendor/three.esm.min.js`) comme priorité dans `keynote3d.js` ; confirmé le moteur Canvas 2D de secours natif sans GSAP (interpolation `EASINGS` maison) et nettoyage WebGL complet dans `destroyKeynote()` ; mis à jour `sw.js` (cache `edt-v24`) avec Three.js en `OPTIONAL_VENDOR` (best-effort) ; mis à jour `File Map` AGENTS.md.
- **v2.4.1 (15 déc 2026) :** Corrigé la boucle de redirection `ERR_TOO_MANY_REDIRECTS` sur Cloudflare Pages — `sw.js` : remplacé `./index.html` par `./` dans `ASSETS` et le gestionnaire `fetch` (navigation + fallback) ; ajouté vérification `!response.redirected` avant mise en cache ; cache version bump `edt-v25`.
