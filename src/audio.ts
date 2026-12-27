import type { Universe } from "./store";

const AUDIO_PREF_KEY = "edt-audio-v1";

interface AudioBus {
  dry: GainNode;
  wet: GainNode;
}

interface KeynoteAmbience {
  drumsBus: GainNode;
  duckGain: GainNode;
  filter: BiquadFilterNode;
  fadeGain: GainNode; // 0.0001 (muet) ↔ 1.0 (plein) — fondu global groovebox
  masterGain: GainNode;
  terminal: AudioNode | null;
}

interface NoteOptions {
  delayMs?: number;
  durationMs?: number;
  freq?: number;
  endFreq?: number;
  modRatio?: number;
  modIndex?: number;
  filterHz?: number;
  gain?: number;
  pan?: number;
  wet?: number;
  output?: AudioNode; // si fourni, la sortie est dirigée vers ce nœud (ex. knFadeGain)
}

interface NoiseBurstOptions {
  delayMs?: number;
  durationMs?: number;
  startHz?: number;
  endHz?: number;
  q?: number;
  gain?: number;
  pan?: number;
  wet?: number;
}

interface BassStep {
  freq: number;
  durSteps: number;
  vel: number;
}

interface StabStep {
  freqs: ReadonlyArray<number>;
  durSec: number;
  vel: number;
}

interface ScenePattern {
  baseCutoffHz: number;
  maxCutoffHz: number;
  kick: ReadonlyArray<number>; // 16 pas, vélocité 0..1
  clap: ReadonlyArray<number>;
  hat: ReadonlyArray<number>;
  hatOpen: ReadonlyArray<boolean>;
  bass: ReadonlyArray<BassStep | null>;
  stab: ReadonlyArray<StabStep | null>;
}

type WebkitWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

const BPM = 112;
const STEP_DUR = 60 / BPM / 4; // ≈ 0.1339 s (double croche à 112 BPM)
const STEPS_PER_BAR = 16;
const SWING_RATIO = 0.12; // +12 % de stepDur sur les pas impairs
const SCHEDULER_INTERVAL_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.09;

let ctx: AudioContext | null = null;
let bus: AudioBus | null = null;
let knAmbience: KeynoteAmbience | null = null;
let sharedNoiseBuffer: AudioBuffer | null = null;

let enabled = true;
let unlocked = false;
let knPaused = false;
let currentSceneIdx: number | null = null;
let sequencerTimer: number | null = null;
let sequencerScene: number | null = null;
let nextStepIndex = 0;
let nextStepTime = 0;
let lastProgress = -1;
let lastTransitionTime = 0; // cooldown whoosh (~150 ms)

try {
  const saved = localStorage.getItem(AUDIO_PREF_KEY);
  if (saved === "0" || saved === "false") enabled = false;
} catch {
  // Stockage indisponible
}

function safeDisconnect(node: AudioNode | null): void {
  if (!node) return;
  try {
    node.disconnect();
  } catch {
    // Déjà déconnecté ou inactif
  }
}

