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

type EasingName = "power3InOut" | "power2InOut" | "expoOut";

interface KeynoteSceneDef {
  kicker: string;
  title: string;
  sub: string;
  tags: string[];
  camPos: Vec3;
  lookAt: Vec3;
}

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
  }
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
let autoTimer: number | null = null;
let isDestroyed = false;
let renderer: ThreeNS.WebGLRenderer | null = null;
let scene: ThreeNS.Scene | null = null;
let camera: ThreeNS.PerspectiveCamera | null = null;
let cleanupListeners: Array<() => void> = [];

export function destroyKeynote(): void {
  isDestroyed = true;
  activeTweens = [];
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (autoTimer !== null) {
    clearTimeout(autoTimer);
    autoTimer = null;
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
    renderer.dispose();
    renderer = null;
  }
  camera = null;

  const ov = $("keynoteOverlay");
  if (ov) {
    ov.hidden = true;
    ov.classList.remove("is-3d");
  }
}

function createFallback3DDriver(
  canvas: HTMLCanvasElement,
  camState: Vec3,
  lookState: Vec3,
  reducedMotion: boolean,
  lowEnd: boolean
): KeynoteDriver {
  const c2d = canvas.getContext("2d");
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

  function project(
    px: number,
    py: number,
    pz: number,
    w: number,
    h: number
  ): { x: number; y: number; s: number; z: number } {
    const dx = px - camState.x;
    const dy = py - camState.y;
    const dz = pz - camState.z;
    const yaw = Math.atan2(lookState.x - camState.x, lookState.z - camState.z);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const rx = dx * cosY - dz * sinY;
    const rz = dx * sinY + dz * cosY;
    const depth = Math.max(0.4, -rz);
    const fov = Math.min(w, h) * 0.95;
    return {
      x: w * 0.5 + (rx / depth) * fov,
      y: h * 0.4 - (dy / depth) * fov,
      s: fov / depth,
      z: depth
    };
  }

  return {
    resize,
    render(tSec: number, pointer: PointerState): void {
      if (!c2d) return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      c2d.fillStyle = "#080B12";
      c2d.fillRect(0, 0, w, h);

      const g1 = c2d.createRadialGradient(
        w * 0.65,
        h * 0.35,
        10,
        w * 0.65,
        h * 0.35,
        Math.max(w, h) * 0.55
      );
      g1.addColorStop(0, "rgba(245, 179, 1, 0.16)");
      g1.addColorStop(1, "transparent");
      c2d.fillStyle = g1;
      c2d.fillRect(0, 0, w, h);

      const g2 = c2d.createRadialGradient(
        w * 0.3,
        h * 0.5,
        10,
        w * 0.3,
        h * 0.5,
        Math.max(w, h) * 0.5
      );
      g2.addColorStop(0, "rgba(37, 99, 235, 0.18)");
      g2.addColorStop(1, "transparent");
      c2d.fillStyle = g2;
      c2d.fillRect(0, 0, w, h);

      const rot = reducedMotion ? 0.3 : tSec * 0.35;
      const pxOff = pointer.x * 0.4;
      const pyOff = pointer.y * 0.3;

      /* Grille sol perspective 3D */
      c2d.strokeStyle = "rgba(56, 189, 248, 0.14)";
      c2d.lineWidth = 1;
      for (let gz = -5; gz <= 5; gz++) {
        const a = project(-6, -1.5, gz, w, h);
        const b = project(6, -1.5, gz, w, h);
        c2d.beginPath();
        c2d.moveTo(a.x, a.y);
        c2d.lineTo(b.x, b.y);
        c2d.stroke();
      }
      for (let gx = -5; gx <= 5; gx++) {
        const c = project(gx, -1.5, -5, w, h);
        const d = project(gx, -1.5, 5, w, h);
        c2d.beginPath();
        c2d.moveTo(c.x, c.y);
        c2d.lineTo(d.x, d.y);
        c2d.stroke();
      }

      for (const pt of pts) {
        const rx = pt.x * Math.cos(rot * 0.35) - pt.z * Math.sin(rot * 0.35);
        const rz = pt.x * Math.sin(rot * 0.35) + pt.z * Math.cos(rot * 0.35);
        const pr = project(rx + pxOff * 0.3, pt.y + pyOff * 0.3, rz, w, h);
        if (pr.z > 0.5 && pr.z < 16) {
          c2d.globalAlpha = Math.max(0.15, Math.min(0.85, 1 - pr.z / 16));
          c2d.fillStyle = pt.c;
          c2d.beginPath();
          c2d.arc(pr.x, pr.y, Math.max(0.8, pt.r * (pr.s / 240)), 0, Math.PI * 2);
          c2d.fill();
        }
      }
      c2d.globalAlpha = 1;

      const cProj = project(pxOff * 0.5, 0.3 + pyOff * 0.5, 0, w, h);
      c2d.strokeStyle = "rgba(147, 197, 253, 0.72)";
      c2d.lineWidth = 3;
      c2d.beginPath();
      c2d.ellipse(
        cProj.x,
        cProj.y,
        cProj.s * 1.25,
        cProj.s * (0.48 + 0.25 * Math.sin(rot)),
        rot * 0.6,
        0,
        Math.PI * 2
      );
      c2d.stroke();

      c2d.fillStyle = "rgba(245, 179, 1, 0.9)";
      c2d.beginPath();
      c2d.arc(cProj.x, cProj.y, Math.max(12, cProj.s * 0.38), 0, Math.PI * 2);
      c2d.fill();

      const sBlue = project(-1.8 + Math.cos(rot) * 0.25, 0.5, -0.5 + Math.sin(rot) * 0.25, w, h);
      const sGold = project(1.8 - Math.cos(rot) * 0.25, -0.1, 0.5 - Math.sin(rot) * 0.25, w, h);
      c2d.strokeStyle = "rgba(59, 130, 246, 0.9)";
      c2d.lineWidth = 2;
      c2d.beginPath();
      c2d.arc(sBlue.x, sBlue.y, Math.max(8, sBlue.s * 0.45), 0, Math.PI * 2);
      c2d.stroke();
      c2d.fillStyle = "rgba(16, 185, 129, 0.85)";
      c2d.beginPath();
      c2d.arc(sGold.x, sGold.y, Math.max(8, sGold.s * 0.42), 0, Math.PI * 2);
      c2d.fill();

      const cap = project(0, 1.5, 0, w, h);
      const cw = Math.max(70, cap.s * 1.4);
      const ch = Math.max(20, cap.s * 0.38);
      c2d.fillStyle = "rgba(15, 23, 42, 0.92)";
      c2d.strokeStyle = "rgba(245, 179, 1, 0.85)";
      c2d.lineWidth = 2;
      c2d.beginPath();
      c2d.roundRect(cap.x - cw / 2, cap.y - ch / 2, cw, ch, ch / 2);
      c2d.fill();
      c2d.stroke();

      for (let pIdx = 0; pIdx < 4; pIdx++) {
        const colH = 0.8 + pIdx * 0.3;
        const pPos = project((pIdx - 1.5) * 0.82, -1.1 + colH / 2, 1.5, w, h);
        const pw = Math.max(12, pPos.s * 0.3);
        const ph = Math.max(22, pPos.s * colH);
        c2d.fillStyle = pIdx < 2 ? "rgba(245, 179, 1, 0.55)" : "rgba(37, 99, 235, 0.52)";
        c2d.strokeStyle = "rgba(255,255,255,0.5)";
        c2d.fillRect(pPos.x - pw / 2, pPos.y - ph / 2, pw, ph);
        c2d.strokeRect(pPos.x - pw / 2, pPos.y - ph / 2, pw, ph);
      }
    }
  };
}

