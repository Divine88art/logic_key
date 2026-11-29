# My EDT – Gestionnaire de semaine & Habitudes (PWA)

Application web progressive (PWA) hors ligne à **deux univers** : organisation scolaire (6 jours) et gestion du temps libre & des habitudes quotidiennes (7 jours).

## Nouveautés & Fonctionnalités

### 🏝️ Capsule Dynamic Island & Multi-univers
- **Tap / Clic** : déplie ou replie la capsule pour afficher le créneau en cours/à suivre, les alertes devoirs ou l’avancement du jour, une synthèse de la semaine et la **recommandation prioritaire** (avec raccourci direct `💡 Voir`).
- **Appui long (Long Press ~550 ms)** : déclenche l’animation plein écran *glitch zoom-in* (respectant `prefers-reduced-motion`) et bascule entre les deux univers.
- **Intitulé personnalisable** : modification libre du nom de la classe/école (Univers 1) et du titre de l’Univers 2 directement depuis la capsule dépliée.

### 📲 Installation & Mise à jour PWA
- **Bouton `📲 Installer EDT`** : capture `beforeinstallprompt` sans popup intrusif, se masque automatiquement une fois l’app installée (`appinstalled` / `display-mode: standalone`) et propose un parcours de secours guidé sur les navigateurs non compatibles ou intégrés (WhatsApp, Facebook, Safari iOS).
- **Bouton `🔄 Mettre à jour`** : détecte les nouveaux Service Workers en attente (`updatefound` / `waiting`), envoie `{ type: "SKIP_WAITING" }` au clic et recharge proprement sur `controllerchange`.

### 🎓 Univers 1 — Scolaire (Lundi → Samedi)
- **Grille étendue sur 6 jours** (bureau + onglet `Sam` sur mobile). Un clic sur une zone libre du Samedi (ou de n’importe quel jour) ouvre l’ajout de créneau pré-rempli sur ce jour et cette heure.
- **📚 Mes devoirs** : recherche, filtres, pièces jointes photo compressées (IndexedDB), badges sur l’emploi du temps et rappels locaux.
- **📊 Suivi des notes par semestre** : interrogations illimitées (`MoyInterros`), 2 devoirs max par semestre (`Devoir 1`, `Devoir 2`), mise **En attente** si un composant manque, formule `(MoyInterros + Devoir 1 + Devoir 2) / 3` pondérée par les coefficients.
- **💡 Recommandations en temps réel** : diagnostic précoce dès la 1re note, analyse de trajectoire (interros vs devoirs), méthodes concrètes liées au prochain créneau et **détection de surcharge mentale (Univers 1 × Univers 2)**.

### 🌿 Univers 2 — Libre & Habitudes (Lundi → Dimanche)
- **Planning 7 jours vierge au départ** (`edt-life-data`) avec panoplie d’activités prêtes à intégrer.
- **✅ Habitudes & Suivi** : validation quotidienne des créneaux planifiés + habitudes quotidiennes avec compteur de série (`🔥`).
- **📈 Bilan semaine** : régularité sur 7 jours, heures planifiées et répartition par activité.

### 🖱️ Confort tactile & souris
- Protection CSS (`user-select: none`, `-webkit-tap-highlight-color: transparent`) et JS (`e.detail >= 2` sur `mousedown`) sur les contrôles interactifs pour éviter les surbrillances involontaires tout en gardant la sélection libre dans les champs et les notes.

## Structure du projet

- `index.html`, `style.css`, `script.js`
- `sw.js` (cache `edt-v9`)
- `manifest.webmanifest`
- `icons/` (`icon-192.png`, `icon-512.png`)

## Déploiement

1. Placer tous les fichiers et le dossier `icons/` dans le même répertoire.
2. Publier sur un hébergement **HTTPS** (ex. Netlify). Lors des prochaines mises à jour, incrémenter `CACHE_NAME` dans `sw.js` (`edt-v10`, etc.) pour déclencher automatiquement le bouton `🔄 Mettre à jour` chez tes utilisateurs.