function generateSharedNoiseBuffer(c: AudioContext): AudioBuffer {
  const durationSec = 2;
  const len = Math.floor(c.sampleRate * durationSec);
  const buffer = c.createBuffer(1, len, c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function buildMasterBus(c: AudioContext): AudioBus {
  const master = c.createGain();
  master.gain.value = 0.85;

  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.knee.value = 18;
  comp.ratio.value = 3.5;
  comp.attack.value = 0.004;
  comp.release.value = 0.14;

  const dry = c.createGain();
  dry.gain.value = 1.0;

  const wetSend = c.createGain();
  wetSend.gain.value = 0.25;

  const delay = c.createDelay(0.2);
  delay.delayTime.value = 0.028;

  const fb = c.createGain();
  fb.gain.value = 0.26;

  const wetFilter = c.createBiquadFilter();
  wetFilter.type = "lowpass";
  wetFilter.frequency.value = 1750;

  dry.connect(master);
  wetSend.connect(delay);
  delay.connect(wetFilter);
  wetFilter.connect(fb);
  fb.connect(delay);
  wetFilter.connect(master);

  master.connect(comp);
  comp.connect(c.destination);

  return { dry, wet: wetSend };
}

function ensureContext(): AudioContext | null {
  try {
    const AudioCtx = window.AudioContext || (window as WebkitWindow).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      ctx = new AudioCtx();
      bus = buildMasterBus(ctx);
      sharedNoiseBuffer = generateSharedNoiseBuffer(ctx);
    }
    if (ctx.state === "suspended") {
      ctx
        .resume()
        .then(() => {
          unlocked = true;
        })
        .catch(() => {});
    } else if (ctx.state === "running") {
      unlocked = true;
    }
    return ctx;
  } catch {
    return null;
  }
}

function attachUnlockListeners(): void {
  const events: Array<keyof WindowEventMap> = ["pointerdown", "touchstart", "keydown"];
  function onFirstGesture(): void {
    const c = ensureContext();
    if (c && c.state === "running") {
      unlocked = true;
      events.forEach((ev) => {
        window.removeEventListener(ev, onFirstGesture, true);
      });
    }
  }
  events.forEach((ev) => {
    window.addEventListener(ev, onFirstGesture, { capture: true, passive: true });
  });
}
attachUnlockListeners();

function activeUniverse(): Universe {
  return document.documentElement.dataset.universe === "life" ? "life" : "school";
}

function connectOut(c: AudioContext, node: AudioNode, panVal: number, wetAmt: number, output?: AudioNode): AudioNode | null {
  const dest: AudioNode | null = output ?? (bus ? bus.dry : null);
  if (!dest) return null;
  let target: AudioNode = node;
  let panner: StereoPannerNode | null = null;
  let send: GainNode | null = null;
  if (typeof panVal === "number" && panVal !== 0 && typeof c.createStereoPanner === "function") {
    panner = c.createStereoPanner();
    panner.pan.value = Math.max(-0.85, Math.min(0.85, panVal));
    node.connect(panner);
    target = panner;
  }
  target.connect(dest);
  if (wetAmt > 0 && bus) {
    send = c.createGain();
    send.gain.value = wetAmt;
    target.connect(send);
    send.connect(bus.wet);
  }
  return panner ?? send ?? target;
}

/* Synthèse FM cristalline (type cloche douce / Rhodes pour l'Univers Scolaire) */
function playFMNote(opts: NoteOptions): void {
  if (!enabled) return;
  const c = ensureContext();
  if (!c || c.state !== "running" || !bus) return;
  try {
    const now = c.currentTime + (opts.delayMs || 0) / 1000;
    const durSec = Math.max(0.04, (opts.durationMs || 140) / 1000);
    const freq = opts.freq || 523.25;
    const stopTime = now + durSec + 0.02;

    const carrier = c.createOscillator();
    const mod = c.createOscillator();
    const modGain = c.createGain();
    const filter = c.createBiquadFilter();
    const env = c.createGain();

    carrier.type = "sine";
    carrier.frequency.setValueAtTime(freq, now);
    if (opts.endFreq) {
      carrier.frequency.cancelScheduledValues(now);
      carrier.frequency.setValueAtTime(Math.max(0.0001, carrier.frequency.value), now);
      carrier.frequency.exponentialRampToValueAtTime(Math.max(50, opts.endFreq), now + durSec);
    }

    mod.type = "sine";
    mod.frequency.setValueAtTime(freq * (opts.modRatio || 2), now);

    const modDepth = freq * (opts.modIndex || 0.75);
    modGain.gain.setValueAtTime(modDepth, now);
    modGain.gain.cancelScheduledValues(now);
    modGain.gain.setValueAtTime(Math.max(0.0001, modGain.gain.value), now);
    modGain.gain.exponentialRampToValueAtTime(0.01, now + Math.min(durSec * 0.6, 0.09));

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(opts.filterHz || 3000, now);
    filter.frequency.cancelScheduledValues(now);
    filter.frequency.setValueAtTime(Math.max(0.0001, filter.frequency.value), now);
    filter.frequency.exponentialRampToValueAtTime(1100, now + durSec);

    const peak = Math.min(0.14, opts.gain || 0.075);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(filter);
    filter.connect(env);
    const terminal = connectOut(c, env, opts.pan || 0, opts.wet !== undefined ? opts.wet : 0.35, opts.output);

    mod.onended = () => {
      safeDisconnect(mod);
      safeDisconnect(modGain);
    };
    carrier.onended = () => {
      safeDisconnect(carrier);
      safeDisconnect(filter);
      safeDisconnect(env);
      safeDisconnect(terminal);
    };

    mod.start(now);
    carrier.start(now);
    mod.stop(stopTime);
    carrier.stop(stopTime);
  } catch {
    // Ignore les erreurs audio transitoires
  }
}

function playNoiseBurst(opts: NoiseBurstOptions): void {
  if (!enabled) return;
  const c = ensureContext();
  if (!c || c.state !== "running" || !bus) return;
  if (!sharedNoiseBuffer) {
    sharedNoiseBuffer = generateSharedNoiseBuffer(c);
  }
  const buf = sharedNoiseBuffer;
  if (!buf) return;
  try {
    const now = c.currentTime + (opts.delayMs || 0) / 1000;
    const durSec = Math.max(0.01, (opts.durationMs || 140) / 1000);
    const offset = Math.random() * Math.max(0, buf.duration - durSec);

    const src = c.createBufferSource();
    src.buffer = buf;

    const filter = c.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = opts.q || 2.4;
    filter.frequency.setValueAtTime(opts.startHz || 500, now);
    if (opts.endHz) {
      filter.frequency.cancelScheduledValues(now);
      filter.frequency.setValueAtTime(Math.max(0.0001, filter.frequency.value), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, opts.endHz), now + durSec);
    }

    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(
      Math.min(0.04, opts.gain || 0.04),
      now + Math.min(0.03, durSec * 0.3)
    );
    env.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

    src.connect(filter);
    filter.connect(env);
    const terminal = connectOut(c, env, opts.pan || 0, opts.wet !== undefined ? opts.wet : 0.25);

    const stopTime = now + durSec;
    src.onended = () => {
      safeDisconnect(src);
      safeDisconnect(filter);
      safeDisconnect(env);
      safeDisconnect(terminal);
    };
    src.start(now, offset);
    src.stop(stopTime);
  } catch {
    // Ignore les erreurs audio transitoires
  }
}