export async function initKeynote3D(opts?: InitKeynoteOptions): Promise<void> {
  const options = opts || {};
  const ov = $("keynoteOverlay");
  const canvas = $<HTMLCanvasElement>("keynoteCanvas");
  const stage = $("knStage");
  if (!ov || !canvas || !stage) return;

  destroyKeynote();
  isDestroyed = false;
  ov.hidden = false;
  ov.classList.add("is-3d");

  const reducedMotion = Boolean(
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const lowEnd = (navigator.hardwareConcurrency || 4) <= 4;

  const camState: Vec3 = { x: 0, y: 1.8, z: 9.5 };
  const lookState: Vec3 = { x: 0, y: -0.35, z: 0 };
  const pointer: PointerState = { x: 0, y: 0 };

  const THREE = await loadThree();
  let driver: KeynoteDriver | null = null;

  if (THREE) {
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: !lowEnd,
        powerPreference: "high-performance"
      });
      renderer.setPixelRatio(lowEnd ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.2;

      scene = new THREE.Scene();
      scene.background = new THREE.Color(0x080b12);
      scene.fog = new THREE.FogExp2(0x080b12, 0.042);

      camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 100);
      camera.position.set(camState.x, camState.y, camState.z);

      scene.add(new THREE.AmbientLight(0xdbeafe, 0.85));
      const goldLight = new THREE.PointLight(0xf5b301, 18, 28);
      goldLight.position.set(3.5, 3.5, 4.5);
      const blueLight = new THREE.PointLight(0x3b82f6, 18, 28);
      blueLight.position.set(-3.5, -1.5, 4.5);
      const rimLight = new THREE.DirectionalLight(0xffffff, 1.4);
      rimLight.position.set(0, 6, 4);
      scene.add(goldLight, blueLight, rimLight);

      /* Grille 3D perspective au sol */
      const grid = new THREE.GridHelper(26, 26, 0x2563eb, 0x1e293b);
      grid.position.y = -1.75;
      if (Array.isArray(grid.material)) {
        grid.material.forEach((m) => {
          m.transparent = true;
          m.opacity = 0.35;
        });
      } else {
        grid.material.transparent = true;
        grid.material.opacity = 0.35;
      }
      scene.add(grid);

      const group = new THREE.Group();
      scene.add(group);

      /* Scène 1 : Anneau verre lumineux + halo wireframe + noyau octaédrique Or */
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: 0x93c5fd,
        emissive: 0x1e3a8a,
        emissiveIntensity: 0.45,
        roughness: 0.15,
        metalness: 0.35,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.78
      });
      const torus = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.17, 24, 64), glassMat);
      torus.position.y = 0.25;
      const haloRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.72, 0.025, 12, 64),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 })
      );
      haloRing.position.y = 0.25;
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.64, 0),
        new THREE.MeshStandardMaterial({
          color: 0xf5b301,
          emissive: 0x78350f,
          emissiveIntensity: 0.4,
          metalness: 0.65,
          roughness: 0.18
        })
      );
      core.position.y = 0.25;
      group.add(torus, haloRing, core);

      /* Scène 2 : Double Univers */
      const schoolSphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.58, 22, 22),
        new THREE.MeshStandardMaterial({
          color: 0x3b82f6,
          emissive: 0x1d4ed8,
          emissiveIntensity: 0.5,
          wireframe: true
        })
      );
      schoolSphere.position.set(-1.95, 0.45, -0.4);
      const lifeSphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.54, 28, 28),
        new THREE.MeshStandardMaterial({
          color: 0x10b981,
          emissive: 0x047857,
          emissiveIntensity: 0.45,
          roughness: 0.22,
          metalness: 0.3
        })
      );
      lifeSphere.position.set(1.95, -0.1, 0.5);
      group.add(schoolSphere, lifeSphere);

      /* Scène 3 : E-Dynamic Spot Island 3D */
      const islandGroup = new THREE.Group();
      islandGroup.position.set(0, 1.55, 0);
      const islandMesh = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.25, 1.4, 14, 28),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.85, roughness: 0.14 })
      );
      islandMesh.rotation.z = Math.PI / 2;
      const islandRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.02, 8, 48),
        new THREE.MeshBasicMaterial({ color: 0xf5b301, transparent: true, opacity: 0.7 })
      );
      islandRim.rotation.x = Math.PI / 2;
      islandGroup.add(islandMesh, islandRim);
      group.add(islandGroup);

      /* Scène 4 : 4 Colonnes Compositions lumineuses */
      const pillars: ThreeNS.Mesh[] = [];
      for (let pi = 0; pi < 4; pi++) {
        const ph = 0.85 + pi * 0.34;
        const pMat = new THREE.MeshPhysicalMaterial({
          color: pi < 2 ? 0xf5b301 : 0x3b82f6,
          emissive: pi < 2 ? 0x92400e : 0x1e3a8a,
          emissiveIntensity: 0.45,
          roughness: 0.2,
          metalness: 0.3,
          transparent: true,
          opacity: 0.85
        });
        const pMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, ph, 0.36), pMat);
        pMesh.position.set((pi - 1.5) * 0.86, -1.25 + ph / 2, 1.55);
        group.add(pMesh);
        pillars.push(pMesh);
      }

      /* Particules lumineuses */
      const pCount = lowEnd ? 90 : 200;
      const pGeo = new THREE.BufferGeometry();
      const pPos = new Float32Array(pCount * 3);
      for (let j = 0; j < pCount * 3; j++) pPos[j] = (Math.random() - 0.5) * 14;
      pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
      const particles = new THREE.Points(
        pGeo,
        new THREE.PointsMaterial({ color: 0xfbbf24, size: 0.055 })
      );
      scene.add(particles);

      console.info("[My EDT Keynote] Moteur WebGL Three.js 3D actif.");

      driver = {
        resize(): void {
          if (!renderer || !camera) return;
          camera.aspect = window.innerWidth / window.innerHeight;
          camera.updateProjectionMatrix();
          renderer.setSize(window.innerWidth, window.innerHeight);
        },
        render(tSec: number, ptr: PointerState): void {
          if (!renderer || !scene || !camera) return;
          if (!reducedMotion) {
            torus.rotation.x += 0.0045;
            torus.rotation.y += 0.007;
            haloRing.rotation.x = Math.PI * 0.35 + Math.sin(tSec * 0.8) * 0.18;
            haloRing.rotation.z += 0.005;
            core.rotation.y -= 0.012;
            core.rotation.x += 0.004;
            schoolSphere.rotation.y += 0.008;
            lifeSphere.position.y = -0.1 + Math.sin(tSec * 1.5) * 0.14;
            islandGroup.position.y = 1.55 + Math.sin(tSec * 1.9) * 0.06;
            islandGroup.rotation.y = Math.sin(tSec * 0.7) * 0.18;
            pillars.forEach((p, idx) => {
              p.position.y =
                -1.25 + (0.85 + idx * 0.34) / 2 + Math.sin(tSec * 1.6 + idx * 0.7) * 0.04;
            });
            particles.rotation.y += 0.0014;
          }
          camera.position.set(camState.x + ptr.x * 0.35, camState.y - ptr.y * 0.25, camState.z);
          camera.lookAt(lookState.x, lookState.y, lookState.z);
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

  if (!driver) {
    console.info("[My EDT Keynote] Moteur 3D Canvas de secours actif.");
    driver = createFallback3DDriver(canvas, camState, lookState, reducedMotion, lowEnd);
  }

  const activeDriver = driver;
  const bars = $("knBars");
  if (bars) {
    bars.style.gridTemplateColumns = "repeat(" + SCENES.length + ", 1fr)";
    bars.innerHTML = SCENES.map(() => "<span><i></i></span>").join("");
  }
  stage.innerHTML =
    "<div class='kn-hud-card'><div class='kn-kicker' id='kn3dKicker'></div><h2 class='kn-title' id='knTitle'></h2><p class='kn-sub' id='kn3dSub'></p><div class='kn-3d-tags' id='kn3dTags'></div></div>";

  let currentIdx = 0;
  let paused = false;

  return new Promise<void>((resolve) => {
    function finish(): void {
      destroyKeynote();
      if (typeof options.onComplete === "function") options.onComplete();
      resolve();
    }

    function scheduleAuto(): void {
      if (autoTimer !== null) {
        clearTimeout(autoTimer);
        autoTimer = null;
      }
      if (paused || reducedMotion) return;
      autoTimer = window.setTimeout(() => {
        if (currentIdx < SCENES.length - 1) goToScene(currentIdx + 1);
        else finish();
      }, SCENE_DURATION_MS);
    }

    function goToScene(index: number): void {
      currentIdx = Math.max(0, Math.min(SCENES.length - 1, index));
      const s = SCENES[currentIdx];
      const durSec = reducedMotion ? 0.01 : 1.45;
      const easeName: EasingName =
        currentIdx === 1 ? "power2InOut" : currentIdx === 2 ? "expoOut" : "power3InOut";

      tweenObj(camState, s.camPos, durSec, easeName);
      tweenObj(lookState, s.lookAt, durSec, easeName);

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

      SoundEngine.setKeynoteScene(currentIdx);
      scheduleAuto();
    }

    const skipBtn = $("knSkip");
    const prevBtn = $("knPrev");
    const nextBtn = $("knNext");
    const pauseBtn = $("knPause");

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
        pauseBtn.textContent = paused ? "▶ Reprendre" : "⏸ Pause";
        scheduleAuto();
      };
    }

    let swipeStartX = 0;
    const onPointerDown = (e: PointerEvent) => {
      swipeStartX = e.clientX;
      if (!paused) SoundEngine.startKeynoteAmbience();
    };
    const onPointerUp = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (target?.closest("button")) return;
      const dx = e.clientX - swipeStartX;
      if (dx < -45 && currentIdx < SCENES.length - 1) goToScene(currentIdx + 1);
      else if (dx > 45 && currentIdx > 0) goToScene(currentIdx - 1);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (reducedMotion) return;
      pointer.x = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      pointer.y = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        SoundEngine.click();
        finish();
      } else if (e.key === "ArrowRight" && currentIdx < SCENES.length - 1) {
        goToScene(currentIdx + 1);
      } else if (e.key === "ArrowLeft" && currentIdx > 0) {
        goToScene(currentIdx - 1);
      } else if (e.key === " ") {
        e.preventDefault();
        pauseBtn?.click();
      }
    };
    const onResize = () => {
      activeDriver.resize();
    };

    ov.addEventListener("pointerdown", onPointerDown, { passive: true });
    ov.addEventListener("pointerup", onPointerUp, { passive: true });
    ov.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize, { passive: true });

    cleanupListeners.push(() => {
      ov.removeEventListener("pointerdown", onPointerDown);
      ov.removeEventListener("pointerup", onPointerUp);
      ov.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
    });

    SoundEngine.startKeynoteAmbience();
    goToScene(0);

    let lastTime = performance.now();
    let slowFrames = 0;
    function animate(now: number): void {
      if (isDestroyed) return;
      rafId = requestAnimationFrame(animate);
      const delta = now - lastTime;
      lastTime = now;
      if (renderer && delta > 24 && renderer.getPixelRatio() > 1) {
        slowFrames++;
        if (slowFrames > 20) renderer.setPixelRatio(1);
      }
      stepTweens(now);
      activeDriver.render(now / 1000, pointer);
    }
    rafId = requestAnimationFrame(animate);
  });
}
