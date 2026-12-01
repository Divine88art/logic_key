var AUDIO_PREF_KEY = "edt-audio-v1";
var ctx = null;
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
  if (!ctx) ctx = new AudioCtx();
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

function playTone(opts) {
 if (!enabled) return;
 var c = ensureContext();
 if (!c || c.state !== "running") return;

 try {
  var now = c.currentTime + (opts.delayMs || 0) / 1000;
  var durSec = Math.max(0.025, (opts.durationMs || 50) / 1000);
  var osc = c.createOscillator();
  var filter = c.createBiquadFilter();
  var gain = c.createGain();

  osc.type = opts.type || "sine";
  osc.frequency.setValueAtTime(opts.freq || 440, now);
  if (opts.endFreq) {
   osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.endFreq), now + durSec);
  }

  filter.type = "lowpass";
  filter.frequency.setValueAtTime(opts.filterHz || 1600, now);

  var peak = Math.min(0.08, opts.gain || 0.045);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peak, now + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(c.destination);

  osc.start(now);
  osc.stop(now + durSec + 0.015);
 } catch (e) {}
}

function playFilteredWhoosh(isLifeTarget) {
 if (!enabled) return;
 var c = ensureContext();
 if (!c || c.state !== "running") return;

 try {
  var now = c.currentTime;
  var durSec = 0.14;
  var bufferSize = Math.floor(c.sampleRate * durSec);
  var buffer = c.createBuffer(1, bufferSize, c.sampleRate);
  var data = buffer.getChannelData(0);
  for (var i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * 0.4;

  var src = c.createBufferSource();
  src.buffer = buffer;

  var filter = c.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = 2.2;
  filter.frequency.setValueAtTime(isLifeTarget ? 420 : 680, now);
  filter.frequency.exponentialRampToValueAtTime(isLifeTarget ? 1100 : 1550, now + durSec);

  var gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.032, now + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(c.destination);
  src.start(now);
 } catch (e) {}
}

function activeUniverse() {
 return document.documentElement.dataset.universe === "life" ? "life" : "school";
}

export var SoundEngine = {
 isEnabled: function () { return enabled; },
 isUnlocked: function () { return unlocked; },

 setEnabled: function (val) {
  enabled = !!val;
  try { localStorage.setItem(AUDIO_PREF_KEY, enabled ? "1" : "0"); } catch (e) {}
  if (enabled) { ensureContext(); this.click(); }
 },

 toggle: function () {
  this.setEnabled(!enabled);
  return enabled;
 },

 click: function (uni) {
  var u = uni || activeUniverse();
  if (u === "life") {
   playTone({ freq: 330, endFreq: 210, durationMs: 42, type: "triangle", filterHz: 950, gain: 0.042 });
  } else {
   playTone({ freq: 540, endFreq: 430, durationMs: 36, type: "sine", filterHz: 1550, gain: 0.038 });
  }
 },

 island: function (open, uni) {
  var u = uni || activeUniverse();
  if (u === "life") {
   playTone({
    freq: open ? 320 : 490,
    endFreq: open ? 520 : 300,
    durationMs: open ? 78 : 70,
    type: "triangle",
    filterHz: 1200,
    gain: 0.045
   });
  } else {
   playTone({
    freq: open ? 440 : 620,
    endFreq: open ? 680 : 400,
    durationMs: open ? 75 : 68,
    type: "sine",
    filterHz: 1800,
    gain: 0.042
   });
  }
 },

 switchUniverse: function (targetUniverse) {
  var toLife = targetUniverse === "life";
  playFilteredWhoosh(toLife);
  if (toLife) {
   playTone({ freq: 392, durationMs: 110, delayMs: 55, type: "triangle", filterHz: 1250, gain: 0.045 });
   playTone({ freq: 493.88, durationMs: 120, delayMs: 105, type: "sine", filterHz: 1450, gain: 0.042 });
  } else {
   playTone({ freq: 523.25, durationMs: 105, delayMs: 55, type: "sine", filterHz: 1850, gain: 0.042 });
   playTone({ freq: 783.99, durationMs: 120, delayMs: 105, type: "sine", filterHz: 2000, gain: 0.04 });
  }
 },

 success: function (uni) {
  var u = uni || activeUniverse();
  var notes = u === "life" ? [392.0, 493.88, 587.33] : [523.25, 659.25, 783.99];
  var type = u === "life" ? "triangle" : "sine";
  var filterHz = u === "life" ? 1350 : 2000;
  notes.forEach(function (f, i) {
   playTone({ freq: f, durationMs: 95, delayMs: i * 52, type: type, filterHz: filterHz, gain: 0.045 });
  });
 },

 alert: function () {
  playTone({ freq: 440, durationMs: 110, delayMs: 0, type: "sine", filterHz: 1350, gain: 0.042 });
  playTone({ freq: 587.33, durationMs: 120, delayMs: 125, type: "sine", filterHz: 1450, gain: 0.04 });
 },

 keynote: function (sceneIdx) {
  if (sceneIdx === 0) {
   playTone({ freq: 523.25, durationMs: 100, delayMs: 40, type: "sine", filterHz: 1800, gain: 0.04 });
   playTone({ freq: 783.99, durationMs: 120, delayMs: 110, type: "sine", filterHz: 1900, gain: 0.038 });
  } else if (sceneIdx === 1) {
   this.island(true, "life");
  } else if (sceneIdx === 2) {
   playTone({ freq: 440, durationMs: 90, delayMs: 20, type: "triangle", filterHz: 1400, gain: 0.04 });
   playTone({ freq: 554.37, durationMs: 100, delayMs: 85, type: "sine", filterHz: 1650, gain: 0.038 });
  } else if (sceneIdx === 3) {
   playTone({ freq: 523.25, durationMs: 85, delayMs: 260, type: "sine", filterHz: 1700, gain: 0.035 });
   playTone({ freq: 659.25, durationMs: 95, delayMs: 700, type: "sine", filterHz: 1850, gain: 0.04 });
   playTone({ freq: 783.99, durationMs: 115, delayMs: 1250, type: "sine", filterHz: 2000, gain: 0.042 });
  } else {
   this.success("school");
  }
 }
};