/* Micro-transition whoosh (1200 Hz → 400 Hz sur le bruit blanc partagé, gain ≤ 0.04) */
function playKeynoteWhoosh(): void {
  if (!enabled) return;
  const c = ensureContext();
  if (!c || c.state !== "running" || !bus || !sharedNoiseBuffer) return;
  const buf = sharedNoiseBuffer;
  const output = knAmbience ? knAmbience.fadeGain : undefined;
  try {
    const now = c.currentTime;
    const durSec = 0.4;
    const offset = Math.random() * Math.max(0, buf.duration - durSec);

    const src = c.createBufferSource();
    src.buffer = buf;

    const filter = c.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 1.5;
    filter.frequency.setValueAtTime(1200, now);
    filter.frequency.cancelScheduledValues(now);
    filter.frequency.setValueAtTime(Math.max(0.0001, filter.frequency.value), now);
    filter.frequency.exponentialRampToValueAtTime(400, now + durSec);

    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.04, now + 0.05);
    env.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

    src.connect(filter);
    filter.connect(env);
    const terminal = connectOut(c, env, 0, output ? 0 : 0.3, output);

    const stopTime = now + durSec;
    src.onended = () => {
      safeDisconnect(src);
      safeDisconnect(filter);
      safeDisconnect(env);
      safeDisconnect(terminal);
    };
    src.start(now, offset);
    src.stop(stopTime);

    // Courte harmonique FM ascendante en réponse au whoosh
    playFMNote({
      freq: 523.25,
      endFreq: 783.99,
      durationMs: 180,
      gain: 0.03,
      modRatio: 2,
      modIndex: 0.5,
      filterHz: 3000,
      pan: 0.1,
      wet: output ? 0 : 0.2,
      output
    });
  } catch {
    // Ignore les erreurs audio transitoires
  }
}

/* Modélisation organique bois / marimba (Univers Libre & Habitudes) */
function playMarimbaNote(opts: NoteOptions): void {
  if (!enabled) return;
  const c = ensureContext();
  if (!c || c.state !== "running" || !bus) return;
  try {
    const now = c.currentTime + (opts.delayMs || 0) / 1000;
    const durSec = Math.max(0.04, (opts.durationMs || 120) / 1000);
    const freq = opts.freq || 392;
    const stopTime = now + durSec + 0.02;

    [-3, 3].forEach((cents, idx) => {
      const osc = c.createOscillator();
      const filter = c.createBiquadFilter();
      const env = c.createGain();

      osc.type = idx === 0 ? "triangle" : "sine";
      osc.detune.setValueAtTime(cents, now);
      osc.frequency.setValueAtTime(freq * 1.45, now);
      osc.frequency.cancelScheduledValues(now);
      osc.frequency.setValueAtTime(Math.max(0.0001, osc.frequency.value), now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(50, opts.endFreq || freq), now + 0.014);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(opts.filterHz || 1900, now);
      filter.frequency.cancelScheduledValues(now);
      filter.frequency.setValueAtTime(Math.max(0.0001, filter.frequency.value), now);
      filter.frequency.exponentialRampToValueAtTime(680, now + durSec);

      const peak = Math.min(0.12, (opts.gain || 0.08) * (idx === 0 ? 0.65 : 0.45));
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

      osc.connect(filter);
      filter.connect(env);
      const terminal = connectOut(c, env, opts.pan || 0, opts.wet !== undefined ? opts.wet : 0.28, opts.output);

      osc.onended = () => {
        safeDisconnect(osc);
        safeDisconnect(filter);
        safeDisconnect(env);
        safeDisconnect(terminal);
      };

      osc.start(now);
      osc.stop(stopTime);
    });

    playNoiseBurst({
      delayMs: opts.delayMs || 0,
      durationMs: 12,
      startHz: 1100,
      endHz: 600,
      q: 1.8,
      gain: (opts.gain || 0.08) * 0.28,
      pan: opts.pan || 0,
      wet: 0.1
    });
  } catch {
    // Ignore les erreurs audio transitoires
  }
}

function playNoteForUniverse(u: Universe, opts: NoteOptions): void {
  if (u === "life") playMarimbaNote(opts);
  else playFMNote(opts);
}

/* ---------- Mini Groovebox procédurale 112 BPM (5 scènes) ---------- */

function b(freq: number, durSteps: number, vel: number): BassStep {
  return { freq, durSteps, vel };
}

function st(freqs: ReadonlyArray<number>, durSec: number, vel: number): StabStep {
  return { freqs, durSec, vel };
}

const C_MAJ9: ReadonlyArray<number> = [261.63, 329.63, 392.0, 587.33];
const E_MIN9: ReadonlyArray<number> = [329.63, 392.0, 493.88, 739.99];
const B_SUS4: ReadonlyArray<number> = [246.94, 329.63, 369.99, 493.88];
const A_MIN9: ReadonlyArray<number> = [220.0, 261.63, 329.63, 493.88];
const F_MAJ7: ReadonlyArray<number> = [174.61, 220.0, 261.63, 329.63];
const D_MIN7: ReadonlyArray<number> = [293.66, 349.23, 440.0, 523.25];
const E_MIN7: ReadonlyArray<number> = [329.63, 392.0, 493.88, 587.33];
const G_6: ReadonlyArray<number> = [196.0, 246.94, 293.66, 329.63];

