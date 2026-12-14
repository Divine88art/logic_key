var AUDIO_PREF_KEY = "edt-audio-v1";
var ctx = null;
var bus = null;
var knAmbience = null;
var enabled = true;
var unlocked = false;

try {
 var saved = localStorage.getItem(AUDIO_PREF_KEY);
 if (saved === "0" || saved === "false") enabled = false;
} catch (e) {}

function ensureContext() {
 try {
  var AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!ctx) {
   ctx = new AudioCtx();
   bus = buildMasterBus(ctx);
  }
  if (ctx.state === "suspended") {
   ctx.resume().then(function () { unlocked = true; }).catch(function () {});
  } else if (ctx.state === "running") {
   unlocked = true;
  }
  return ctx;
 } catch (e) {
  return null;
 }
}

/* Bus maître : compresseur doux + micro-réverbération d'ambiance filtrée */
function buildMasterBus(c) {
 var master = c.createGain();
 master.gain.value = 0.85;

 var comp = c.createDynamicsCompressor();
 comp.threshold.value = -16;
 comp.knee.value = 18;
 comp.ratio.value = 3.5;
 comp.attack.value = 0.004;
 comp.release.value = 0.14;

 var dry = c.createGain();
 dry.gain.value = 1.0;

 var wetSend = c.createGain();
 wetSend.gain.value = 0.25;

 var delay = c.createDelay(0.2);
 delay.delayTime.value = 0.028;

 var fb = c.createGain();
 fb.gain.value = 0.26;

 var wetFilter = c.createBiquadFilter();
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

 return { dry: dry, wet: wetSend };
}

function attachUnlockListeners() {
 var events = ["pointerdown", "touchstart", "keydown"];
 function onFirstGesture() {
  var c = ensureContext();
  if (c && c.state === "running") {
   unlocked = true;
   events.forEach(function (ev) { window.removeEventListener(ev, onFirstGesture, true); });
  }
 }
 events.forEach(function (ev) { window.addEventListener(ev, onFirstGesture, { capture: true, passive: true }); });
}
attachUnlockListeners();

function activeUniverse() {
 return document.documentElement.dataset.universe === "life" ? "life" : "school";
}

function connectOut(c, node, panVal, wetAmt) {
 var target = node;
 if (typeof panVal === "number" && panVal !== 0 && c.createStereoPanner) {
  var panner = c.createStereoPanner();
  panner.pan.value = Math.max(-0.85, Math.min(0.85, panVal));
  node.connect(panner);
  target = panner;
 }
 target.connect(bus.dry);
 if (wetAmt > 0) {
  var send = c.createGain();
  send.gain.value = wetAmt;
  target.connect(send);
  send.connect(bus.wet);
 }
}

/* Synthèse FM cristalline (type cloche douce / Rhodes pour l'Univers Scolaire) */
function playFMNote(opts) {
 if (!enabled) return;
 var c = ensureContext();
 if (!c || c.state !== "running" || !bus) return;
 try {
  var now = c.currentTime + (opts.delayMs || 0) / 1000;
  var durSec = Math.max(0.04, (opts.durationMs || 140) / 1000);
  var freq = opts.freq || 523.25;

  var carrier = c.createOscillator();
  var mod = c.createOscillator();
  var modGain = c.createGain();
  var filter = c.createBiquadFilter();
  var env = c.createGain();

  carrier.type = "sine";
  carrier.frequency.setValueAtTime(freq, now);
  if (opts.endFreq) carrier.frequency.exponentialRampToValueAtTime(Math.max(50, opts.endFreq), now + durSec);

  mod.type = "sine";
  mod.frequency.setValueAtTime(freq * (opts.modRatio || 2), now);

  var modDepth = freq * (opts.modIndex || 0.75);
  modGain.gain.setValueAtTime(modDepth, now);
  modGain.gain.exponentialRampToValueAtTime(0.01, now + Math.min(durSec * 0.6, 0.09));

  filter.type = "lowpass";
  filter.frequency.setValueAtTime(opts.filterHz || 3000, now);
  filter.frequency.exponentialRampToValueAtTime(1100, now + durSec);

  var peak = Math.min(0.14, opts.gain || 0.075);
  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(peak, now + 0.005);
  env.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

  mod.connect(modGain);
  modGain.connect(carrier.frequency);
  carrier.connect(filter);
  filter.connect(env);
  connectOut(c, env, opts.pan || 0, opts.wet !== undefined ? opts.wet : 0.35);

  mod.start(now);
  carrier.start(now);
  mod.stop(now + durSec + 0.02);
  carrier.stop(now + durSec + 0.02);
 } catch (e) {}
}

