import type * as ThreeNS from "three";
import { $ } from "./utils";
import { SoundEngine } from "./audio";

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface PointerState {
  x: number;
  y: number;
}

interface KeynoteSceneDef {
  kicker: string;
  title: string;
  sub: string;
  tags: string[];
  camPos: Vec3;
  lookAt: Vec3;
}

type EasingName = "power3InOut" | "power2InOut" | "expoOut";

interface TweenItem {
  target: Vec3;
  startVals: Vec3;
  endVals: Vec3;
  start: number;
  durMs: number;
  ease: (t: number) => number;
}

interface KeynoteDriver {
  resize: () => void;
  render: (tSec: number, pointer: PointerState) => void;
}

interface FallbackParticle {
  x: number;
  y: number;
  z: number;
  c: string;
  r: number;
}

export interface InitKeynoteOptions {
  version?: string;
  onComplete?: () => void;
}

const SCENE_DURATION_MS = 6500;

const SCENES: readonly KeynoteSceneDef[] = [
  {
    kicker: "Bumball Studios Craft · 100 % Local-First",
    title: "My EDT 2.4 — Votre temps, 100 % chez vous.",
    sub: "Allumage contextuel avec morphing vers la capsule, zéro serveur et sauvegarde JSON portable sur votre appareil.",
    tags: ["✨ Morphing Splash → Island", "🔊 Audio FM / Marimba", "📤 Export / Import JSON"],
    camPos: { x: 0, y: 0.4, z: 5.8 },
    lookAt: { x: 0, y: -0.35, z: 0 }
  },
  {
    kicker: "Double Univers & Interface Épurée",
    title: "Deux univers, un tiroir élastique fluide.",
    sub: "Basculez en appui long entre Scolaire (6j) et Libre & Habitudes (7j), et tirez le tiroir latéral depuis le bord gauche.",
    tags: ["🎓 Scolaire 6j ↔ 🌿 Libre 7j", "🧲 Tiroir élastique gauche", "⏱️ Créneaux 15–30 min nets"],
    camPos: { x: 4.6, y: 0.85, z: 4.4 },
    lookAt: { x: 0, y: -0.25, z: 0 }
  },
  {
    kicker: "E-Dynamic Spot Island & Alertes intelligentes",
    title: "Votre copilote réactif au toucher.",
    sub: "Validez une activité terminée depuis la capsule, ressentez l’onde de choc lumineuse au tap et dosez chaque notification.",
    tags: ["🌊 Onde de choc radiale", "✅ Validation 1 clic & fin d’activité", "🔔 Préférences -30/-15/-5 min"],
    camPos: { x: 0, y: -1.1, z: 5.0 },
    lookAt: { x: 0, y: 0.45, z: 0 }
  },
  {
    kicker: "Notes, Copilote 4j & Export Papier",
    title: "Prêt pour chaque échéance.",
    sub: "Saisie rapide des notes en 1 ligne, TP & MEL distincts, Mode Compositions 4j avec Guideline et impression A4 dédiée.",
    tags: ["📊 Notes en 1 ligne + TP/MEL", "🗺️ Guideline & Congés", "🖨️ PDF A4 · 🎄 Édition Fêtes"],
    camPos: { x: -1.2, y: 1.4, z: 8.2 },
    lookAt: { x: 0, y: -0.45, z: 0.4 }
  },
  {
    kicker: "Vision future v3.0 — Optionnelle",
    title: "Vision future v3.0 — Optionnelle (non active aujourd'hui · My EDT reste 100 % local)",
    sub: "Cette scène présente une feuille de route future (synchronisation et assistant Momo) qui restera optionnelle et clairement distinguée du stockage 100 % local actuel.",
    tags: ["🚧 Vision future", "🔒 100 % local aujourd'hui", "⚙️ Activation optionnelle"],
    camPos: { x: 0, y: 2.0, z: 7.0 },
    lookAt: { x: 0, y: -0.2, z: 0 }
  }
];

const SCENE_COLORS: readonly { bg: number; keyLight: number; fillLight: number; rimLight: number }[] = [
  { bg: 0x080b12, keyLight: 0xf5b301, fillLight: 0x3b82f6, rimLight: 0xffffff },
  { bg: 0x0b1120, keyLight: 0xf5b301, fillLight: 0x06b6d4, rimLight: 0xffffff },
  { bg: 0x052e2b, keyLight: 0x10b981, fillLight: 0x34d399, rimLight: 0xffffff },
  { bg: 0x1e293b, keyLight: 0x3b82f6, fillLight: 0x8b5cf6, rimLight: 0xffffff },
  { bg: 0x0f172a, keyLight: 0x8b5cf6, fillLight: 0xec4899, rimLight: 0xffffff }
];

const EASINGS: Record<EasingName, (t: number) => number> = {
  power3InOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  power2InOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  expoOut: (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t))
};

let activeTweens: TweenItem[] = [];
function tweenObj(target: Vec3, props: Vec3, durSec: number, easeName: EasingName): void {
  activeTweens = activeTweens.filter((tw) => tw.target !== target);
  activeTweens.push({
    target,
    startVals: { x: target.x, y: target.y, z: target.z },
    endVals: { x: props.x, y: props.y, z: props.z },
    start: performance.now(),
    durMs: Math.max(10, durSec * 1000),
    ease: EASINGS[easeName]
  });
}

function stepTweens(now: number): void {
  for (let i = activeTweens.length - 1; i >= 0; i--) {
    const tw = activeTweens[i];
    const p = Math.min(1, (now - tw.start) / tw.durMs);
    const e = tw.ease(p);
    tw.target.x = tw.startVals.x + (tw.endVals.x - tw.startVals.x) * e;
    tw.target.y = tw.startVals.y + (tw.endVals.y - tw.startVals.y) * e;
    tw.target.z = tw.startVals.z + (tw.endVals.z - tw.startVals.z) * e;
    if (p >= 1) activeTweens.splice(i, 1);
  }
}

async function loadThree(): Promise<typeof ThreeNS | null> {
  try {
    return await import("three");
  } catch {
    return null;
  }
}

let rafId: number | null = null;
let isDestroyed = false;
let sessionId = 0;
let renderer: ThreeNS.WebGLRenderer | null = null;
let scene: ThreeNS.Scene | null = null;
let camera: ThreeNS.PerspectiveCamera | null = null;
let groups: ThreeNS.Group[] = [];
let keyLight: ThreeNS.PointLight | null = null;
let fillLight: ThreeNS.PointLight | null = null;
let rimLight: ThreeNS.DirectionalLight | null = null;
let ambientLight: ThreeNS.HemisphereLight | null = null;
let cleanupListeners: Array<() => void> = [];

let starsMesh: ThreeNS.InstancedMesh | null = null;
let blocksMesh: ThreeNS.InstancedMesh | null = null;
let nodesMesh: ThreeNS.InstancedMesh | null = null;
let connections: ThreeNS.LineSegments | null = null;
let curveGeometry: ThreeNS.BufferGeometry | null = null;
let curveMesh: ThreeNS.Mesh | null = null;

let bgTarget: ThreeNS.Color | null = null;
let keyTarget: ThreeNS.Color | null = null;
let fillTarget: ThreeNS.Color | null = null;
let rimTarget: ThreeNS.Color | null = null;

let groupScaleState = { x: 1, y: 1, z: 1 };

