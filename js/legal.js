import { $ } from "./utils.js";
import { emit } from "./store.js";

var CONSENT_KEY = "edt-legal-consent-v1";
var LEGAL_VERSION = "1.0";

var LEGAL_SECTIONS = {
 cgu: {
  title: "Conditions générales d’utilisation (CGU)",
  html:
   "<h4>1. Objet du service</h4>" +
   "<p><strong>My EDT</strong> est une application web progressive (PWA) d’organisation scolaire et personnelle éditée par <strong>Bumball Studios Craft</strong>. Elle permet de gérer un emploi du temps, des devoirs, un suivi indicatif des notes semestrielles et des habitudes de vie.</p>" +
   "<h4>2. Accès et utilisation</h4>" +
   "<p>L’application est fournie gratuitement en l’état, sans garantie de disponibilité permanente ni d’absence d’erreur. L’utilisateur reste seul responsable des informations qu’il saisit (horaires, notes, devoirs, photos, intitulés de classe).</p>" +
   "<h4>3. Responsabilité &amp; sauvegardes</h4>" +
   "<p>Les données étant conservées localement dans le navigateur de l’appareil, l’effacement des données du site, une réinitialisation ou un changement d’appareil entraîne la perte des données locales. Il appartient à l’utilisateur de veiller à ses propres sauvegardes.</p>" +
   "<h4>4. Propriété intellectuelle</h4>" +
   "<p>L’interface, le code source, les animations et le logo <strong>Bumball Studios Craft</strong> demeurent la propriété de leur éditeur. Toute reproduction commerciale sans autorisation est interdite.</p>"
 },
 privacy: {
  title: "Politique de confidentialité & Notice de traitement des données",
  html:
   "<h4>1. Responsable du traitement</h4>" +
   "<p>Application développée et éditée par <strong>Bumball Studios Craft</strong>.</p>" +
   "<h4>2. Données traitées (100 % sur votre appareil)</h4>" +
   "<ul>" +
   "<li><strong>Emploi du temps &amp; matières</strong> (<code>edt-data</code>, <code>edt-meta-v1</code>) : créneaux horaires, matières et intitulés personnalisés.</li>" +
   "<li><strong>Devoirs &amp; photos</strong> (<code>edt-homework-v1</code> et IndexedDB <code>edt-homework-photos-v1</code>) : titres, dates limites, notes et images compressées localement.</li>" +
   "<li><strong>Notes &amp; coefficients</strong> (<code>edt-grades-v1</code>, <code>edt-grade-coefficients-v1</code>) : notes d’interrogations, devoirs et coefficients.</li>" +
   "<li><strong>Univers Libre &amp; Habitudes</strong> (<code>edt-life-data</code>) : activités et suivi quotidien.</li>" +
   "<li><strong>Préférences techniques</strong> (<code>edt-th</code>, rappels, consentement légal, version majeure vue).</li>" +
   "</ul>" +
   "<h4>3. Finalité, conservation et absence de transfert serveur</h4>" +
   "<p>Ces données servent exclusivement au fonctionnement local de l’application (calcul des moyennes, affichage du planning, recommandations et rappels). <strong>Aucune donnée personnelle, note ou photo n’est envoyée, collectée ni revendue à un serveur tiers ou publicitaire.</strong></p>" +
   "<h4>4. Vos droits (accès, rectification, suppression)</h4>" +
   "<p>Vous pouvez modifier ou supprimer vos données à tout moment directement dans l’application (réinitialisation depuis 🎨 ou suppression des entrées) ou en vidant les données du site dans les réglages de votre navigateur.</p>"
 },
 community: {
  title: "Règles de la communauté & espace de classe",
  html:
   "<h4>Usage respectueux des fonctions de partage et d’espace de classe</h4>" +
   "<ul>" +
   "<li><strong>Exactitude des informations</strong> : ne partagez que des emplois du temps ou devoirs vérifiés afin de ne pas induire vos camarades en erreur.</li>" +
   "<li><strong>Respect de la vie privée</strong> : ne diffusez jamais de notes personnelles d’un camarade, de numéros privés ou de photos contenant des visages sans autorisation explicite.</li>" +
   "<li><strong>Contenus interdits</strong> : tout propos injurieux, discriminatoire, harcèlement ou contenu illégal dans un intitulé ou une note partagée est strictement proscrit.</li>" +
   "<li><strong>Usage scolaire responsable</strong> : les fonctionnalités de partage visent l’entraide entre élèves, jamais la fraude aux examens.</li>" +
   "</ul>"
 },
 pedagogy: {
  title: "Avertissement pédagogique",
  html:
   "<h4>Caractère purement indicatif des calculs et conseils</h4>" +
   "<p>Les moyennes semestrielles, la mise en attente, les alertes de surcharge mentale et les recommandations affichées dans <strong>My EDT</strong> reposent uniquement sur les notes et horaires saisis manuellement par l’utilisateur.</p>" +
   "<ul>" +
   "<li>Les résultats affichés sont des <strong>estimations d’aide à l’organisation</strong> et ne constituent en aucun cas un bulletin officiel ni une décision d’établissement scolaire.</li>" +
   "<li>Certains coefficients ou modalités d’évaluation peuvent varier selon les établissements et les professeurs.</li>" +
   "<li>Les conseils méthodologiques ne remplacent pas l’accompagnement pédagogique de vos enseignants.</li>" +
   "</ul>"
 },
 storage: {
  title: "Notice des notifications et du stockage",
  html:
   "<h4>1. Stockage local (localStorage &amp; IndexedDB)</h4>" +
   "<p>Vos emplois du temps, devoirs, notes et photos d’exercices sont stockés exclusivement dans l’espace local de votre navigateur. Les photos sont limitées à 8 Mo avant compression (redimensionnement local jusqu’à 1400 px en JPEG) pour économiser la mémoire.</p>" +
   "<p><strong>Attention :</strong> l’utilisation en navigation privée ou le nettoyage complet du navigateur efface ces données.</p>" +
   "<h4>2. Limites des rappels locaux de devoirs</h4>" +
   "<p>Les rappels (veille à 18 h et jour J à 7 h) nécessitent votre autorisation explicite et sont vérifiés localement par le navigateur lorsque l’application est ouverte ou active. Il ne s’agit pas d’une alarme système garantie téléphone éteint ou navigateur fermé.</p>"
 },
 mentions: {
  title: "Mentions légales",
  html:
   "<h4>Éditeur de l’application</h4>" +
   "<p><strong>Personne morale représentante :</strong> Bumball Studios Craft</p>" +
   "<p><strong>Application :</strong> My EDT (Progressive Web App)</p>" +
   "<p><strong>Hébergement web :</strong> Netlify (déploiement continu via GitHub)</p>" +
   "<p><strong>Contact / Informations complémentaires :</strong> coordonnées officielles à compléter ultérieurement par Bumball Studios Craft.</p>"
 }
};

