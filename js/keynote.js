import { $ } from "./utils.js";
import { SoundEngine } from "./audio.js";

export var APP_MAJOR_VERSION = "2.4.0";
var MAJOR_VERSION_KEY = "edt-major-version";

export function needsMajorKeynote() {
 var seen = null;
 try { seen = localStorage.getItem(MAJOR_VERSION_KEY); } catch (e) {}
 return seen !== APP_MAJOR_VERSION;
}

export async function openKeynote() {
 var ov = $("keynoteOverlay");
 if (!ov) return;
 var mod = await import("./keynote3d.js");
 return mod.initKeynote3D({
  version: APP_MAJOR_VERSION,
  onComplete: function () {
   try { localStorage.setItem(MAJOR_VERSION_KEY, APP_MAJOR_VERSION); } catch (e) {}
  }
 });
}

export function maybeShowMajorKeynote() {
 if (!needsMajorKeynote()) return Promise.resolve();
 return openKeynote();
}

export function setupKeynoteControls() {
 void SoundEngine;
}