const SCENE_PATTERNS: ReadonlyArray<ScenePattern> = [
  // Scène 0 — Noyau BSC : Intro pulse (kick doux filtré + hats discrets + basse C2 + stabs Cadd9 aérés)
  {
    baseCutoffHz: 950,
    maxCutoffHz: 2400,
    kick:    [0.62, 0,    0,    0,    0,    0,    0,    0,    0.52, 0,    0,    0,    0,    0,    0,    0],
    clap:    [0,    0,    0,    0,    0,    0,    0,    0,    0,    0,    0,    0,    0.35, 0,    0,    0],
    hat:     [0,    0,    0.35, 0,    0,    0,    0.32, 0,    0,    0,    0.38, 0,    0,    0,    0.42, 0],
    hatOpen: [false,false,false,false,false,false,false,false,false,false,false,false,false,false,true, false],
    bass: [
      b(65.41, 2.2, 0.72), null, null, null,
      null, null, b(65.41, 1.5, 0.56), null,
      null, null, b(65.41, 1.8, 0.62), null,
      null, null, null, null
    ],
    stab: [
      st(C_MAJ9, 0.28, 0.68), null, null, null,
      null, null, null, null,
      null, null, st(C_MAJ9, 0.22, 0.52), null,
      null, null, null, null
    ]
  },
  // Scène 1 — Univers 1 · Scolaire : Drive (4-on-the-floor, clap 4/12, hats syncopés, basse E2/B1)
  {
    baseCutoffHz: 1450,
    maxCutoffHz: 4200,
    kick:    [0.95, 0,    0,    0,    0.9,  0,    0,    0,    0.95, 0,    0,    0,    0.9,  0,    0,    0],
    clap:    [0,    0,    0,    0,    0.85, 0,    0,    0,    0,    0,    0,    0,    0.88, 0,    0,    0],
    hat:     [0.45, 0,    0.72, 0.35, 0.42, 0,    0.75, 0,    0.45, 0,    0.72, 0.38, 0.4,  0,    0.82, 0.32],
    hatOpen: [false,false,false,false,false,false,false,false,false,false,false,false,false,false,true, false],
    bass: [
      null, null, b(82.41, 1.4, 0.85), null,
      null, null, b(82.41, 1.2, 0.78), null,
      null, null, b(61.74, 1.4, 0.86), null,
      null, null, b(61.74, 1.2, 0.76), null
    ],
    stab: [
      null, null, st(E_MIN9, 0.2, 0.78), null,
      null, null, null, null,
      null, null, st(B_SUS4, 0.2, 0.74), null,
      null, null, st(E_MIN9, 0.18, 0.62), null
    ]
  },
  // Scène 2 — Univers 2 · Libre & Habitudes : Warm House Bounce (kick syncopé, A1/F2, stabs Am9/Fmaj7)
  {
    baseCutoffHz: 1350,
    maxCutoffHz: 3800,
    kick:    [0.92, 0,    0,    0.6,  0,    0,    0,    0,    0.9,  0,    0,    0,    0.88, 0,    0.42, 0],
    clap:    [0,    0,    0,    0,    0.82, 0,    0,    0,    0,    0,    0,    0,    0.86, 0,    0,    0],
    hat:     [0.35, 0,    0.76, 0,    0.32, 0,    0.78, 0,    0.36, 0,    0.76, 0,    0.32, 0,    0.84, 0.3],
    hatOpen: [false,false,true, false,false,false,true, false,false,false,true, false,false,false,true, false],
    bass: [
      b(55.0, 1.6, 0.82), null, null, b(55.0, 1.1, 0.68),
      null, null, b(55.0, 1.4, 0.78), null,
      b(87.31, 1.6, 0.86), null, null, null,
      null, null, b(87.31, 1.3, 0.74), null
    ],
    stab: [
      st(A_MIN9, 0.26, 0.76), null, null, null,
      null, null, st(A_MIN9, 0.2, 0.58), null,
      st(F_MAJ7, 0.28, 0.78), null, null, null,
      null, null, st(F_MAJ7, 0.2, 0.56), null
    ]
  },
  // Scène 3 — Analytics & Notes : Momentum (hats doubles croches, basse/stabs ascendants C2→D2→E2→G2)
  {
    baseCutoffHz: 1750,
    maxCutoffHz: 5200,
    kick:    [0.98, 0,    0,    0,    0.94, 0,    0,    0,    0.98, 0,    0,    0,    0.95, 0,    0,    0],
    clap:    [0,    0,    0,    0,    0.9,  0,    0,    0,    0,    0,    0,    0,    0.92, 0,    0,    0.36],
    hat:     [0.52, 0.3,  0.76, 0.34, 0.5,  0.32, 0.84, 0.34, 0.54, 0.32, 0.78, 0.36, 0.52, 0.34, 0.88, 0.4],
    hatOpen: [false,false,false,false,false,false,true, false,false,false,false,false,false,false,true, false],
    bass: [
      null, null, b(65.41, 1.4, 0.86), null,
      null, null, b(73.42, 1.4, 0.88), null,
      null, null, b(82.41, 1.4, 0.9),  null,
      null, null, b(98.0,  1.4, 0.92), null
    ],
    stab: [
      st(C_MAJ9, 0.2, 0.72), null, null, null,
      st(D_MIN7, 0.2, 0.76), null, null, null,
      st(E_MIN7, 0.2, 0.8),  null, null, null,
      st(G_6,    0.24, 0.86), null, null, null
    ]
  },
  // Scène 4 — Vision v3.0 : Finale / Drop (beat complet, clap, open hats accentués, Cadd9/G6 lumineux)
  {
    baseCutoffHz: 2200,
    maxCutoffHz: 6800,
    kick:    [1.0,  0,    0,    0,    0.96, 0,    0,    0,    1.0,  0,    0,    0,    0.96, 0,    0.48, 0],
    clap:    [0,    0,    0,    0,    0.96, 0,    0,    0,    0,    0,    0,    0,    1.0,  0,    0,    0],
    hat:     [0.58, 0.35, 0.88, 0.38, 0.55, 0.34, 0.92, 0.38, 0.6,  0.36, 0.9,  0.4,  0.56, 0.36, 0.96, 0.44],
    hatOpen: [false,false,true, false,false,false,true, false,false,false,true, false,false,false,true, false],
    bass: [
      b(65.41, 1.5, 0.95), null, b(65.41, 1.2, 0.78), null,
      null, null, b(98.0, 1.3, 0.88), null,
      b(65.41, 1.5, 0.95), null, b(82.41, 1.2, 0.82), null,
      null, null, b(98.0, 1.3, 0.9), null
    ],
    stab: [
      st(C_MAJ9, 0.3, 0.92), null, null, null,
      null, null, st(C_MAJ9, 0.2, 0.68), null,
      st(G_6,    0.3, 0.92), null, null, null,
      null, null, st(C_MAJ9, 0.22, 0.78), null
    ]
  }
];

