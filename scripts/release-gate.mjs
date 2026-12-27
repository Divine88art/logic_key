#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const HISTORY_PATH = path.join(ROOT, "scripts", "release-history.json");
const PKG_PATH = path.join(ROOT, "package.json");
const KEYNOTE_PATH = path.join(ROOT, "src", "keynote.ts");
const NPM_BIN = process.platform === "win32" ? "npm.cmd" : "npm";

const VALID_TYPES = new Set([
  "fix",
  "ui",
  "perf",
  "feat",
  "breaking",
  "refactor",
  "chore",
  "docs",
  "ci"
]);

const DEFAULT_IMPACT = {
  breaking: 3,
  feat: 2,
  ui: 1,
  perf: 1,
  refactor: 0,
  fix: 1,
  ci: 0,
  docs: 0,
  chore: 0
};

const TYPE_BASE_UX = {
  breaking: 100,
  feat: 55,
  ui: 40,
  perf: 30,
  refactor: 20,
  fix: 15,
  ci: 5,
  docs: 5,
  chore: 5
};

const IMPACT_DELTA = {
  0: -15,
  1: 0,
  2: 20,
  3: 40
};

const PROTECTED_STORAGE_KEYS = [
  "edt-meta-v1",
  "edt-data",
  "edt-life-data",
  "edt-homework-v1",
  "edt-homework-photos-v1",
  "edt-homework-reminders-sent-v1",
  "edt-grades-v1",
  "edt-grade-coefficients-v1",
  "edt-grade-target-v1",
  "edt-events-v1",
  "edt-seen-major-v1",
  "edt-legal-consent-v1"
];

function parseArgs(argv) {
  const opts = {
    base: "main",
    type: "",
    impact: null,
    summary: "",
    canon: false,
    apply: false,
    dryRun: true,
    bumpKeynote: false,
    forceLevel: "",
    skipNpmCi: false,
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i];
    const [flag, inlineVal] = raw.includes("=") ? raw.split(/=(.*)/s, 2) : [raw, undefined];
    const nextVal = () => (inlineVal !== undefined ? inlineVal : argv[++i] || "");

    switch (flag) {
      case "--base":
        opts.base = nextVal();
        break;
      case "--type":
        opts.type = nextVal().toLowerCase();
        break;
      case "--impact":
        opts.impact = Number(nextVal());
        break;
      case "--summary":
        opts.summary = nextVal().trim();
        break;
      case "--canon":
        opts.canon = true;
        break;
      case "--apply":
        opts.apply = true;
        opts.dryRun = false;
        break;
      case "--dry-run":
        opts.apply = false;
        opts.dryRun = true;
        break;
      case "--bump-keynote":
        opts.bumpKeynote = true;
        break;
      case "--force-level":
        opts.forceLevel = nextVal().toLowerCase();
        break;
      case "--skip-npm-ci":
        opts.skipNpmCi = true;
        break;
      case "--help":
      case "-h":
        opts.help = true;
        break;
      default:
        throw new Error(`Option inconnue : ${raw} (utilise --help)`);
    }
  }
  return opts;
}

function printHelp() {
  console.log(`
My EDT — Release Gate (evaluation & bump securise)

Usage :
  node scripts/release-gate.mjs --type <type> [options]

Options :
  --base <ref>             Branche de comparaison (defaut: main)
  --type <type>            fix | ui | perf | feat | breaking | refactor | chore | docs | ci
  --impact <0|1|2|3>       Impact utilisateur (0=invisible, 1=confort, 2=workflow, 3=majeur)
  --summary "<texte>"      Resume court de la feature (historique + brief Keynote)
  --canon                  Signale explicitement un evenement canon (Keynote requise)
  --dry-run                Simulation sans aucune modification (defaut)
  --apply                  Applique le bump (package.json + package-lock.json + historique)
  --force-level <niveau>   Force patch | minor | major (decision humaine prioritaire)
  --bump-keynote           Met aussi a jour APP_MAJOR_VERSION dans src/keynote.ts (--apply requis)
  --skip-npm-ci            Ignore la verification npm ci --dry-run apres --apply
  --help                   Affiche cette aide
`);
}