/* Variables pour éviter les allocations GC dans le render loop (Scène 2) */
let blockBaseY: number[] = [];
let tmpMatrix: ThreeNS.Matrix4 | null = null;
let tmpPos: ThreeNS.Vector3 | null = null;
let tmpQuat: ThreeNS.Quaternion | null = null;
let tmpScale: ThreeNS.Vector3 | null = null;

/* Variables pour les sphères de la Scène 3 (références directes, pas d'index dans children) */
let scene3Spheres: Array<{ mesh: ThreeNS.Mesh; baseY: number }> = [];

export function destroyKeynote(): void {
  isDestroyed = true;
  sessionId++;
  activeTweens = [];
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }

  cleanupListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Nettoyage best-effort
    }
  });
  cleanupListeners = [];

  SoundEngine.stopKeynoteAmbience();

  if (scene) {
    scene.traverse((obj) => {
      const disposable = obj as {
        geometry?: ThreeNS.BufferGeometry;
        material?: ThreeNS.Material | ThreeNS.Material[];
      };
      if (disposable.geometry) disposable.geometry.dispose();
      if (disposable.material) {
        if (Array.isArray(disposable.material)) {
          disposable.material.forEach((m) => m.dispose());
        } else {
          disposable.material.dispose();
        }
      }
    });
    scene = null;
  }
  if (renderer) {
    renderer.renderLists?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer = null;
  }
  camera = null;
  groups = [];
  keyLight = null;
  fillLight = null;
  rimLight = null;
  ambientLight = null;
  starsMesh = null;
  blocksMesh = null;
  nodesMesh = null;
  connections = null;
  curveGeometry = null;
  curveMesh = null;
  blockBaseY = [];
  tmpMatrix = null;
  tmpPos = null;
  tmpQuat = null;
  tmpScale = null;
  scene3Spheres = [];

  const ov = $("keynoteOverlay");
  if (ov) {
    ov.hidden = true;
    ov.classList.remove("is-3d");
  }

  const canvas = $("keynoteCanvas");
  if (canvas) {
    const clone = canvas.cloneNode(false);
    if (canvas.parentNode) {
      canvas.parentNode.replaceChild(clone, canvas);
    }
  }
}

/* ---------- Projection 3D→2D paramétrée (cohérence WebGL ↔ Canvas 2D) ---------- */
function makeProject(camX: number, camY: number, camZ: number, lookX: number, lookY: number, lookZ: number) {
  void lookY;
  return function project(
    px: number,
    py: number,
    pz: number,
    w: number,
    h: number
  ): { x: number; y: number; s: number; z: number } {
    const dx = px - camX;
    const dy = py - camY;
    const dz = pz - camZ;
    const yaw = Math.atan2(lookX - camX, lookZ - camZ);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const rx = dx * cosY - dz * sinY;
    const rz = dx * sinY + dz * cosY;
    const depth = Math.max(0.4, -rz);
    const fov = Math.min(w, h) * 0.95;
    return {
      x: w * 0.5 + (rx / depth) * fov,
      y: h * 0.42 - (dy / depth) * fov,
      s: fov / depth,
      z: depth
    };
  };
}

/* ---------- Scène 1 — Noyau BSC (Canvas 2D) ---------- */
function renderScene1(c2d: CanvasRenderingContext2D, w: number, h: number, aspect: number, rot: number, pxOff: number, pyOff: number, progress: number): void {
  void progress;
  const camX = 0, camY = aspect < 1 ? 0.4 - 0.3 : 0.4, camZ = aspect < 1 ? 5.8 * 1.28 : 5.8;
  const lookX = 0, lookY = aspect < 1 ? -0.35 - 0.3 : -0.35, lookZ = 0;
  const proj = makeProject(camX, camY, camZ, lookX, lookY, lookZ);
  void lookY;

  // Noyau central doré (déplacé par parallaxe)
  const core = proj(pxOff * 0.3, 0.25 + pyOff * 0.2, 0, w, h);
  c2d.fillStyle = "rgba(245, 179, 1, 0.95)";
  c2d.beginPath();
  c2d.arc(core.x, core.y, Math.max(10, core.s * 0.45), 0, Math.PI * 2);
  c2d.fill();

  // 3 anneaux gyroscopiques
  const rings = [
    { r: 1.35, rx: 23.5 * (Math.PI / 180), ry: 0, color: "rgba(255,255,255,0.7)" },
    { r: 1.72, rx: 0, ry: rot * 0.8, color: "rgba(59,130,246,0.7)" },
    { r: 2.1, rx: 15 * (Math.PI / 180), ry: rot * 0.5, color: "rgba(251,191,36,0.7)" }
  ];
  rings.forEach((ring) => {
    const pr = proj(pxOff * 0.3, 0.25 + pyOff * 0.2, 0, w, h);
    const rr = ring.r * Math.max(0.5, pr.s / 40);
    c2d.strokeStyle = ring.color;
    c2d.lineWidth = 2;
    c2d.beginPath();
    c2d.ellipse(pr.x, pr.y, rr, rr * 0.55, ring.rx, 0, Math.PI * 2);
    c2d.stroke();
  });
}

/* ---------- Scène 2 — Univers Scolaire (Canvas 2D) ---------- */
function renderScene2(c2d: CanvasRenderingContext2D, w: number, h: number, aspect: number, rot: number, pxOff: number, pyOff: number, progress: number): void {
  void progress;
  const camX = 4.6, camY = aspect < 1 ? 0.85 - 0.3 : 0.85, camZ = aspect < 1 ? 4.4 * 1.28 : 4.4;
  const lookX = 0, lookY = aspect < 1 ? -0.25 - 0.3 : -0.25, lookZ = 0;
  const proj = makeProject(camX, camY, camZ, lookX, lookY, lookZ);

  // Grille horaire légère en perspective
  c2d.strokeStyle = "rgba(37, 99, 235, 0.14)";
  c2d.lineWidth = 1;
  for (let gz = -4; gz <= 4; gz += 2) {
    const a = proj(-5, -1.5, gz, w, h);
    const b = proj(5, -1.5, gz, w, h);
    c2d.beginPath();
    c2d.moveTo(a.x, a.y);
    c2d.lineTo(b.x, b.y);
    c2d.stroke();
  }
  for (let gx = -4; gx <= 4; gx += 2) {
    const c = proj(gx, -1.5, -4, w, h);
    const d = proj(gx, -1.5, 4, w, h);
    c2d.beginPath();
    c2d.moveTo(c.x, c.y);
    c2d.lineTo(d.x, d.y);
    c2d.stroke();
  }

  // 30 blocs de cours flottants (InstancedMesh équivalent)
  const blockColors = ["#F5B301", "#06B6D4", "#7C5CBF"];
  for (let i = 0; i < 30; i++) {
    const bx = (Math.sin(i * 0.7) * 6 + pxOff * 0.3);
    const by = (blockBaseY[i] + Math.sin(rot * 0.5 + i) * 0.14 + pyOff * 0.3);
    const bz = (Math.sin(i * 0.3) * 6);
    const bp = proj(bx, by, bz, w, h);
    if (bp.z > 0.5 && bp.z < 16) {
      c2d.globalAlpha = Math.max(0.3, Math.min(0.9, 1 - bp.z / 16));
      c2d.fillStyle = blockColors[i % 3];
      const cw = Math.max(6, bp.s * 0.2);
      const ch = Math.max(8, bp.s * 0.25);
      c2d.fillRect(bp.x - cw / 2, bp.y - ch / 2, cw, ch);
      c2d.strokeStyle = "rgba(255,255,255,0.5)";
      c2d.lineWidth = 1;
      c2d.strokeRect(bp.x - cw / 2, bp.y - ch / 2, cw, ch);
    }
  }
  c2d.globalAlpha = 1;
}