function applySidechainDuck(duckGain: GainNode, time: number, vel: number): void {
  const depth = Math.max(0.32, 1.0 - 0.58 * vel);
  duckGain.gain.cancelScheduledValues(time);
  duckGain.gain.setValueAtTime(1.0, time);
  duckGain.gain.linearRampToValueAtTime(depth, time + 0.008);
  duckGain.gain.exponentialRampToValueAtTime(1.0, time + 0.24);
}

/* Voix 1 : Kick — sinus 150 Hz → 46 Hz (~0.06 s), decay court ~0.19 s, micro-clic d'attaque (gain ≤ 0.38) */
function playKick(c: AudioContext, kn: KeynoteAmbience, time: number, vel: number): void {
  try {
    const peak = Math.min(0.38, 0.34 * vel);

    const osc = c.createOscillator();
    const env = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(150, time);
    osc.frequency.exponentialRampToValueAtTime(46, time + 0.06);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.19);

    osc.connect(env);
    env.connect(kn.drumsBus);

    osc.onended = () => {
      safeDisconnect(osc);
      safeDisconnect(env);
    };
    osc.start(time);
    osc.stop(time + 0.21);

    // Micro-clic d'attaque pour la définition sur haut-parleurs mobiles
    const click = c.createOscillator();
    const clickEnv = c.createGain();
    click.type = "triangle";
    click.frequency.setValueAtTime(920, time);
    click.frequency.exponentialRampToValueAtTime(180, time + 0.012);

    clickEnv.gain.setValueAtTime(0.0001, time);
    clickEnv.gain.linearRampToValueAtTime(Math.min(0.1, 0.08 * vel), time + 0.0015);
    clickEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.014);

    click.connect(clickEnv);
    clickEnv.connect(kn.drumsBus);

    click.onended = () => {
      safeDisconnect(click);
      safeDisconnect(clickEnv);
    };
    click.start(time);
    click.stop(time + 0.018);

    // Sidechain ducking sur le bus basse + chord stabs
    applySidechainDuck(kn.duckGain, time, vel);
  } catch {
    // Ignore les erreurs audio transitoires
  }
}

/* Voix 2 : Clap / Snare — bruit blanc partagé bandpass (~1800 Hz, Q=1.4), double frappe 0 ms + 14 ms (gain ≤ 0.14) */
function playClap(c: AudioContext, kn: KeynoteAmbience, time: number, vel: number): void {
  const buf = sharedNoiseBuffer;
  if (!buf) return;
  try {
    const offsets: ReadonlyArray<{ dt: number; dur: number; scale: number }> = [
      { dt: 0, dur: 0.05, scale: 0.72 },
      { dt: 0.014, dur: 0.12, scale: 1.0 }
    ];
    offsets.forEach((hit) => {
      const t = time + hit.dt;
      const offset = Math.random() * Math.max(0, buf.duration - hit.dur);
      const src = c.createBufferSource();
      src.buffer = buf;

      const filter = c.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1800, t);
      filter.Q.value = 1.4;

      const env = c.createGain();
      const peak = Math.min(0.14, 0.13 * vel * hit.scale);
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(peak, t + 0.002);
      env.gain.exponentialRampToValueAtTime(0.0001, t + hit.dur);

      src.connect(filter);
      filter.connect(env);
      env.connect(kn.drumsBus);

      src.onended = () => {
        safeDisconnect(src);
        safeDisconnect(filter);
        safeDisconnect(env);
      };
      src.start(t, offset);
      src.stop(t + hit.dur + 0.01);
    });
  } catch {
    // Ignore les erreurs audio transitoires
  }
}

/* Voix 3 : Hi-Hat fermé / ouvert — bruit blanc partagé highpass (~7800 Hz), 0.035 s / 0.11 s (gain ≤ 0.095) */
function playHat(c: AudioContext, kn: KeynoteAmbience, time: number, vel: number, open: boolean): void {
  const buf = sharedNoiseBuffer;
  if (!buf) return;
  try {
    const durSec = open ? 0.11 : 0.035;
    const offset = Math.random() * Math.max(0, buf.duration - durSec);
    const src = c.createBufferSource();
    src.buffer = buf;

    const filter = c.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(7800, time);

    const env = c.createGain();
    const peak = Math.min(0.095, 0.09 * vel);
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.0018);
    env.gain.exponentialRampToValueAtTime(0.0001, time + durSec);

    src.connect(filter);
    filter.connect(env);
    env.connect(kn.drumsBus);

    src.onended = () => {
      safeDisconnect(src);
      safeDisconnect(filter);
      safeDisconnect(env);
    };
    src.start(time, offset);
    src.stop(time + durSec + 0.01);
  } catch {
    // Ignore les erreurs audio transitoires
  }
}

