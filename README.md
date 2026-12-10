# My EDT – Gestionnaire de semaine & Habitudes (PWA)

Application web progressive (PWA) hors ligne éditée par **Bumball Studios Craft**, à **deux univers** : organisation scolaire (6 jours) et gestion du temps libre & des habitudes quotidiennes (7 jours).

## Nouveautés v2.0.0

- **✨ Splash Screen & Identité Bumball Studios Craft** : écran de lancement animé (5,5 s avec bouton *Passer*) et logo vectoriel SVG intégré.
- **🎬 Keynote interactive de mise à jour majeure** : présentation vectorielle multi-scènes (typographie cinétique, compteurs animés, cartes bento) affichée uniquement lorsqu’une nouvelle version majeure (`APP_MAJOR_VERSION`) est détectée, et rejouable depuis le pied de page.
- **⚖️ Cadre légal & transparence complète** :
  - Acceptation des **CGU** et prise de connaissance de la **Politique de confidentialité** à la première utilisation.
  - Notice de traitement des données 100 % local, **Avertissement pédagogique**, **Notice notifications & stockage** contextuelle, **Règles de la communauté / espace de classe** et **Mentions légales** (Bumball Studios Craft).
- **🏝️ Capsule Dynamic Island & Multi-univers** : tap pour déplier (créneau actif, synthèse, recommandation prioritaire avec accès direct), appui long pour basculer avec effet *glitch* entre Scolaire et Libre & Habitudes.
- **🎓 Univers 1 — Scolaire (Lundi → Samedi)** : ajout direct au clic sur le Samedi, séparation **TP** et **MEL** dans Devoirs / Notes / Recommandations, calcul semestriel `(MoyInterros + Devoir 1 + Devoir 2) / 3 × Coef.` avec mise en attente, diagnostic temps réel dès la 1re note et détection intelligente de surcharge mentale (U1 × U2).
- **🌿 Univers 2 — Libre & Habitudes (Lundi → Dimanche)** : planning 7j vierge avec panoplie d’activités, suivi quotidien avec séries 🔥 et bilan semaine.
- **📲 Installation & Mise à jour PWA** : boutons `📲 Installer EDT` (avec fallback navigateurs intégrés/iOS) et `🔄 Mettre à jour` (`SKIP_WAITING`).

## Structure du projet

- `index.html`, `style.css`, `css/overlays.css`, `manifest.webmanifest`, `sw.js` (`edt-v12`), `icons/`
- `js/` : `main.js`, `store.js`, `utils.js`, `pwa.js`, `island.js`, `schedule.js`, `homework.js`, `grades.js`, `life.js`, `recommendations.js`, `splash.js`, `legal.js`, `keynote.js`

 ## Nouveautés v2.0.1
 
 - **🔊 UI Audio (`js/audio.js` — `SoundEngine`)** :
   - Déblocage automatique de l’`AudioContext` dès la première interaction sans erreur console, avec bouton muet `🔊 / 🔇`.
   - Double identité sonore douce (30–120 ms, filtre passe-bas anti-fatigue) : signature cristalline en Univers Scolaire et boisée/marimba en Univers Libre & Habitudes (micro-clics, pop Dynamic Island, whoosh glitch de bascule, mini-accord de réussite, carillon de rappel et palette audio Keynote).
 - **🔔 Rappels intelligents avec rattrapage (`js/reminders.js`)** :
   - Fenêtres `eve_18h` (veille dès 18 h) et `day_7h` (jour J dès 7 h) avec rattrapage automatique à l’ouverture ou au retour sur l’onglet, déduplication stricte (`${id}__${windowType}__${dueDate}`), toast in-app + notification système, et couche `reminderStorage` async prête pour Supabase.
## Nouveautés v2.1.0

- **🗓️ Périodes datées (`js/events.js`)** : Congés/jours fériés (mise en pause de l’Univers 1 + compte à rebours de reprise), Semaine de devoirs sur table 4j (Lundi → Jeudi en Mode Compositions) et Interrogations pressenties (badge `⚡` + révision rapide la veille).
- **🗺️ Copilote & Guideline intelligente (`js/guideline.js`)** : score de priorité `(Coefficient × Fragilité) ÷ Proximité` et découpage automatique des révisions sur les vrais créneaux libres de l’Univers 2 (week-end, congés, soirs d’examens) avec suivi et injection en 1 clic dans le Planning 7j.
- **🔊 Audio Design avancé (`js/audio.js`)** : synthèse FM cristalline (Scolaire) et modélisation bois/marimba avec micro-réverbération stéréo et compresseur maître.
- **🎬 Keynote v2.1.0** : présentation animée incrémentée pour les nouveautés majeures.