/* Modélisation organique bois / marimba (Univers Libre & Habitudes) */
function playMarimbaNote(opts) {
 if (!enabled) return;
 var c = ensureContext();
 if (!c || c.state !== "running" || !bus) return;
 try {
  var now = c.currentTime + (opts.delayMs || 0) / 1000;
  var durSec = Math.max(0.04, (opts.durationMs || 120) / 1000);
  var freq = opts.freq || 392;

  [-3, 3].forEach(function (cents, idx) {
   var osc = c.createOscillator();
   var filter = c.createBiquadFilter();
   var env = c.createGain();

   osc.type = idx === 0 ? "triangle" : "sine";
   osc.detune.setValueAtTime(cents, now);
   osc.frequency.setValueAtTime(freq * 1.45, now);
   osc.frequency.exponentialRampToValueAtTime(Math.max(50, opts.endFreq || freq), now + 0.014);

   filter.type = "lowpass";
   filter.frequency.setValueAtTime(opts.filterHz || 1900, now);
   filter.frequency.exponentialRampToValueAtTime(680, now + durSec);

   var peak = Math.min(0.12, (opts.gain || 0.08) * (idx === 0 ? 0.65 : 0.45));
   env.gain.setValueAtTime(0.0001, now);
   env.gain.linearRampToValueAtTime(peak, now + 0.004);
   env.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

   osc.connect(filter);
   filter.connect(env);
   connectOut(c, env, opts.pan || 0, opts.wet !== undefined ? opts.wet : 0.28);

   osc.start(now);
   osc.stop(now + durSec + 0.02);
  });

  playNoiseBurst({ delayMs: opts.delayMs || 0, durationMs: 12, startHz: 1100, endHz: 600, q: 1.8, gain: (opts.gain || 0.08) * 0.28, pan: opts.pan || 0, wet: 0.1 });
 } catch (e) {}
}

function playNoiseBurst(opts) {
 if (!enabled) return;
 var c = ensureContext();
 if (!c || c.state !== "running" || !bus) return;
 try {
  var now = c.currentTime + (opts.delayMs || 0) / 1000;
  var durSec = Math.max(0.01, (opts.durationMs || 140) / 1000);
  var len = Math.floor(c.sampleRate * durSec);
  var buffer = c.createBuffer(1, len, c.sampleRate);
  var data = buffer.getChannelData(0);
  for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

  var src = c.createBufferSource();
  src.buffer = buffer;

  var filter = c.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = opts.q || 2.4;
  filter.frequency.setValueAtTime(opts.startHz || 500, now);
  if (opts.endHz) filter.frequency.exponentialRampToValueAtTime(Math.max(60, opts.endHz), now + durSec);

  var env = c.createGain();
  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(Math.min(0.09, opts.gain || 0.04), now + Math.min(0.03, durSec * 0.3));
  env.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

  src.connect(filter);
  filter.connect(env);
  connectOut(c, env, opts.pan || 0, opts.wet !== undefined ? opts.wet : 0.25);
  src.start(now);
 } catch (e) {}
}

function playNoteForUniverse(u, opts) {
 if (u === "life") playMarimbaNote(opts);
 else playFMNote(opts);
}

/* ---- Nappe cristalline futuriste pour la Keynote ---- */
var SCENE_PADS = [
 [523.25, 783.99, 1174.66, 1480], // Scène 1 : Do5 + Sol5 + Ré6 (ouvert, clair)
 [493.88, 739.99, 1108.73, 1620], // Scène 2 : Si4 + Fa#5 + Do#6 (émeraude)
 [440.0, 659.25, 987.77, 1380],   // Scène 3 : La4 + Mi5 + Si5 (AMOLED)
 [523.25, 783.99, 987.77, 1720],  // Scène 4 : Do5 + Sol5 + Si5 (Maj7 analytique)
 [523.25, 783.99, 1174.66, 1900]  // Scène 5 : Résolution lumineuse Add9
];