/* Voix 4 : Basse rythmée — sawtooth + triangle filtrés lowpass serré (~380 Hz) avec sidechain (gain ≤ 0.24) */
function playBass(c: AudioContext, kn: KeynoteAmbience, time: number, freq: number, durSec: number, vel: number): void {
  try {
    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 2.2;
    filter.frequency.setValueAtTime(540, time);
    filter.frequency.exponentialRampToValueAtTime(220, time + Math.min(durSec, 0.18));

    const env = c.createGain();
    const peak = Math.min(0.24, 0.22 * vel);
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, time + durSec);

    const oscA = c.createOscillator();
    const oscB = c.createOscillator();
    const mixA = c.createGain();
    const mixB = c.createGain();

    oscA.type = "sawtooth";
    oscB.type = "triangle";
    oscA.frequency.setValueAtTime(freq, time);
    oscB.frequency.setValueAtTime(freq, time);
    mixA.gain.value = 0.65;
    mixB.gain.value = 0.45;

    oscA.connect(mixA);
    oscB.connect(mixB);
    mixA.connect(filter);
    mixB.connect(filter);
    filter.connect(env);
    env.connect(kn.duckGain);

    let remaining = 2;
    const onVoiceEnd = (): void => {
      remaining -= 1;
      if (remaining > 0) return;
      safeDisconnect(oscA);
      safeDisconnect(oscB);
      safeDisconnect(mixA);
      safeDisconnect(mixB);
      safeDisconnect(filter);
      safeDisconnect(env);
    };
    oscA.onended = onVoiceEnd;
    oscB.onended = onVoiceEnd;

    const stopTime = time + durSec + 0.015;
    oscA.start(time);
    oscB.start(time);
    oscA.stop(stopTime);
    oscB.stop(stopTime);
  } catch {
    // Ignore les erreurs audio transitoires
  }
}

/* Voix 5 : Chord Stabs modernes — accords brefs (0.18–0.30 s), 2 oscillateurs détunés, lowpass snappy (gain ≤ 0.14) */
function playStab(
  c: AudioContext,
  kn: KeynoteAmbience,
  time: number,
  freqs: ReadonlyArray<number>,
  durSec: number,
  vel: number
): void {
  if (freqs.length === 0) return;
  try {
    const safeDur = Math.max(0.18, Math.min(0.3, durSec));
    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(2400, time);
    filter.frequency.exponentialRampToValueAtTime(520, time + safeDur * 0.85);

    const env = c.createGain();
    const peak = Math.min(0.14, 0.13 * vel);
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, time + safeDur);

    filter.connect(env);
    env.connect(kn.duckGain);

    const perVoiceScale = 1 / (freqs.length * 2);
    const oscs: OscillatorNode[] = [];
    const gains: GainNode[] = [];
    let remaining = freqs.length * 2;
    const stopTime = time + safeDur + 0.015;

    const cleanup = (): void => {
      remaining -= 1;
      if (remaining > 0) return;
      oscs.forEach((o) => safeDisconnect(o));
      gains.forEach((g) => safeDisconnect(g));
      safeDisconnect(filter);
      safeDisconnect(env);
    };

    freqs.forEach((freq) => {
      [-6, 6].forEach((cents, idx) => {
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = idx === 0 ? "sawtooth" : "triangle";
        osc.frequency.setValueAtTime(freq, time);
        osc.detune.setValueAtTime(cents, time);
        g.gain.value = perVoiceScale;

        osc.connect(g);
        g.connect(filter);
        osc.onended = cleanup;

        oscs.push(osc);
        gains.push(g);
        osc.start(time);
        osc.stop(stopTime);
      });
    });
  } catch {
    // Ignore les erreurs audio transitoires
  }
}

function scheduleGrooveStep(c: AudioContext, kn: KeynoteAmbience, sceneIdx: number, step: number, time: number): void {
  const pattern = SCENE_PATTERNS[sceneIdx] || SCENE_PATTERNS[0];
  const kickVel = pattern.kick[step] || 0;
  const clapVel = pattern.clap[step] || 0;
  const hatVel = pattern.hat[step] || 0;
  const hatOpen = Boolean(pattern.hatOpen[step]);
  const bassStep = pattern.bass[step];
  const stabStep = pattern.stab[step];

  if (kickVel > 0) playKick(c, kn, time, kickVel);
  if (clapVel > 0) playClap(c, kn, time, clapVel);
  if (hatVel > 0) playHat(c, kn, time, hatVel, hatOpen);
  if (bassStep) playBass(c, kn, time, bassStep.freq, Math.max(0.11, bassStep.durSteps * STEP_DUR), bassStep.vel);
  if (stabStep) playStab(c, kn, time, stabStep.freqs, stabStep.durSec, stabStep.vel);
}

function stopKeynoteSequencer(): void {
  if (sequencerTimer !== null) {
    clearTimeout(sequencerTimer);
    sequencerTimer = null;
  }
  sequencerScene = null;
}

function schedulerTick(): void {
  if (!ctx || ctx.state !== "running" || !enabled || knPaused || !knAmbience) return;
  if (currentSceneIdx === null || sequencerScene !== currentSceneIdx) return;

  const c = ctx;
  const kn = knAmbience;

  // Sécurité anti-rafale (ex. retour d'onglet en arrière-plan)
  if (nextStepTime < c.currentTime - 0.1) {
    nextStepTime = c.currentTime + 0.02;
  }

  while (nextStepTime < c.currentTime + SCHEDULE_AHEAD_SEC) {
    const swingOffset = nextStepIndex % 2 === 1 ? STEP_DUR * SWING_RATIO : 0;
    scheduleGrooveStep(c, kn, sequencerScene, nextStepIndex, nextStepTime + swingOffset);
    nextStepTime += STEP_DUR;
    nextStepIndex = (nextStepIndex + 1) % STEPS_PER_BAR;
  }

  sequencerTimer = window.setTimeout(schedulerTick, SCHEDULER_INTERVAL_MS);
}

