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