function git(args, allowFail = false) {
  try {
    return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trimEnd();
  } catch (err) {
    if (allowFail) return "";
    throw err;
  }
}

function loadHistory() {
  if (!existsSync(HISTORY_PATH)) {
    return { schema: 1, thresholds: { minor: 35, major: 65 }, releases: [] };
  }
  try {
    const parsed = JSON.parse(readFileSync(HISTORY_PATH, "utf8"));
    return {
      schema: 1,
      thresholds: {
        minor: Number(parsed?.thresholds?.minor ?? 35),
        major: Number(parsed?.thresholds?.major ?? 65)
      },
      releases: Array.isArray(parsed?.releases) ? parsed.releases : []
    };
  } catch {
    return { schema: 1, thresholds: { minor: 35, major: 65 }, releases: [] };
  }
}

function resolveDiffBase(preferredBase) {
  const hasBase = git(["rev-parse", "--verify", preferredBase], true);
  if (!hasBase) return "HEAD";

  const baseDiff = git(
    ["diff", "--name-only", preferredBase, "--", ".", ":!node_modules", ":!dist", ":!dev-dist"],
    true
  );
  if (baseDiff.length > 0) return preferredBase;
  return "HEAD";
}

function isIgnoredForCodeScore(filePath) {
  return (
    filePath.startsWith("node_modules/") ||
    filePath.startsWith("dist/") ||
    filePath.startsWith("dev-dist/") ||
    filePath.startsWith(".docs/") ||
    filePath === "package-lock.json" ||
    filePath === "AGENTS.md" ||
    filePath === "scripts/release-history.json" ||
    filePath.endsWith(".md") ||
    filePath.endsWith(".log") ||
    filePath === "scripts/release-gate.mjs" ||
    /^my-edt-sauvegarde-.*\.json$/.test(path.basename(filePath))
  );
}

function collectChanges(baseRef) {
  const excludes = [":!node_modules", ":!dist", ":!dev-dist"];
  const numstatOut = git(["diff", "--numstat", baseRef, "--", ".", ...excludes], true);
  const nameStatusOut = git(["diff", "--name-status", baseRef, "--", ".", ...excludes], true);
  const untrackedOut = git(
    [
      "ls-files",
      "--others",
      "--exclude-standard",
      "--",
      "src",
      "css",
      "public",
      "scripts",
      "index.html",
      "style.css",
      "vite.config.ts",
      "package.json"
    ],
    true
  );

  const statuses = new Map();
  if (nameStatusOut) {
    for (const line of nameStatusOut.split("\n")) {
      const parts = line.split("\t");
      if (parts.length >= 2) {
        const status = parts[0][0];
        const file = parts[parts.length - 1];
        statuses.set(file, status);
      }
    }
  }

  const files = new Map();
  if (numstatOut) {
    for (const line of numstatOut.split("\n")) {
      const parts = line.split("\t");
      if (parts.length < 3) continue;
      const added = parts[0] === "-" ? 0 : Number(parts[0]) || 0;
      const deleted = parts[1] === "-" ? 0 : Number(parts[1]) || 0;
      const file = parts[2];
      files.set(file, { file, status: statuses.get(file) || "M", added, deleted });
    }
  }

  if (untrackedOut) {
    for (const file of untrackedOut.split("\n").filter(Boolean)) {
      if (files.has(file)) continue;
      let added = 0;
      try {
        const content = readFileSync(path.join(ROOT, file), "utf8");
        added = content.split("\n").length;
      } catch {
        added = 0;
      }
      files.set(file, { file, status: "A", added, deleted: 0 });
    }
  }

  return Array.from(files.values());
}