function startKeynoteSequencer(sceneIdx: number, resetPhase: boolean): void {
  stopKeynoteSequencer();
  if (!ctx || !knAmbience || knPaused || !enabled) return;
  sequencerScene = sceneIdx;
  if (resetPhase || nextStepTime < ctx.currentTime - 0.05) {
    nextStepIndex = 0;
    nextStepTime = ctx.currentTime + 0.025;
  }
  schedulerTick();
}

function stopKeynoteAmbienceInternal(fadeSec?: number): void {
  stopKeynoteSequencer();
  knPaused = false;
  if (!knAmbience || !ctx) return;
  const ref = knAmbience;
  const c = ctx;
  knAmbience = null;
  try {
    const now = c.currentTime;
    const outSec = Math.max(0.12, fadeSec || 0.45);

    ref.fadeGain.gain.cancelScheduledValues(now);
    ref.fadeGain.gain.setValueAtTime(Math.max(0.0001, ref.fadeGain.gain.value), now);
    ref.fadeGain.gain.exponentialRampToValueAtTime(0.0001, now + outSec);

    const cleanup = (): void => {
      safeDisconnect(ref.drumsBus);
      safeDisconnect(ref.duckGain);
      safeDisconnect(ref.filter);
      safeDisconnect(ref.fadeGain);
      safeDisconnect(ref.masterGain);
      safeDisconnect(ref.terminal);
    };
    window.setTimeout(cleanup, Math.ceil((outSec + 0.25) * 1000));
  } catch {
    // Ignore les erreurs d'arrêt
  }
}