/* ---------- Scène 3 — Libre & Habitudes (Canvas 2D) ---------- */
function renderScene3(c2d: CanvasRenderingContext2D, w: number, h: number, aspect: number, rot: number, pxOff: number, pyOff: number, progress: number): void {
  void progress;
  const camX = 0, camY = aspect < 1 ? -1.1 - 0.3 : -1.1, camZ = aspect < 1 ? 5.0 * 1.28 : 5.0;
  const lookX = 0, lookY = aspect < 1 ? 0.45 - 0.3 : 0.45, lookZ = 0;
  const proj = makeProject(camX, camY, camZ, lookX, lookY, lookZ);

  // 3 anneaux concentriques de régularité (streaks émeraude)
  for (let r = 0; r < 3; r++) {
    const pr = proj(0, -0.5 + r * 0.4, 0, w, h);
    const rr = (1.2 + r * 0.8) * Math.max(0.5, pr.s / 40);
    c2d.strokeStyle = "rgba(16, 185, 129, 0.45)";
    c2d.lineWidth = 2;
    c2d.beginPath();
    c2d.ellipse(pr.x, pr.y, rr, rr * 0.6, rot * 0.3 + r * 0.4, 0, Math.PI * 2);
    c2d.stroke();
  }

  // 4 sphères organiques en lévitation
  for (let s = 0; s < 4; s++) {
    const sx = (Math.sin(s * 1.7 + rot * 0.5) * 2 + pxOff * 0.3);
    const sy = (1 + s + Math.sin(rot * 1.5 + s) * 0.12 + pyOff * 0.3);
    const sz = (Math.cos(s * 1.3) * 2);
    const sp = proj(sx, sy, sz, w, h);
    if (sp.z > 0.5 && sp.z < 16) {
      c2d.globalAlpha = Math.max(0.3, Math.min(0.9, 1 - sp.z / 16));
      c2d.fillStyle = "rgba(52, 211, 153, 0.85)";
      c2d.beginPath();
      c2d.arc(sp.x, sp.y, Math.max(6, sp.s * 0.2), 0, Math.PI * 2);
      c2d.fill();
    }
  }
  c2d.globalAlpha = 1;
}

/* ---------- Scène 4 — Analytics & Notes (Canvas 2D) ---------- */
function renderScene4(c2d: CanvasRenderingContext2D, w: number, h: number, aspect: number, rot: number, pxOff: number, pyOff: number, progress: number): void {
  void rot;
  void pxOff;
  void pyOff;
  const camX = -1.2, camY = aspect < 1 ? 1.4 - 0.3 : 1.4, camZ = aspect < 1 ? 8.2 * 1.28 : 8.2;
  const lookX = 0, lookY = aspect < 1 ? -0.45 - 0.3 : -0.45, lookZ = aspect < 1 ? 0.4 - 0.3 : 0.4;
  const proj = makeProject(camX, camY, camZ, lookX, lookY, lookZ);

  // Orientation isométrique (équivalent de group.rotation.set)
  const grades = [11, 12.5, 11.8, 14.2, 15.6, 17.0];

  // Colonnes isométriques
  for (let i = 0; i < grades.length; i++) {
    const hgt = 0.5 + (grades[i] / 20) * 1.8;
    const cx = (i - 2.5) * 0.95;
    const cy = -1.1 + hgt / 2;
    const cz = 0;
    const cp = proj(cx, cy, cz, w, h);
    const cw = Math.max(8, cp.s * 0.18);
    const ch = Math.max(20, hgt * 30 * cp.s / 60);
    c2d.fillStyle = "rgba(59, 130, 246, 0.75)";
    c2d.fillRect(cp.x - cw / 2, cp.y - ch / 2, cw, ch);
    c2d.strokeStyle = "rgba(255,255,255,0.4)";
    c2d.lineWidth = 1;
    c2d.strokeRect(cp.x - cw / 2, cp.y - ch / 2, cw, ch);
  }

  // Courbe lumineuse CatmullRom (setDrawRange équivalent sur ~2,4s)
  const points: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i < grades.length; i++) {
    points.push({
      x: (i - 2.5) * 0.95,
      y: -1.1 + (grades[i] / 20) * 1.8,
      z: 0.6 + i * 0.35
    });
  }
  const segCount = 40;
  c2d.strokeStyle = "rgba(245, 179, 1, 0.9)";
  c2d.lineWidth = 3;
  c2d.beginPath();
  let first = true;
  for (let seg = 0; seg <= segCount; seg++) {
    const t = seg / segCount;
    if (t > progress) break;
    const idx = Math.min(t * (grades.length - 1), grades.length - 1);
    const i0 = Math.floor(idx);
    const i1 = Math.min(i0 + 1, grades.length - 1);
    const f = idx - i0;
    const px = points[i0].x + (points[i1].x - points[i0].x) * f;
    const py = points[i0].y + (points[i1].y - points[i0].y) * f;
    const pz = points[i0].z + (points[i1].z - points[i0].z) * f;
    const pp = proj(px, py, pz, w, h);
    if (first) { c2d.moveTo(pp.x, pp.y); first = false; }
    else c2d.lineTo(pp.x, pp.y);
  }
  c2d.stroke();
}

/* ---------- Scène 5 — Vision v3.0 (Canvas 2D) ---------- */
function renderScene5(c2d: CanvasRenderingContext2D, w: number, h: number, aspect: number, rot: number, pxOff: number, pyOff: number, progress: number): void {
  void rot;
  void pxOff;
  void pyOff;
  void progress;
  const camX = 0, camY = aspect < 1 ? 2.0 - 0.3 : 2.0, camZ = aspect < 1 ? 7.0 * 1.28 : 7.0;
  const lookX = 0, lookY = aspect < 1 ? -0.2 - 0.3 : -0.2, lookZ = 0;
  const proj = makeProject(camX, camY, camZ, lookX, lookY, lookZ);

  const nodeCount = 20;
  const nodeColors = ["#F5B301", "#10B981", "#3B82F6", "#8B5CF6", "#EC4899"];
  const positions: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i < nodeCount; i++) {
    const phi = Math.acos(-1 + (2 * i) / nodeCount);
    const theta = Math.sqrt(nodeCount * Math.PI) * phi;
    positions.push({
      x: 4 * Math.sin(phi) * Math.cos(theta),
      y: 4 * Math.sin(phi) * Math.sin(theta),
      z: 4 * Math.cos(phi)
    });
  }

  // Connexions — 1 seul jeu de lignes (équivalent LineSegments)
  c2d.strokeStyle = "rgba(139, 92, 246, 0.3)";
  c2d.lineWidth = 1;
  for (let i = 0; i < nodeCount; i++) {
    const j = (i + 1) % nodeCount;
    const p1 = proj(positions[i].x, positions[i].y, positions[i].z, w, h);
    const p2 = proj(positions[j].x, positions[j].y, positions[j].z, w, h);
    if (p1.z > 0.5 && p1.z < 20 && p2.z > 0.5 && p2.z < 20) {
      c2d.beginPath();
      c2d.moveTo(p1.x, p1.y);
      c2d.lineTo(p2.x, p2.y);
      c2d.stroke();
    }
  }

  // Nœuds (InstancedMesh équivalent)
  for (let i = 0; i < nodeCount; i++) {
    const np = proj(positions[i].x, positions[i].y, positions[i].z, w, h);
    if (np.z > 0.5 && np.z < 20) {
      c2d.globalAlpha = Math.max(0.4, Math.min(0.95, 1 - np.z / 20));
      c2d.fillStyle = nodeColors[i % nodeColors.length];
      c2d.beginPath();
      c2d.arc(np.x, np.y, Math.max(5, np.s * 0.18), 0, Math.PI * 2);
      c2d.fill();
    }
  }
  c2d.globalAlpha = 1;
}