function stopKeynoteAmbienceInternal(fadeSec) {
 if (!knAmbience || !ctx) return;
 var ref = knAmbience;
 knAmbience = null;
 try {
  var now = ctx.currentTime;
  var outSec = Math.max(0.12, fadeSec || 0.45);
  ref.masterGain.gain.cancelScheduledValues(now);
  ref.masterGain.gain.setValueAtTime(Math.max(0.0001, ref.masterGain.gain.value), now);
  ref.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + outSec);
  setTimeout(function () {
   try { ref.oscA.stop(); ref.oscB.stop(); ref.oscC.stop(); ref.lfo.stop(); } catch (e) {}
  }, Math.ceil((outSec + 0.08) * 1000));
 } catch (e) {}
}

export var SoundEngine = {
 isEnabled: function () { return enabled; },
 isUnlocked: function () { return unlocked; },

 setEnabled: function (val) {
  enabled = !!val;
  try { localStorage.setItem(AUDIO_PREF_KEY, enabled ? "1" : "0"); } catch (e) {}
  if (enabled) { ensureContext(); this.click(); }
  else stopKeynoteAmbienceInternal(0.2);
 },

 toggle: function () {
  this.setEnabled(!enabled);
  return enabled;
 },

 click: function (uni) {
  var u = uni || activeUniverse();
  if (u === "life") {
   playMarimbaNote({ freq: 440, durationMs: 55, gain: 0.065, filterHz: 1400, wet: 0.12 });
  } else {
   playFMNote({ freq: 659.25, durationMs: 52, modRatio: 3, modIndex: 0.45, gain: 0.055, filterHz: 2300, wet: 0.14 });
  }
 },

 island: function (open, uni) {
  var u = uni || activeUniverse();
  var notes = open
   ? (u === "life" ? [392.0, 587.33] : [523.25, 783.99])
   : (u === "life" ? [587.33, 392.0] : [783.99, 523.25]);
  playNoteForUniverse(u, { freq: notes[0], durationMs: 65, delayMs: 0, gain: 0.065, wet: 0.25 });
  playNoteForUniverse(u, { freq: notes[1], durationMs: 115, delayMs: 48, gain: 0.07, modIndex: 0.6, wet: 0.42 });
 },

 switchUniverse: function (targetUniverse) {
  var toLife = targetUniverse === "life";
  playNoiseBurst({ durationMs: 190, startHz: toLife ? 340 : 620, endHz: toLife ? 1400 : 2100, q: 2.2, gain: 0.055, wet: 0.4 });
  playFMNote({ freq: 110, endFreq: 58, durationMs: 130, modRatio: 1, modIndex: 0.15, gain: 0.08, filterHz: 400, wet: 0.1 });

  var chord = toLife ? [349.23, 440.0, 523.25, 659.25] : [440.0, 554.37, 659.25, 880.0];
  var pans = [-0.45, -0.15, 0.15, 0.45];
  chord.forEach(function (f, i) {
   playNoteForUniverse(targetUniverse, {
    freq: f, durationMs: 210 + i * 25, delayMs: 55 + i * 48,
    gain: 0.08, modIndex: 0.7, pan: pans[i], wet: 0.5
   });
  });
 },

 success: function (uni) {
  var u = uni || activeUniverse();
  var notes = u === "life" ? [392.0, 493.88, 587.33, 880.0] : [523.25, 659.25, 783.99, 1174.66];
  var pans = [-0.35, -0.1, 0.15, 0.4];
  notes.forEach(function (f, i) {
   playNoteForUniverse(u, {
    freq: f, durationMs: i === notes.length - 1 ? 240 : 120, delayMs: i * 58,
    gain: i === notes.length - 1 ? 0.09 : 0.075, modRatio: 2, modIndex: 0.65, pan: pans[i], wet: 0.48
   });
  });
 },

 alert: function () {
  playFMNote({ freq: 587.33, durationMs: 180, delayMs: 0, modRatio: 2, modIndex: 0.55, gain: 0.08, pan: -0.2, wet: 0.5 });
  playFMNote({ freq: 880.0, durationMs: 250, delayMs: 145, modRatio: 2, modIndex: 0.45, gain: 0.085, pan: 0.2, wet: 0.55 });
 },

 startKeynoteAmbience: function () {
  if (!enabled) return;
  var c = ensureContext();
  if (!c || c.state !== "running" || !bus) return;
  stopKeynoteAmbienceInternal(0.12);

  try {
   var now = c.currentTime;
   var masterGain = c.createGain();
   masterGain.gain.setValueAtTime(0.0001, now);
   masterGain.gain.exponentialRampToValueAtTime(0.026, now + 0.9);

   var filter = c.createBiquadFilter();
   filter.type = "bandpass";
   filter.frequency.setValueAtTime(1480, now);
   filter.Q.value = 1.25;

   var oscA = c.createOscillator();
   var oscB = c.createOscillator();
   var oscC = c.createOscillator();
   oscA.type = "sine";
   oscB.type = "triangle";
   oscC.type = "sine";
   oscA.frequency.setValueAtTime(SCENE_PADS[0][0], now);
   oscB.frequency.setValueAtTime(SCENE_PADS[0][1], now);
   oscC.frequency.setValueAtTime(SCENE_PADS[0][2], now);

   var gainC = c.createGain();
   gainC.gain.value = 0.28;

   var lfo = c.createOscillator();
   var lfoGain = c.createGain();
   lfo.type = "sine";
   lfo.frequency.setValueAtTime(0.16, now);
   lfoGain.gain.setValueAtTime(240, now);

   lfo.connect(lfoGain);
   lfoGain.connect(filter.frequency);

   oscA.connect(filter);
   oscB.connect(filter);
   oscC.connect(gainC);
   gainC.connect(filter);
   filter.connect(masterGain);
   connectOut(c, masterGain, 0, 0.55);

   oscA.start(now);
   oscB.start(now);
   oscC.start(now);
   lfo.start(now);

   knAmbience = { oscA: oscA, oscB: oscB, oscC: oscC, filter: filter, lfo: lfo, masterGain: masterGain };
  } catch (e) {}
 },

 setKeynoteScene: function (sceneIdx) {
  if (!enabled) return;
  if (!knAmbience) { this.startKeynoteAmbience(); return; }
  if (!ctx || ctx.state !== "running") return;
  var pad = SCENE_PADS[sceneIdx] || SCENE_PADS[0];
  try {
   var now = ctx.currentTime;
   knAmbience.oscA.frequency.exponentialRampToValueAtTime(pad[0], now + 1.1);
   knAmbience.oscB.frequency.exponentialRampToValueAtTime(pad[1], now + 1.1);
   knAmbience.oscC.frequency.exponentialRampToValueAtTime(pad[2], now + 1.1);
   knAmbience.filter.frequency.exponentialRampToValueAtTime(pad[3], now + 1.1);
  } catch (e) {}
 },

 setKeynotePaused: function (isPaused) {
  if (!enabled) { stopKeynoteAmbienceInternal(0.2); return; }
  if (!knAmbience && !isPaused) { this.startKeynoteAmbience(); return; }
  if (!knAmbience || !ctx) return;
  try {
   var now = ctx.currentTime;
   var target = isPaused ? 0.0001 : 0.026;
   knAmbience.masterGain.gain.cancelScheduledValues(now);
   knAmbience.masterGain.gain.setValueAtTime(Math.max(0.0001, knAmbience.masterGain.gain.value), now);
   knAmbience.masterGain.gain.exponentialRampToValueAtTime(target, now + 0.35);
  } catch (e) {}
 },

 stopKeynoteAmbience: function () {
  stopKeynoteAmbienceInternal(0.45);
 },

 keynote: function (sceneIdx) {
  this.setKeynoteScene(sceneIdx);
 },

 playHolidayChime: function () {
   var notes = [739.99, 880.0, 1108.73, 1318.51];
   notes.forEach(function (f, i) {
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