function collectSourceDiff(baseRef, changes) {
  const targeted = [
    "src",
    "css",
    "index.html",
    "style.css",
    "vite.config.ts",
    "package.json"
  ];
  const diffText = git(["diff", "-U0", baseRef, "--", ...targeted], true);
  const addedByFile = new Map();
  const removedByFile = new Map();

  let currentFile = "";
  for (const line of diffText.split("\n")) {
    if (line.startsWith("+++ b/")) {
      currentFile = line.slice(6);
      continue;
    }
    if (!currentFile) continue;
    if (line.startsWith("+") && !line.startsWith("+++")) {
      const list = addedByFile.get(currentFile) || [];
      list.push(line.slice(1));
      addedByFile.set(currentFile, list);
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      const list = removedByFile.get(currentFile) || [];
      list.push(line.slice(1));
      removedByFile.set(currentFile, list);
    }
  }

  for (const ch of changes) {
    if (ch.status !== "A") continue;
    if (!/^(src\/|css\/|index\.html$|style\.css$|vite\.config\.ts$)/.test(ch.file)) continue;
    if (addedByFile.has(ch.file)) continue;
    try {
      const lines = readFileSync(path.join(ROOT, ch.file), "utf8").split("\n");
      addedByFile.set(ch.file, lines);
    } catch {
      // Ignore les fichiers binaires ou illisibles
    }
  }

  return { addedByFile, removedByFile };
}

function isCommentLine(line) {
  const trimmed = line.trim();
  return (
    trimmed.startsWith("//") ||
    trimmed.startsWith("/*") ||
    trimmed.startsWith("*") ||
    trimmed.startsWith("<!--")
  );
}