function createFallback3DDriver(
  canvas: HTMLCanvasElement,
  camState: Vec3,
  lookState: Vec3,
  reducedMotion: boolean,
  lowEnd: boolean,
  getCurrentIdx: () => number,
  getSceneProgress: () => number
): KeynoteDriver {
  void camState;
  void lookState;
  const c2d = canvas.getContext("2d");
  if (c2d) c2d.shadowBlur = 0; // INTERDICTION ABSOLUE de shadowBlur dans le fallback

  const pts: FallbackParticle[] = [];
  const count = lowEnd ? 70 : 140;
  for (let i = 0; i < count; i++) {
    pts.push({
      x: (Math.random() - 0.5) * 12,
      y: (Math.random() - 0.5) * 8,
      z: (Math.random() - 0.5) * 10,
      c: i % 3 === 0 ? "#2563EB" : "#F5B301",
      r: 1.3 + Math.random() * 1.8
    });
  }

  function resize(): void {
    const dpr = lowEnd ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    if (c2d) c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();

  return {
    resize,
    render(tSec: number, pointer: PointerState): void {
      if (!c2d) return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const aspect = w / Math.max(1, h);
      const idx = getCurrentIdx();
      const progress = getSceneProgress();

      if (c2d) c2d.shadowBlur = 0; // Sécurité : jamais de shadowBlur
      c2d.fillStyle = "#080B12";
      c2d.fillRect(0, 0, w, h);

      // Fond dégradé selon la scène active
      const bgHex = SCENE_COLORS[idx].bg.toString(16).padStart(6, "0");
      c2d.fillStyle = "#" + bgHex;
      c2d.fillRect(0, 0, w, h);

      const g = c2d.createRadialGradient(w * 0.6, h * 0.35, 10, w * 0.6, h * 0.35, Math.max(w, h) * 0.6);
      g.addColorStop(0, "rgba(255,255,255,0.08)");
      g.addColorStop(1, "transparent");
      c2d.fillStyle = g;
      c2d.fillRect(0, 0, w, h);

      const rot = reducedMotion ? 0.3 : tSec * 0.35;
      const pxOff = pointer.x * 0.4;
      const pyOff = pointer.y * 0.3;

      // Rendu distinct de la scène active en Canvas 2D
      switch (idx) {
        case 0: renderScene1(c2d, w, h, aspect, rot, pxOff, pyOff, progress); break;
        case 1: renderScene2(c2d, w, h, aspect, rot, pxOff, pyOff, progress); break;
        case 2: renderScene3(c2d, w, h, aspect, rot, pxOff, pyOff, progress); break;
        case 3: renderScene4(c2d, w, h, aspect, rot, pxOff, pyOff, progress); break;
        case 4: renderScene5(c2d, w, h, aspect, rot, pxOff, pyOff, progress); break;
      }

      // Champ d'étoiles d'ambiance (toujours visible en arrière-plan)
      for (const pt of pts) {
        const rx = pt.x * Math.cos(rot * 0.35) - pt.z * Math.sin(rot * 0.35);
        const rz = pt.x * Math.sin(rot * 0.35) + pt.z * Math.cos(rot * 0.35);
        const pr = makeProject(0, 0, 8, 0, -0.35, 0)(rx + pxOff * 0.3, pt.y + pyOff * 0.3, rz, w, h);
        if (pr.z > 0.5 && pr.z < 16) {
          c2d.globalAlpha = Math.max(0.15, Math.min(0.85, 1 - pr.z / 16));
          c2d.fillStyle = pt.c;
          c2d.beginPath();
          c2d.arc(pr.x, pr.y, Math.max(0.8, pt.r * (pr.s / 240)), 0, Math.PI * 2);
          c2d.fill();
        }
      }
      c2d.globalAlpha = 1;
    }
  };
}

/* --------------------------- Scène 1 — Noyau BSC --------------------------- */
function buildScene1(THREE: typeof ThreeNS, group: ThreeNS.Group): void {
  // Noyau central doré — objet héros avec clearcoat (sans transmission)
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.64, 0),
    new THREE.MeshPhysicalMaterial({
      color: 0xf5b301,
      clearcoat: 1.0,
      roughness: 0.15,
      metalness: 0.65,
      emissive: 0x78350f,
      emissiveIntensity: 0.4
    })
  );
  core.position.y = 0.25;
  group.add(core);

  // 3 anneaux gyroscopiques métalliques inclinés
  const ring1 = new THREE.Mesh(
    new THREE.TorusGeometry(1.35, 0.17, 24, 64),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.8 })
  );
  ring1.position.y = 0.25;
  ring1.rotation.x = 23.5 * (Math.PI / 180);
  group.add(ring1);

  const ring2 = new THREE.Mesh(
    new THREE.TorusGeometry(1.72, 0.025, 12, 64),
    new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.3, metalness: 0.8 })
  );
  ring2.position.y = 0.25;
  ring2.rotation.z = 23.5 * (Math.PI / 180);
  group.add(ring2);

  const ring3 = new THREE.Mesh(
    new THREE.TorusGeometry(2.1, 0.02, 10, 64),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.3, metalness: 0.8 })
  );
  ring3.position.y = 0.25;
  ring3.rotation.x = 15 * (Math.PI / 180);
  group.add(ring3);

  // Stockage des références pour animation dans le render loop (via propriétés du groupe)
  (group as { __core?: ThreeNS.Mesh; __rings?: ThreeNS.Mesh[] }).__core = core;
  (group as { __core?: ThreeNS.Mesh; __rings?: ThreeNS.Mesh[] }).__rings = [ring1, ring2, ring3];
}

