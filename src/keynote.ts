import { $ } from "./utils";
import { SoundEngine } from "./audio";

export const APP_MAJOR_VERSION = "2.4.0";
const MAJOR_VERSION_KEY = "edt-major-version";

export function needsMajorKeynote(): boolean {
  let seen: string | null = null;
  try {
    seen = localStorage.getItem(MAJOR_VERSION_KEY);
  } catch {
    seen = null;
  }
  return seen !== APP_MAJOR_VERSION;
}

export async function openKeynote(): Promise<void> {
  const ov = $("keynoteOverlay");
  if (!ov) return;
  const mod = await import("./keynote3d");
  return mod.initKeynote3D({
    version: APP_MAJOR_VERSION,
    onComplete() {
      try {
        localStorage.setItem(MAJOR_VERSION_KEY, APP_MAJOR_VERSION);
      } catch {
        // Stockage indisponible
      }
    }
  });
}

export function maybeShowMajorKeynote(): Promise<void> {
  if (!needsMajorKeynote()) return Promise.resolve();
  return openKeynote();
}

export function setupKeynoteControls(): void {
  void SoundEngine;
}