export const SoundEngine = {
  isEnabled(): boolean {
    return enabled;
  },

  isUnlocked(): boolean {
    return unlocked;
  },

  setEnabled(val: boolean): void {
    enabled = Boolean(val);
    try {
      localStorage.setItem(AUDIO_PREF_KEY, enabled ? "1" : "0");
    } catch {
      // Stockage indisponible
    }
    if (enabled) {
      ensureContext();
      this.click();
    } else {
      stopKeynoteAmbienceInternal(0.2);
    }
  },

  toggle(): boolean {
    this.setEnabled(!enabled);
    return enabled;
  },

  click(uni?: Universe): void {
    const u = uni || activeUniverse();
    const cents = Math.random() * 40 - 20;
    const ratio = Math.pow(2, cents / 1200);
    const vel = 0.9 + Math.random() * 0.2;
    if (u === "life") {
      playMarimbaNote({ freq: 440 * ratio, durationMs: 55, gain: 0.065 * vel, filterHz: 1400, wet: 0.12 });
    } else {
      playFMNote({
        freq: 659.25 * ratio,
        durationMs: 52,
        modRatio: 3,
        modIndex: 0.45,
        gain: 0.055 * vel,
        filterHz: 2300,
        wet: 0.14
      });
    }
  },

  island(open: boolean, uni?: Universe): void {
    const u = uni || activeUniverse();
    const notes: [number, number] = open
      ? u === "life"
        ? [392.0, 587.33]
        : [523.25, 783.99]
      : u === "life"
        ? [587.33, 392.0]
        : [783.99, 523.25];
    playNoteForUniverse(u, { freq: notes[0], durationMs: 65, delayMs: 0, gain: 0.065, wet: 0.25 });
    playNoteForUniverse(u, {
      freq: notes[1],
      durationMs: 115,
      delayMs: 48,
      gain: 0.07,
      modIndex: 0.6,
      wet: 0.42
    });
  },

  switchUniverse(targetUniverse: Universe): void {
    const toLife = targetUniverse === "life";
    playNoiseBurst({
      durationMs: 190,
      startHz: toLife ? 340 : 620,
      endHz: toLife ? 1400 : 2100,
      q: 2.2,
      gain: 0.055,
      wet: 0.4
    });
    playFMNote({
      freq: 110,
      endFreq: 58,
      durationMs: 130,
      modRatio: 1,
      modIndex: 0.15,
      gain: 0.08,
      filterHz: 400,
      wet: 0.1
    });

    const chord = toLife ? [349.23, 440.0, 523.25, 659.25] : [440.0, 554.37, 659.25, 880.0];
    const pans = [-0.45, -0.15, 0.15, 0.45];
    chord.forEach((f, i) => {
      playNoteForUniverse(targetUniverse, {
        freq: f,
        durationMs: 210 + i * 25,
        delayMs: 55 + i * 48,
        gain: 0.08,
        modIndex: 0.7,
        pan: pans[i],
        wet: 0.5
      });
    });
  },

  success(uni?: Universe): void {
    const u = uni || activeUniverse();
    const notes = u === "life" ? [392.0, 493.88, 587.33, 880.0] : [523.25, 659.25, 783.99, 1174.66];
    const pans = [-0.35, -0.1, 0.15, 0.4];
    notes.forEach((f, i) => {
      playNoteForUniverse(u, {
        freq: f,
        durationMs: i === notes.length - 1 ? 240 : 120,
        delayMs: i * 58,
        gain: i === notes.length - 1 ? 0.09 : 0.075,
        modRatio: 2,
        modIndex: 0.65,
        pan: pans[i],
        wet: 0.48
      });
    });
  },

  alert(): void {
    playFMNote({
      freq: 587.33,
      durationMs: 180,
      delayMs: 0,
      modRatio: 2,
      modIndex: 0.55,
      gain: 0.08,
      pan: -0.2,
      wet: 0.5
    });
    playFMNote({
      freq: 880.0,
      durationMs: 250,
      delayMs: 145,
      modRatio: 2,
      modIndex: 0.45,
      gain: 0.085,
      pan: 0.2,
      wet: 0.55
    });
  },

  startKeynoteAmbience(): void {
    if (!enabled) return;
    const c = ensureContext();
    if (!c || c.state !== "running" || !bus) return;
    stopKeynoteAmbienceInternal(0.12);
    knPaused = false;
    lastProgress = -1;

    try {
      const now = c.currentTime;
      const startScene = Math.max(0, Math.min(SCENE_PATTERNS.length - 1, currentSceneIdx ?? 0));
      currentSceneIdx = startScene;
      const pattern = SCENE_PATTERNS[startScene];

      const drumsBus = c.createGain();
      drumsBus.gain.value = 1.0;

      const duckGain = c.createGain();
      duckGain.gain.value = 1.0;

      const filter = c.createBiquadFilter();
      filter.type = "lowpass"; // permanent, lissé via setTargetAtTime
      filter.frequency.setValueAtTime(pattern.baseCutoffHz, now);
      filter.Q.value = 0.85;

      const fadeGain = c.createGain();
      fadeGain.gain.setValueAtTime(0.0001, now);
      fadeGain.gain.exponentialRampToValueAtTime(1.0, now + 0.12);

      const masterGain = c.createGain();
      masterGain.gain.value = 1.45;

      drumsBus.connect(filter);
      duckGain.connect(filter);
      filter.connect(fadeGain);
      fadeGain.connect(masterGain);
      const terminal = connectOut(c, masterGain, 0, 0.14);

      knAmbience = { drumsBus, duckGain, filter, fadeGain, masterGain, terminal };

      startKeynoteSequencer(startScene, true);
    } catch {
      // Ignore les erreurs d'ambiance
    }
  },

  setKeynoteScene(sceneIdx: number): void {
    if (!enabled) return;
    const c = ensureContext();
    if (!c || c.state !== "running" || !bus) return;
    const next = Math.max(0, Math.min(SCENE_PATTERNS.length - 1, sceneIdx));
    const prev = currentSceneIdx;

    // Changement de scène / pattern immédiat (jamais bloqué par le cooldown)
    currentSceneIdx = next;
    lastProgress = -1;

    const kn = knAmbience;
    if (kn) {
      try {
        const now = c.currentTime;
        const pattern = SCENE_PATTERNS[next] || SCENE_PATTERNS[0];
        kn.filter.frequency.cancelScheduledValues(now);
        kn.filter.frequency.setTargetAtTime(Math.max(220, pattern.baseCutoffHz), now, 0.12);
      } catch {
        // Ignore les erreurs audio
      }
    } else {
      this.startKeynoteAmbience();
      return;
    }

    // Whoosh uniquement si changement de scène réel et hors cooldown (~150 ms)
    const nowMs = performance.now();
    if (prev !== null && prev !== next && nowMs - lastTransitionTime >= 150) {
      lastTransitionTime = nowMs;
      playKeynoteWhoosh();
    }

    if (!knPaused) {
      startKeynoteSequencer(next, true);
    } else {
      sequencerScene = next;
    }
  },

  setKeynotePaused(isPaused: boolean): void {
    if (!enabled) {
      stopKeynoteAmbienceInternal(0.2);
      return;
    }
    const c = ensureContext();
    if (!c || !knAmbience) {
      if (!isPaused) {
        this.startKeynoteAmbience();
      }
      return;
    }
    knPaused = isPaused;
    try {
      const now = c.currentTime;
      const kn = knAmbience;
      kn.fadeGain.gain.cancelScheduledValues(now);
      kn.fadeGain.gain.setValueAtTime(Math.max(0.0001, kn.fadeGain.gain.value), now);
      kn.fadeGain.gain.exponentialRampToValueAtTime(isPaused ? 0.0001 : 1.0, now + 0.25);
    } catch {
      // Ignore les erreurs audio
    }
    if (isPaused) {
      stopKeynoteSequencer();
    } else if (knAmbience && currentSceneIdx !== null) {
      startKeynoteSequencer(currentSceneIdx, false);
    }
  },

  stopKeynoteAmbience(): void {
    stopKeynoteAmbienceInternal(0.45);
  },

  setKeynoteProgress(progress: number): void {
    if (!enabled || !knAmbience || !ctx || currentSceneIdx === null) return;
    const p = Math.max(0, Math.min(1, progress));
    if (Math.abs(p - lastProgress) < 0.02) return;
    lastProgress = p;
    const now = ctx.currentTime;
    const kn = knAmbience;
    const pattern = SCENE_PATTERNS[currentSceneIdx] || SCENE_PATTERNS[0];
    const targetHz = Math.max(220, pattern.baseCutoffHz + (pattern.maxCutoffHz - pattern.baseCutoffHz) * p);
    kn.filter.frequency.cancelScheduledValues(now);
    kn.filter.frequency.setTargetAtTime(targetHz, now, 0.08);
  },

  keynote(sceneIdx: number): void {
    this.setKeynoteScene(sceneIdx);
  },

  playHolidayChime(): void {
    const notes = [739.99, 880.0, 1108.73, 1318.51];
    notes.forEach((f, i) => {
      playFMNote({
        freq: f,
        durationMs: i === notes.length - 1 ? 360 : 220,
        delayMs: i * 105,
        modRatio: 2,
        modIndex: 0.45,
        filterHz: 2600,
        gain: 0.06,
        pan: -0.3 + i * 0.2,
        wet: 0.6
      });
    });
  }
};