/* ------------------------ Scène 2 — Univers 1 Scolaire ------------------------ */
function buildScene2(THREE: typeof ThreeNS, group: ThreeNS.Group): void {
  // Grille horaire 3D extrudée en perspective (lignes légères)
  const gridHelper = new THREE.GridHelper(26, 26, 0x2563eb, 0x1e293b);
  gridHelper.position.y = -1.75;
  if (Array.isArray(gridHelper.material)) {
    gridHelper.material.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.35;
    });
  } else {
    gridHelper.material.transparent = true;
    gridHelper.material.opacity = 0.35;
  }
  group.add(gridHelper);

  // Blocs de cours flottants — 1 seul InstancedMesh, jamais vertexColors
  const blockCount = 30;
  const blockGeo = new THREE.BoxGeometry(0.4, 0.5, 0.4);
  const blockColors = [0xf5b301, 0x06b6d4, 0x7c5cbf];
  blocksMesh = new THREE.InstancedMesh(
    blockGeo,
    new THREE.MeshStandardMaterial({ color: 0xffffff }),
    blockCount
  );
  const bm = blocksMesh;
  if (bm) {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    blockBaseY = [];
    for (let i = 0; i < blockCount; i++) {
      const bx = (Math.random() - 0.5) * 14;
      const by = -1 + Math.random() * 2;
      const bz = (Math.random() - 0.5) * 14;
      blockBaseY.push(by);
      dummy.position.set(bx, by, bz);
      dummy.updateMatrix();
      bm.setMatrixAt(i, dummy.matrix);
      color.setHex(blockColors[i % 3]);
      bm.setColorAt(i, color);
    }
    bm.instanceColor!.needsUpdate = true;
    bm.instanceMatrix.needsUpdate = true;
    group.add(bm);
  }

  // Temporaires réutilisables pour le render loop (pas d'allocation par frame)
  tmpMatrix = new THREE.Matrix4();
  tmpPos = new THREE.Vector3();
  tmpQuat = new THREE.Quaternion();
  tmpScale = new THREE.Vector3(1, 1, 1);
}

/* ---------------- Scène 3 — Univers 2 Libre & Habitudes ---------------- */
function buildScene3(THREE: typeof ThreeNS, group: ThreeNS.Group): void {
  // 3 anneaux concentriques de régularité (streaks émeraude)
  for (let r = 0; r < 3; r++) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.2 + r * 0.8, 1.4 + r * 0.8, 64),
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.5 + r * 0.4;
    group.add(ring);
  }

  // Sphères organiques en lévitation — stockées avec leur baseY (pas d'index dans children)
  scene3Spheres = [];
  for (let s = 0; s < 4; s++) {
    const sphere = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.3 + s * 0.1, 0),
      new THREE.MeshStandardMaterial({
        color: 0x34d399,
        emissive: 0x047857,
        emissiveIntensity: 0.3,
        roughness: 0.4
      })
    );
    const baseY = 1 + s;
    sphere.position.set((Math.random() - 0.5) * 4, baseY, (Math.random() - 0.5) * 4);
    scene3Spheres.push({ mesh: sphere, baseY });
    group.add(sphere);
  }
}

/* ---------------------- Scène 4 — Analytics & Notes ---------------------- */
function buildScene4(THREE: typeof ThreeNS, group: ThreeNS.Group): void {
  // Orientation isométrique en radians (pas de syntaxe CSS)
  group.rotation.set(Math.PI / 6, Math.PI / 4, 0);

  // Colonnes de notes isométriques — série de démo fixe
  const grades = [11, 12.5, 11.8, 14.2, 15.6, 17.0];
  for (let i = 0; i < grades.length; i++) {
    const h = 0.5 + (grades[i] / 20) * 1.8;
    const col = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, h, 0.35),
      new THREE.MeshStandardMaterial({ color: 0x3b82f6 })
    );
    col.position.set((i - 2.5) * 0.95, -1.1 + h / 2, 0);
    group.add(col);
  }

  // Courbe lumineuse CatmullRomCurve3 / TubeGeometry qui s'élève (setDrawRange)
  const points: ThreeNS.Vector3[] = [];
  for (let i = 0; i < grades.length; i++) {
    points.push(
      new THREE.Vector3((i - 2.5) * 0.95, -1.1 + (grades[i] / 20) * 1.8, 0.6 + i * 0.35)
    );
  }
  const curve = new THREE.CatmullRomCurve3(points);
  curveGeometry = new THREE.TubeGeometry(curve, 64, 0.07, 8, false);
  curveMesh = new THREE.Mesh(curveGeometry, new THREE.MeshBasicMaterial({ color: 0xf5b301 }));
  group.add(curveMesh);
}

/* ------------------- Scène 5 — Vision v3.0 (opt-in) ------------------- */
function buildScene5(THREE: typeof ThreeNS, group: ThreeNS.Group): void {
  // Constellation de nœuds — 1 seul InstancedMesh, jamais vertexColors
  const nodeCount = 20;
  const nodeColors = [0xf5b301, 0x10b981, 0x3b82f6, 0x8b5cf6, 0xec4899];
  const positions: number[] = [];
  for (let i = 0; i < nodeCount; i++) {
    const phi = Math.acos(-1 + (2 * i) / nodeCount);
    const theta = Math.sqrt(nodeCount * Math.PI) * phi;
    positions.push(
      4 * Math.sin(phi) * Math.cos(theta),
      4 * Math.sin(phi) * Math.sin(theta),
      4 * Math.cos(phi)
    );
  }
  const nodeGeo = new THREE.SphereGeometry(0.12, 10, 10);
  nodesMesh = new THREE.InstancedMesh(
    nodeGeo,
    new THREE.MeshStandardMaterial({ color: 0xffffff }),
    nodeCount
  );
  const nm = nodesMesh;
  if (nm) {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < nodeCount; i++) {
      dummy.position.set(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
      dummy.updateMatrix();
      nm.setMatrixAt(i, dummy.matrix);
      color.setHex(nodeColors[i % nodeColors.length]);
      nm.setColorAt(i, color);
    }
    nm.instanceColor!.needsUpdate = true;
    nm.instanceMatrix.needsUpdate = true;
    group.add(nm);
  }

  // Connexions — 1 seul LineSegments (BufferGeometry) avec LineBasicMaterial
  const connCount = nodeCount;
  const connPos = new Float32Array(connCount * 2 * 3);
  for (let i = 0; i < nodeCount; i++) {
    const j = (i + 1) % nodeCount;
    connPos[i * 6] = positions[i * 3];
    connPos[i * 6 + 1] = positions[i * 3 + 1];
    connPos[i * 6 + 2] = positions[i * 3 + 2];
    connPos[i * 6 + 3] = positions[j * 3];
    connPos[i * 6 + 4] = positions[j * 3 + 1];
    connPos[i * 6 + 5] = positions[j * 3 + 2];
  }
  const connGeo = new THREE.BufferGeometry();
  connGeo.setAttribute("position", new THREE.BufferAttribute(connPos, 3));
  connections = new THREE.LineSegments(
    connGeo,
    new THREE.LineBasicMaterial({ color: 0x8b5cf6, transparent: true, opacity: 0.45 })
  );
  if (connections) {
    group.add(connections);
  }
}