function checkInvariants(addedByFile, removedByFile) {
  const errors = [];
  const warnings = [];

  for (const [file, lines] of addedByFile.entries()) {
    if (!file.startsWith("src/") || !file.endsWith(".ts")) continue;
    for (const line of lines) {
      if (isCommentLine(line)) continue;
      if (/:\s*any\b|\bas\s+any\b|<any>/.test(line)) {
        errors.push(`Type "any" interdit detecte dans ${file} : ${line.trim()}`);
      }
      if (/^\s*import\s+(?!type\b).*from\s+["']three["']/.test(line)) {
        errors.push(`Import statique de "three" interdit dans ${file} : ${line.trim()}`);
      }
      if (file === "src/keynote3d.ts" && /\.shadowBlur\s*=\s*(?!0\b)\d/.test(line)) {
        errors.push(`shadowBlur non nul interdit dans ${file} : ${line.trim()}`);
      }
    }
  }

  const removedText = Array.from(removedByFile.values()).flat().join("\n");
  for (const key of PROTECTED_STORAGE_KEYS) {
    if (!removedText.includes(key)) continue;
    const stillPresent = git(["grep", "-F", key, "--", "src"], true);
    if (!stillPresent) {
      errors.push(`Cle de stockage protegee supprimee de src/ : ${key}`);
    }
  }

  for (const iconPath of [
    "public/icons/icon-192.png",
    "public/icons/icon-512.png",
    "icons/icon-192.png"
  ]) {
    if (!existsSync(path.join(ROOT, iconPath))) {
      warnings.push(`Icone attendue manquante : ${iconPath}`);
    }
  }

  return { errors, warnings };
}

function computeScores(changes, addedByFile, opts) {
  const counted = changes.filter((c) => !isIgnoredForCodeScore(c.file));
  let weightedLines = 0;
  let archPoints = 0;
  let newSrcModules = 0;
  let keynoteLinesChanged = 0;

  for (const ch of counted) {
    const lineWeight = ch.file.endsWith(".css") ? 0.45 : 1.0;
    weightedLines += (ch.added + ch.deleted) * lineWeight;

    if (ch.file === "src/store.ts") archPoints += 35;
    else if (ch.file === "src/sw.ts" || ch.file === "vite.config.ts") archPoints += 30;
    else if (ch.file.startsWith("src/") && ch.file.endsWith(".ts") && ch.status === "A") {
      archPoints += 30;
      newSrcModules++;
    } else if (ch.file === "src/main.ts" || ch.file === "index.html") archPoints += 20;
    else if (ch.file === "src/keynote3d.ts" || ch.file === "src/keynote.ts") {
          archPoints += 18;
          keynoteLinesChanged += ch.added + ch.deleted;
        }
    else if (ch.file.startsWith("src/") && ch.file.endsWith(".ts")) archPoints += 12;
    else if (ch.file === "package.json") archPoints += 15;
    else if (ch.file.endsWith(".css")) archPoints += 8;
    else archPoints += 4;
  }

  const lineScore = Math.min(70, Math.round(70 * (Math.log1p(weightedLines) / Math.log1p(650))));
  const fileScore = Math.min(30, Math.round(30 * (Math.log1p(counted.length) / Math.log1p(10))));
  const C = Math.min(100, lineScore + fileScore);
  const A = Math.min(100, archPoints);

  const impact = opts.impact !== null && Number.isInteger(opts.impact)
    ? Math.max(0, Math.min(3, opts.impact))
    : DEFAULT_IMPACT[opts.type];
  const U = Math.max(0, Math.min(100, TYPE_BASE_UX[opts.type] + IMPACT_DELTA[impact]));

  const signals = [];
  let K = 0;

  if (opts.canon) {
    K = 100;
    signals.push("Drapeau explicite --canon");
  }

  let newStorageKey = false;
  let newDep = false;
  let newViewOrDialog = false;
  let newExportsCount = 0;

  for (const [file, lines] of addedByFile.entries()) {
    for (const line of lines) {
      if (isCommentLine(line)) continue;
      if (
        file.startsWith("src/") &&
        (/["'`]edt-[a-z0-9-]+-v\d+["'`]/.test(line) || /indexedDB\.open\(/.test(line))
      ) {
        newStorageKey = true;
      }
      if (file === "package.json" && /^\s*"[^"]+"\s*:\s*"[\^~]?\d+\./.test(line)) {
        newDep = true;
      }
      if (file === "index.html" && (/<section\s+id=/.test(line) || /<dialog\s+id=/.test(line))) {
        newViewOrDialog = true;
      }
      if (file.startsWith("src/") && /^export\s+(async\s+)?(function|const|class)\b/.test(line.trim())) {
        newExportsCount++;
      }
    }
  }

  if (newStorageKey) {
    K += 35;
    signals.push("Nouvelle cle localStorage/IndexedDB detectee");
  }
  if (newDep) {
    K += 30;
    signals.push("Nouvelle dependance dans package.json");
  }
  if (newViewOrDialog) {
    K += 30;
    signals.push("Nouvelle vue/section/modale dans index.html");
  }
  if (newExportsCount >= 3) {
    K += 15;
    signals.push(`${newExportsCount} nouveaux exports dans src/`);
  }
  K = Math.min(100, K);

  const S = Math.round(0.25 * C + 0.25 * A + 0.35 * U + 0.15 * K);

  return {
    countedFiles: counted.length,
    weightedLines: Math.round(weightedLines),
    newSrcModules,
    newViewOrDialog,
    keynoteLinesChanged,
    impact,
    C,
    A,
    U,
    K,
    S,
    signals
  };
}

function computeHistoryStats(releases) {
  if (releases.length < 8) return null;
  const values = releases.map((r) => Number(r.score)).filter((n) => Number.isFinite(n));
  if (values.length < 8) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  const std = Math.sqrt(variance);
  return {
    count: values.length,
    mean: Math.round(mean * 10) / 10,
    std: Math.round(std * 10) / 10,
    adaptiveMajor: Math.round((mean + std) * 10) / 10
  };
}

function decideLevel(opts, scores, thresholds) {
  let level = "patch";
  let reason = `Score ${scores.S}/100 < ${thresholds.minor}`;
  let keynoteRequired = false;

  if (opts.type === "breaking" || opts.canon) {
    level = "major";
    keynoteRequired = true;
    reason = opts.type === "breaking" ? "Veto logique : breaking change" : "Veto humain : --canon";
  } else if (["chore", "docs", "ci"].includes(opts.type)) {
    level = "patch";
    keynoteRequired = false;
    reason = `Plafond logique : type "${opts.type}" (jamais de Keynote)`;
  } else if (opts.type === "fix" && scores.newSrcModules === 0 && !scores.newViewOrDialog) {
    level = "patch";
    keynoteRequired = false;
    reason = "Plafond logique : correctif pur (type fix)";
  } else if (scores.S >= thresholds.major) {
    level = "major";
    keynoteRequired = true;
    reason = `Score ${scores.S}/100 >= seuil canon ${thresholds.major}`;
  } else if (scores.S >= thresholds.minor) {
    level = "minor";
    keynoteRequired = false;
    reason = `Score ${scores.S}/100 >= seuil minor ${thresholds.minor}`;
  }

  const isQuietType = ["chore", "docs", "ci", "fix"].includes(opts.type);
    const keynoteReworked = !isQuietType && scores.keynoteLinesChanged >= 80;
    let keynoteReplayRecommended = keynoteRequired || keynoteReworked;
  
    if (opts.forceLevel) {
      if (!["patch", "minor", "major"].includes(opts.forceLevel)) {
        throw new Error("--force-level doit valoir patch, minor ou major");
      }
      level = opts.forceLevel;
      keynoteRequired = opts.forceLevel === "major" || opts.canon;
      keynoteReplayRecommended =
        opts.forceLevel === "major" ||
        opts.canon ||
        (opts.forceLevel === "minor" && keynoteReworked);
      reason = `Override humain (--force-level ${opts.forceLevel})`;
    }
  
    return { level, keynoteRequired, keynoteReplayRecommended, keynoteReworked, reason };
}
function bumpKeynoteVersion(nextVersion) {
  const src = readFileSync(KEYNOTE_PATH, "utf8");
  const re = /export const APP_MAJOR_VERSION = "[^"]+";/;
  if (!re.test(src)) {
    throw new Error("Constante APP_MAJOR_VERSION introuvable dans src/keynote.ts");
  }
  const updated = src.replace(re, `export const APP_MAJOR_VERSION = "${nextVersion}";`);
  writeFileSync(KEYNOTE_PATH, updated, "utf8");
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  if (!opts.type || !VALID_TYPES.has(opts.type)) {
    console.error("Erreur : --type requis parmi : " + Array.from(VALID_TYPES).join(", "));
    process.exit(1);
  }

  const history = loadHistory();
  const baseRef = resolveDiffBase(opts.base);
  const changes = collectChanges(baseRef);
  const { addedByFile, removedByFile } = collectSourceDiff(baseRef, changes);
  const invariants = checkInvariants(addedByFile, removedByFile);

  console.log("\n=== My EDT — Release Gate ===");
  console.log(`Base comparee : ${baseRef} | Fichiers detectes : ${changes.length}`);

  if (invariants.warnings.length > 0) {
    console.log("\nAvertissements :");
    for (const w of invariants.warnings) console.log(`  - ${w}`);
  }

  if (invariants.errors.length > 0) {
    console.error("\nBLOQUE — Invariants AGENTS.md non respectes :");
    for (const err of invariants.errors) console.error(`  [X] ${err}`);
    process.exit(1);
  }

  const scores = computeScores(changes, addedByFile, opts);
  const stats = computeHistoryStats(history.releases);
  const decision = decideLevel(opts, scores, history.thresholds);
  const pkg = JSON.parse(readFileSync(PKG_PATH, "utf8"));

  console.log("\nSous-scores (0..100) :");
  console.log(`  C (Ampleur code, 25%)       : ${scores.C} (${scores.countedFiles} fichier(s), ~${scores.weightedLines} lignes ponderees)`);
  console.log(`  A (Couche critique, 25%)    : ${scores.A}`);
  console.log(`  U (Impact utilisateur, 35%) : ${scores.U} (type=${opts.type}, impact=${scores.impact}/3)`);
  console.log(`  K (Signal canonique, 15%)   : ${scores.K}`);
  if (scores.signals.length > 0) {
    console.log(`  Signaux canoniques          : ${scores.signals.join(" ; ")}`);
  }

  console.log(`\nScore composite S : ${scores.S} / 100`);
  if (stats) {
    console.log(
      `Historique (${stats.count} releases) : moyenne=${stats.mean}, ecart-type=${stats.std}, seuil adaptatif (mu+sigma)=${stats.adaptiveMajor}`
    );
  } else {
    console.log(
      `Historique (${history.releases.length}/8 releases) : seuil fixe actif (minor=${history.thresholds.minor}, canon=${history.thresholds.major})`
    );
  }

  console.log(`\nVerdict : ${decision.level.toUpperCase()} (${decision.reason})`);
  console.log(`KEYNOTE_UPDATE_REQUIRED=${decision.keynoteRequired}`);
  console.log(
      `KEYNOTE_REPLAY_RECOMMENDED=${decision.keynoteReplayRecommended}` +
        (decision.keynoteReworked
          ? ` (rework Keynote detecte : ${scores.keynoteLinesChanged} lignes)`
          : "")
    );
  console.log(`Version actuelle (package.json) : ${pkg.version}`);

  if (!opts.apply) {
    console.log("\n[DRY-RUN] Aucun fichier modifie. Relance avec --apply apres validation humaine.");
    process.exit(0);
  }

  execFileSync(NPM_BIN, ["version", decision.level, "--no-git-tag-version"], {
    cwd: ROOT,
    stdio: "inherit"
  });

  const nextPkg = JSON.parse(readFileSync(PKG_PATH, "utf8"));
  const nextVersion = nextPkg.version;

  if (opts.bumpKeynote) {
    bumpKeynoteVersion(nextVersion);
    console.log(`APP_MAJOR_VERSION mis a jour dans src/keynote.ts -> "${nextVersion}"`);
  }

  history.releases.push({
    date: new Date().toISOString().slice(0, 10),
    fromVersion: pkg.version,
    version: nextVersion,
    level: decision.level,
    type: opts.type,
    impact: scores.impact,
    score: scores.S,
    breakdown: { C: scores.C, A: scores.A, U: scores.U, K: scores.K },
    keynoteRequired: decision.keynoteRequired,
    keynoteReplayRecommended: decision.keynoteReplayRecommended,
    keynoteBumped: opts.bumpKeynote,
    summary: opts.summary || "(sans resume)"
  });

  mkdirSync(path.dirname(HISTORY_PATH), { recursive: true });
  writeFileSync(HISTORY_PATH, JSON.stringify(history, null, 2) + "\n", "utf8");

  if (!opts.skipNpmCi) {
    console.log("\nVerification Cloudflare (npm ci --dry-run)...");
    execFileSync(NPM_BIN, ["ci", "--dry-run"], { cwd: ROOT, stdio: "inherit" });
  }

  console.log(`\nRelease appliquee : ${pkg.version} -> ${nextVersion}`);
  if ((decision.keynoteRequired || decision.keynoteReplayRecommended) && !opts.bumpKeynote) {
     console.log(
       decision.keynoteRequired
         ? "\n[BRIEF KEYNOTE] Evenement canon detecte : mets a jour la Keynote, teste-la dans le navigateur, puis passe --bump-keynote."
         : "\n[REPLAY KEYNOTE] Refonte significative de la Keynote detectee : apres test navigateur, tu peux bumper APP_MAJOR_VERSION avec --bump-keynote."
     );
   }
  console.log("Rappel : mets a jour AGENTS.md et attends l'accord utilisateur avant tout git push.");
}

try {
  main();
} catch (err) {
  console.error("\nErreur Release Gate :", err instanceof Error ? err.message : String(err));
  process.exit(1);
}