function readConsent() {
 try { return JSON.parse(localStorage.getItem(CONSENT_KEY) || "null"); }
 catch (e) { return null; }
}

function saveConsent(obj) {
 try { localStorage.setItem(CONSENT_KEY, JSON.stringify(obj)); return true; }
 catch (e) { return false; }
}

export function openLegalModal(tabKey) {
 var key = LEGAL_SECTIONS[tabKey] ? tabKey : "cgu";
 var tabs = $("legalTabs"), body = $("legalBody");
 if (!tabs || !body) return;
 [].forEach.call(tabs.querySelectorAll("button[data-tab]"), function (b) {
  b.classList.toggle("on", b.dataset.tab === key);
 });
 var sec = LEGAL_SECTIONS[key];
 body.innerHTML = "<h4>" + sec.title + "</h4>" + sec.html;
 var dlg = $("dLegal");
 if (!dlg.open) dlg.showModal();
}

export function requireCommunityRules(onAccepted) {
 var c = readConsent() || {};
 if (c.communityAccepted) {
  if (typeof onAccepted === "function") onAccepted();
  return;
 }
 if (confirm("Règles de la communauté / espace de classe :\n\n• Partage uniquement des infos exactes et respectueuses.\n• Aucune donnée ou photo privée d'autrui sans accord.\n\nAcceptes-tu ces règles pour accéder au partage ?")) {
  c.communityAccepted = true;
  saveConsent(c);
  if (typeof onAccepted === "function") onAccepted();
 }
}

export function needsLegalConsent() {
 var c = readConsent();
 return !(c && c.accepted === true && c.version === LEGAL_VERSION);
}

export function ensureLegalConsent() {
 return new Promise(function (resolve) {
  var c = readConsent();
  if (c && c.accepted === true && c.version === LEGAL_VERSION) {
   resolve();
   return;
  }
  var dlg = $("dConsent"), sum = $("consentSummary");
  if (!dlg || !sum) { resolve(); return; }

  sum.innerHTML =
   "<p><strong>1. Stockage 100 % local :</strong> tes cours, devoirs, photos, notes et habitudes restent uniquement sur ton appareil (aucun envoi vers un serveur).</p>" +
   "<p><strong>2. Outil pédagogique indicatif :</strong> les moyennes et recommandations ne remplacent pas les bulletins officiels.</p>" +
   "<p><strong>3. Éditeur :</strong> application proposée par <strong>Bumball Studios Craft</strong>.</p>";

  $("consentCgu").checked = false;
  $("consentPrivacy").checked = false;
  $("consentError").textContent = "";

  dlg.addEventListener("cancel", function (ev) {
   ev.preventDefault();
   $("consentError").textContent = "Merci d’accepter les conditions pour accéder à My EDT.";
  });

  $("consentForm").onsubmit = function (e) {
   e.preventDefault();
   if (!$("consentCgu").checked || !$("consentPrivacy").checked) {
    $("consentError").textContent = "Coche les deux cases pour continuer.";
    return;
   }
   saveConsent({ accepted: true, version: LEGAL_VERSION, communityAccepted: false, date: new Date().toISOString() });
   dlg.close();
   resolve();
  };

  dlg.showModal();
 });
}

export function setupLegalControls() {
 document.addEventListener("click", function (e) {
  var trigger = e.target.closest("[data-legal-tab]");
  if (!trigger) return;
  openLegalModal(trigger.dataset.legalTab);
 });

 var tabs = $("legalTabs");
 if (tabs) {
  tabs.onclick = function (e) {
   var b = e.target.closest("button[data-tab]");
   if (b) openLegalModal(b.dataset.tab);
  };
 }

 var closeBtn = $("legalClose");
 if (closeBtn) closeBtn.onclick = function () { $("dLegal").close(); };

 var replay = $("legalReplayKeynote");
 if (replay) replay.onclick = function () { $("dLegal").close(); emit("keynote:open"); };

 var footerKn = $("footerKeynote");
 if (footerKn) footerKn.onclick = function () { emit("keynote:open"); };
}