export async function initKeynote3D(opts?: InitKeynoteOptions): Promise<void> {
  const options = opts || {};
  const ov = $("keynoteOverlay");
  const stage = $("knStage");
  if (!ov || !stage) return;

  // Ordre strict : destroyKeynote() en premier
  destroyKeynote();

  // Compteur de session anti-race
  const mySession = ++sessionId;
  isDestroyed = false;

  // Relire le canvas après recréation éventuelle par destroyKeynote()
  const canvas = $<HTMLCanvasElement>("keynoteCanvas");
  if (!canvas) return;

  const THREE = await loadThree();
  if (isDestroyed || mySession !== sessionId || !THREE) return;

  bgTarget = new THREE.Color(SCENE_COLORS[0].bg);
  keyTarget = new THREE.Color(SCENE_COLORS[0].keyLight);
  fillTarget = new THREE.Color(SCENE_COLORS[0].fillLight);
  rimTarget = new THREE.Color(SCENE_COLORS[0].rimLight);

  // Rendre l'overlay visible (bug bloquant corrigé)
  ov.hidden = false;
  ov.classList.add("is-3d");

  const reducedMotion = Boolean(
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const lowEnd = (navigator.hardwareConcurrency || 4) <= 4;

  const camState: Vec3 = { x: 0, y: 1.8, z: 9.5 };
  const lookState: Vec3 = { x: 0, y: -0.35, z: 0 };
  const pointer: PointerState = { x: 0, y: 0 };
  const smoothedPointer: PointerState = { x: 0, y: 0 };

  let currentIdx = 0;
  let paused = false;
  let autoPausedByHidden = false;
  let pausedProgress = 0;
  let sceneStartMs = performance.now();
  let swipeStartX = 0;

  let driver: KeynoteDriver | null = null;

  if (THREE) {
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: !lowEnd,
        powerPreference: "high-performance"
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.2;

      scene = new THREE.Scene();
      scene.background = new THREE.Color(SCENE_COLORS[0].bg);
      scene.fog = new THREE.FogExp2(SCENE_COLORS[0].bg, 0.042);

      camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 100);

      const aspect = window.innerWidth / window.innerHeight;
      const camZ = aspect < 1 ? camState.z * 1.28 : camState.z;
      const lookAtY = aspect < 1 ? lookState.y - 0.3 : lookState.y;
      camera.position.set(camState.x, camState.y, camZ);
      camera.lookAt(lookState.x, lookAtY, lookState.z);

      // Éclairage 3 points équilibré
      ambientLight = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
      scene.add(ambientLight);

      keyLight = new THREE.PointLight(SCENE_COLORS[0].keyLight, 20, 30);
      keyLight.position.set(3.5, 3.5, 4.5);
      scene.add(keyLight);

      fillLight = new THREE.PointLight(SCENE_COLORS[0].fillLight, 10, 30);
      fillLight.position.set(-3.5, -1.5, 4.5);
      scene.add(fillLight);

      rimLight = new THREE.DirectionalLight(SCENE_COLORS[0].rimLight, 1.4);
      rimLight.position.set(0, 6, 4);
      scene.add(rimLight);

      // Champ d'étoiles d'ambiance — 1 seul InstancedMesh (scène globale)
      const starCount = 150;
      const starGeo = new THREE.SphereGeometry(0.02, 6, 6);
      starsMesh = new THREE.InstancedMesh(
        starGeo,
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
        starCount
      );
      const sm = starsMesh;
      if (sm) {
        const starDummy = new THREE.Object3D();
        const starColor = new THREE.Color();
        for (let i = 0; i < starCount; i++) {
          starDummy.position.set(
            (Math.random() - 0.5) * 40,
            (Math.random() - 0.5) * 40,
            (Math.random() - 0.5) * 40
          );
          starDummy.updateMatrix();
          sm.setMatrixAt(i, starDummy.matrix);
          starColor.setHex(0xffffff);
          sm.setColorAt(i, starColor);
        }
        sm.instanceColor!.needsUpdate = true;
        sm.instanceMatrix.needsUpdate = true;
        scene.add(sm);
      }

      // 5 groupes distincts (un par scène)
      groups = [];
      for (let i = 0; i < 5; i++) {
        const g = new THREE.Group();
        scene.add(g);
        groups.push(g);
        g.visible = i === 0;
      }

      // Construction des 5 scènes
      buildScene1(THREE, groups[0]);
      buildScene2(THREE, groups[1]);
      buildScene3(THREE, groups[2]);
      buildScene4(THREE, groups[3]);
      buildScene5(THREE, groups[4]);

      bgTarget!.setHex(SCENE_COLORS[0].bg);
      keyTarget!.setHex(SCENE_COLORS[0].keyLight);
      fillTarget!.setHex(SCENE_COLORS[0].fillLight);
      rimTarget!.setHex(SCENE_COLORS[0].rimLight);

      driver = {
        resize(): void {
          if (!renderer || !camera) return;
          const aspect = window.innerWidth / window.innerHeight;
          camera.aspect = aspect;
          camera.updateProjectionMatrix();
          const camZ = aspect < 1 ? camState.z * 1.28 : camState.z;
          const lookAtY = aspect < 1 ? lookState.y - 0.3 : lookState.y;
          camera.position.set(camState.x, camState.y, camZ);
          camera.lookAt(lookState.x, lookAtY, lookState.z);
          renderer.setSize(window.innerWidth, window.innerHeight);
        },
        render(_tSec: number, ptr: PointerState): void {
          void _tSec;
          if (!renderer || !scene || !camera || !THREE) return;

          // Lerp des couleurs d'éclairage et de fond selon la scène active
          if (scene.background && bgTarget && scene.background instanceof THREE.Color) {
            scene.background.lerp(bgTarget, 0.05);
          }
          if (scene.fog && bgTarget) {
            scene.fog.color.lerp(bgTarget, 0.05);
          }
          if (keyLight && keyTarget) keyLight.color.lerp(keyTarget, 0.05);
          if (fillLight && fillTarget) fillLight.color.lerp(fillTarget, 0.05);
          if (rimLight && rimTarget) rimLight.color.lerp(rimTarget, 0.05);

          if (!reducedMotion) {
            // Parallaxe amortie par lerp du pointer
            smoothedPointer.x += (ptr.x - smoothedPointer.x) * 0.1;
            smoothedPointer.y += (ptr.y - smoothedPointer.y) * 0.1;

            const aspect = window.innerWidth / window.innerHeight;
            const camZ = aspect < 1 ? camState.z * 1.28 : camState.z;
            const lookAtY = aspect < 1 ? lookState.y - 0.3 : lookState.y;
            camera.position.set(
              camState.x + smoothedPointer.x * 0.35,
              camState.y - smoothedPointer.y * 0.25,
              camZ
            );
            camera.lookAt(lookState.x, lookAtY, lookState.z);

            // Cross-transition douce (scale) sur le groupe courant
            const g = groups[currentIdx];
            if (g) {
              g.scale.set(groupScaleState.x, groupScaleState.y, groupScaleState.z);
            }

            // Animations propres aux scènes
            const now = performance.now();

            // Scène 1 : rotation douce des anneaux et noyau
            const g1 = groups[0] as { __core?: ThreeNS.Mesh; __rings?: ThreeNS.Mesh[] } | undefined;
            if (g1 && !reducedMotion) {
              const core = g1.__core;
              if (core) {
                core.rotation.y -= 0.012;
                core.rotation.x += 0.004;
              }
              const rings = g1.__rings;
              if (rings) {
                rings[0].rotation.x += 0.0045;
                rings[0].rotation.y += 0.007;
                rings[1].rotation.x = Math.PI * 0.35 + Math.sin(now * 0.001) * 0.18;
                rings[1].rotation.z += 0.005;
                rings[2].rotation.y -= 0.006;
                rings[2].rotation.z += 0.004;
              }
            }

            // Scène 2 : flottement des blocs (pas d'allocation par frame)
            if (blocksMesh && !reducedMotion && tmpMatrix && tmpPos && tmpQuat && tmpScale) {
              const time = now * 0.001;
              const count = blocksMesh.count;
              for (let i = 0; i < count; i++) {
                blocksMesh.getMatrixAt(i, tmpMatrix);
                tmpMatrix.decompose(tmpPos, tmpQuat, tmpScale);
                tmpPos.y = blockBaseY[i] + Math.sin(time + i * 0.3) * 0.14;
                tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
                blocksMesh.setMatrixAt(i, tmpMatrix);
              }
              blocksMesh.instanceMatrix.needsUpdate = true;
            }

            // Scène 3 : lévitation des sphères (références directes)
            if (!reducedMotion) {
              const time = now * 0.001;
              scene3Spheres.forEach((sph, idx) => {
                sph.mesh.position.y = sph.baseY + Math.sin(time * 1.5 + idx) * 0.12;
                sph.mesh.rotation.y += 0.01;
              });
            }

            // Scène 4 : setDrawRange sur ~2,4 s (entier) — prend en compte la Pause
            if (currentIdx === 3 && curveGeometry && curveMesh) {
              const elapsed = paused
                ? pausedProgress * SCENE_DURATION_MS
                : now - sceneStartMs;
              const curveProgress = Math.min(1, elapsed / 2400);
              const total =
                curveGeometry.index ? curveGeometry.index.count : curveGeometry.attributes.position.count;
              curveGeometry.setDrawRange(0, Math.floor(curveProgress * total));
            }

            // Scène 5 : rotation lente de la constellation
            if (currentIdx === 4 && nodesMesh && !reducedMotion) {
              nodesMesh.rotation.y += 0.004;
              if (connections) connections.rotation.y += 0.004;
            }
          }

          renderer.render(scene, camera);
        }
      };
    } catch {
      renderer = null;
      scene = null;
      camera = null;
      driver = null;
    }
  }

  function getCurrentIdx(): number {
    return currentIdx;
  }
  function getSceneProgress(): number {
    const elapsed = paused
      ? pausedProgress * SCENE_DURATION_MS
      : performance.now() - sceneStartMs;
    return Math.min(1, Math.max(0, elapsed / SCENE_DURATION_MS));
  }

  if (!driver) {
    driver = createFallback3DDriver(canvas, camState, lookState, reducedMotion, lowEnd, getCurrentIdx, getSceneProgress);
  }

  const activeDriver = driver;
  const bars = $("knBars");
  if (bars) {
    bars.style.gridTemplateColumns = "repeat(" + SCENES.length + ", 1fr)";
    bars.innerHTML = SCENES.map(
      (_, i) => "<span role='button' aria-label='Scène " + (i + 1) + " sur 5' tabindex='0'><i></i></span>"
    ).join("");

    const onBarClick = (e: Event): void => {
      const target = e.target as HTMLElement | null;
      const span = target?.closest("span");
      if (!span) return;
      const idx = Array.from(bars.children).indexOf(span);
      if (idx >= 0) {
        SoundEngine.click();
        goToScene(idx);
      }
    };
    bars.addEventListener("click", onBarClick);
    cleanupListeners.push(() => {
      bars.removeEventListener("click", onBarClick);
    });
  }

  stage.innerHTML =
    "<div class='kn-hud-card' role='region' aria-live='polite' aria-atomic='true'><div class='kn-kicker' id='kn3dKicker'></div><h2 class='kn-title' id='knTitle'></h2><p class='kn-sub' id='kn3dSub'></p><div class='kn-3d-tags' id='kn3dTags'></div></div>";

  const hudCard = stage.querySelector(".kn-hud-card");
  const stepPill = document.createElement("div");
  stepPill.id = "knStepPill";
  stepPill.className = "kn-step-pill";
  stepPill.textContent = "1 / 5";
  if (hudCard) {
    hudCard.appendChild(stepPill);
  }

  function updateBars(): void {
    if (!bars) return;
    const elapsed = paused
      ? pausedProgress * SCENE_DURATION_MS
      : performance.now() - sceneStartMs;
    const progress = Math.min(1, Math.max(0, elapsed / SCENE_DURATION_MS));

    Array.from(bars.children).forEach((bar) => {
      const thumb = bar.querySelector("i") as HTMLElement | null;
      if (!thumb) return;
      const idx = Array.from(bars.children).indexOf(bar);
      if (idx < currentIdx) {
        thumb.style.transform = "scaleX(1)";
      } else if (idx === currentIdx) {
        thumb.style.transform = reducedMotion ? "scaleX(1)" : `scaleX(${progress})`;
      } else {
        thumb.style.transform = "scaleX(0)";
      }
    });

    const stepPillEl = $("knStepPill");
    if (stepPillEl) {
      stepPillEl.textContent = (currentIdx + 1) + " / 5";
    }
  }

  function goToScene(index: number): void {
    currentIdx = Math.max(0, Math.min(SCENES.length - 1, index));
    sceneStartMs = performance.now();
    pausedProgress = 0;
    const s = SCENES[currentIdx];
    const durSec = reducedMotion ? 0.01 : 1.45;
    const easeName: EasingName =
      currentIdx === 1 ? "power2InOut" : currentIdx === 2 ? "expoOut" : "power3InOut";

    tweenObj(camState, s.camPos, durSec, easeName);
    tweenObj(lookState, s.lookAt, durSec, easeName);

    if (camera) {
      const aspect = window.innerWidth / window.innerHeight;
      const camZ = aspect < 1 ? s.camPos.z * 1.28 : s.camPos.z;
      const lookAtY = aspect < 1 ? s.lookAt.y - 0.3 : s.lookAt.y;
      camera.position.set(camState.x, camState.y, camZ);
      camera.lookAt(lookState.x, lookAtY, lookState.z);
    }

    const kickerEl = $("kn3dKicker");
    const titleEl = $("knTitle");
    const subEl = $("kn3dSub");
    const tagsEl = $("kn3dTags");
    const prevBtn = $<HTMLButtonElement>("knPrev");
    const nextBtn = $<HTMLButtonElement>("knNext");
    const pauseBtn = $<HTMLButtonElement>("knPause");

    if (kickerEl) kickerEl.textContent = s.kicker;
    if (titleEl) titleEl.textContent = s.title;
    if (subEl) subEl.textContent = s.sub;
    if (tagsEl) tagsEl.innerHTML = s.tags.map((t) => "<span>" + t + "</span>").join("");
    if (prevBtn) prevBtn.disabled = currentIdx === 0;
    if (nextBtn) {
      nextBtn.textContent = currentIdx === SCENES.length - 1 ? "Lancer My EDT ✓" : "Suivant →";
    }
    if (pauseBtn) pauseBtn.textContent = paused ? "▶ Reprendre" : "⏸ Pause";

    // Cross-transition : groupe sortant invisible, groupe entrant visible avec scale de transition
    groups.forEach((g, i) => {
      g.visible = i === currentIdx;
    });
    groupScaleState = { x: 0.88, y: 0.88, z: 0.88 };
    tweenObj(groupScaleState, { x: 1, y: 1, z: 1 }, 0.5, "power2InOut");

    if (bars) {
      Array.from(bars.children).forEach((bar, i) => {
        const el = bar as HTMLElement;
        el.className = i < currentIdx ? "done" : "";
        if (i === currentIdx && !paused) {
          void el.offsetWidth;
          el.className = "active";
        }
      });
    }

    // Mode réduit : application immédiate des couleurs, caméra, scale et courbe complète
    if (reducedMotion) {
      if (scene && scene.background && bgTarget) {
        (scene.background as ThreeNS.Color).copy(bgTarget);
      }
      if (scene && scene.fog && bgTarget) {
        scene.fog.color.copy(bgTarget);
      }
      if (keyLight && keyTarget) keyLight.color.copy(keyTarget);
      if (fillLight && fillTarget) fillLight.color.copy(fillTarget);
      if (rimLight && rimTarget) rimLight.color.copy(rimTarget);
      groups.forEach((g) => g.scale.set(1, 1, 1));
      if (currentIdx === 3 && curveGeometry) {
        const total = curveGeometry.index ? curveGeometry.index.count : curveGeometry.attributes.position.count;
        curveGeometry.setDrawRange(0, total);
      }
      if (activeDriver) {
        activeDriver.render(0, pointer);
      }
    }

    // Cibles de couleur pour le lerp d'éclairage
    bgTarget!.setHex(SCENE_COLORS[currentIdx].bg);
    keyTarget!.setHex(SCENE_COLORS[currentIdx].keyLight);
    fillTarget!.setHex(SCENE_COLORS[currentIdx].fillLight);
    rimTarget!.setHex(SCENE_COLORS[currentIdx].rimLight);

    SoundEngine.setKeynoteScene(currentIdx);
    updateBars();
  }

  return new Promise<void>((resolve) => {
    function finish(): void {
      destroyKeynote();
      if (typeof options.onComplete === "function") options.onComplete();
      resolve();
    }

    const skipBtn = $("knSkip");
    const prevBtn = $<HTMLButtonElement>("knPrev");
    const nextBtn = $<HTMLButtonElement>("knNext");
    const pauseBtn = $<HTMLButtonElement>("knPause");

    if (skipBtn) {
      skipBtn.onclick = () => {
        SoundEngine.click();
        finish();
      };
    }
    if (prevBtn) {
      prevBtn.onclick = () => {
        if (currentIdx > 0) {
          SoundEngine.click();
          goToScene(currentIdx - 1);
        }
      };
    }
    if (nextBtn) {
      nextBtn.onclick = () => {
        if (currentIdx < SCENES.length - 1) {
          SoundEngine.click();
          goToScene(currentIdx + 1);
        } else {
          SoundEngine.success("school");
          finish();
        }
      };
    }
    if (pauseBtn) {
      pauseBtn.onclick = () => {
        SoundEngine.click();
        paused = !paused;
        SoundEngine.setKeynotePaused(paused);
        if (paused) {
          pausedProgress = Math.min(1, Math.max(0, (performance.now() - sceneStartMs) / SCENE_DURATION_MS));
        } else {
          sceneStartMs = performance.now() - pausedProgress * SCENE_DURATION_MS;
          pausedProgress = 0;
        }
        if (pauseBtn) pauseBtn.textContent = paused ? "▶ Reprendre" : "⏸ Pause";
        updateBars();
      };
    }

    const onPointerDown = (e: PointerEvent): void => {
      swipeStartX = e.clientX;
      if (!paused) SoundEngine.startKeynoteAmbience();
    };
    const onPointerUp = (e: PointerEvent): void => {
      const target = e.target as Element | null;
      if (target?.closest("button")) return;
      const dx = e.clientX - swipeStartX;
      if (dx < -45 && currentIdx < SCENES.length - 1) {
        SoundEngine.click();
        goToScene(currentIdx + 1);
      } else if (dx > 45 && currentIdx > 0) {
        SoundEngine.click();
        goToScene(currentIdx - 1);
      }
    };
    const onPointerMove = (e: PointerEvent): void => {
      if (reducedMotion) return;
      pointer.x = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      pointer.y = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        SoundEngine.click();
        finish();
      } else if (e.key === "ArrowRight" && currentIdx < SCENES.length - 1) {
        SoundEngine.click();
        goToScene(currentIdx + 1);
      } else if (e.key === "ArrowLeft" && currentIdx > 0) {
        SoundEngine.click();
        goToScene(currentIdx - 1);
      } else if (e.key === " ") {
        e.preventDefault();
        pauseBtn?.click();
      }
    };
    const onResize = (): void => {
      activeDriver.resize();
      if (camera) {
        const aspect = window.innerWidth / window.innerHeight;
        const camZ = aspect < 1 ? camState.z * 1.28 : camState.z;
        const lookAtY = aspect < 1 ? lookState.y - 0.3 : lookState.y;
        camera.position.set(camState.x, camState.y, camZ);
        camera.lookAt(lookState.x, lookAtY, lookState.z);
        // Mode réduit : application immédiate du cadrage portrait
        if (reducedMotion) {
          groups.forEach((g) => g.scale.set(1, 1, 1));
          if (currentIdx === 3 && curveGeometry) {
            const total = curveGeometry.index ? curveGeometry.index.count : curveGeometry.attributes.position.count;
            curveGeometry.setDrawRange(0, total);
          }
          if (activeDriver) {
            activeDriver.render(0, pointer);
          }
        }
      }
    };
    const onVisibilityChange = (): void => {
      if (document.hidden) {
        if (!paused && !reducedMotion) {
          paused = true;
          autoPausedByHidden = true;
          pausedProgress = Math.min(1, Math.max(0, (performance.now() - sceneStartMs) / SCENE_DURATION_MS));
          SoundEngine.setKeynotePaused(true);
        }
      } else {
        if (autoPausedByHidden) {
          autoPausedByHidden = false;
          paused = false;
          sceneStartMs = performance.now() - pausedProgress * SCENE_DURATION_MS;
          pausedProgress = 0;
          SoundEngine.setKeynotePaused(false);
          if (pauseBtn) pauseBtn.textContent = "⏸ Pause";
          updateBars();
        }
      }
    };
    const onWebGLContextLost = (e: Event): void => {
      e.preventDefault();
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      // Basculer immédiatement vers le rendu statique 2D si possible
      if (activeDriver) {
        activeDriver.render(0, pointer);
      }
    };

    ov.addEventListener("pointerdown", onPointerDown, { passive: true });
    ov.addEventListener("pointerup", onPointerUp, { passive: true });
    ov.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    canvas.addEventListener("webglcontextlost", onWebGLContextLost);

    cleanupListeners.push(() => {
      ov.removeEventListener("pointerdown", onPointerDown);
      ov.removeEventListener("pointerup", onPointerUp);
      ov.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      canvas.removeEventListener("webglcontextlost", onWebGLContextLost);
    });

    SoundEngine.startKeynoteAmbience();
    goToScene(0);

    if (!reducedMotion) {
      function animate(now: number): void {
        if (isDestroyed) return;
        rafId = requestAnimationFrame(animate);
        stepTweens(now);

        // Lerp du pointer pour parallaxe amortie
        smoothedPointer.x += (pointer.x - smoothedPointer.x) * 0.1;
        smoothedPointer.y += (pointer.y - smoothedPointer.y) * 0.1;

        if (!paused) {
          const elapsed = now - sceneStartMs;
          if (elapsed >= SCENE_DURATION_MS) {
            if (currentIdx < SCENES.length - 1) {
              goToScene(currentIdx + 1);
            } else {
              finish();
            }
          } else {
            updateBars();
            const progress = Math.min(1, Math.max(0, elapsed / SCENE_DURATION_MS));
            SoundEngine.setKeynoteProgress(progress);
          }
        } else {
          updateBars();
        }

        activeDriver.render(now / 1000, smoothedPointer);
      }
      rafId = requestAnimationFrame(animate);
    } else {
      // Mode réduit : pas de rAF, pas d'auto-avance, barre active à scaleX(1), 1 frame statique
      updateBars();
      activeDriver.render(0, pointer);
    }
  });
}
