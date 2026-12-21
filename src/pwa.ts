import { registerSW } from "virtual:pwa-register";
import { $ } from "./utils";
import { emit } from "./store";
import { SoundEngine } from "./audio";
import {
  setReminderSwStatus,
  enableHomeworkReminders,
  testHomeworkReminder
} from "./reminders";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

type StandaloneNavigator = Navigator & {
  standalone?: boolean;
};

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let updateSW: ((reloadPage?: boolean) => Promise<void>) | null = null;
let swRegistration: ServiceWorkerRegistration | null = null;
let swRegisteredOnce = false;

export function setupInteractionGuards(): void {
  document.addEventListener("mousedown", (e) => {
    const target = e.target as Element | null;
    if (
      e.detail >= 2 &&
      target?.closest(
        ".appnav button, .hero, .b, .ic, #tabs button, .pwa-btn, .hwfilters button, .hwacts button, .hwadd, .grade-btn, .grade-row button, .life-done-btn, .life-preset-actions button, .island, .island-mini-btn, .drawer-toggle, .drawer-edge-handle, .drw-item"
      )
    ) {
      e.preventDefault();
    }
  });
}

function isStandalonePWA(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as StandaloneNavigator).standalone === true
  );
}

export function syncPwaBarVisibility(): void {
  const installBtn = $("btnInstall");
  const updateBtn = $("btnUpdate");
  const bar = $("pwaBar");
  if (!installBtn || !updateBtn || !bar) return;
  installBtn.hidden = isStandalonePWA();
  bar.hidden = installBtn.hidden && updateBtn.hidden;
  emit("pwa:changed");
}

function revealUpdateButton(): void {
  const btn = $("btnUpdate");
  if (btn) btn.hidden = false;
  syncPwaBarVisibility();
}

function syncSoundButton(): void {
  const sndBtn = $("snd");
  if (!sndBtn) return;
  const on = SoundEngine.isEnabled();
  sndBtn.textContent = on ? "🔊" : "🔇";
  sndBtn.setAttribute("aria-pressed", on ? "true" : "false");
  sndBtn.title = on
    ? "Sons activés (cliquer pour couper)"
    : "Sons coupés (cliquer pour activer)";
}

export function setupInstallAndUpdateControls(): void {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e as BeforeInstallPromptEvent;
    syncPwaBarVisibility();
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    syncPwaBarVisibility();
  });

  const installBtn = $("btnInstall");
  if (installBtn) {
    installBtn.onclick = () => {
      if (deferredInstallPrompt) {
        const promptEv = deferredInstallPrompt;
        deferredInstallPrompt = null;
        void promptEv.prompt();
        promptEv.userChoice
          .then(() => {
            syncPwaBarVisibility();
          })
          .catch(() => {});
        return;
      }
      const ua = navigator.userAgent || "";
      let msg: string;
      if (/FBAN|FBAV|Instagram|WhatsApp|Telegram|Line|Snapchat|TikTok/i.test(ua)) {
        msg =
          "Tu utilises un navigateur intégré (WhatsApp, Facebook, etc.) qui bloque l’installation directe. Copie le lien ci-dessous et ouvre-le dans Google Chrome (Android) ou Safari (iPhone/iPad).";
      } else if (/iPhone|iPad|iPod/i.test(ua)) {
        msg =
          "Sur iPhone ou iPad : ouvre cette page dans Safari, touche le bouton Partager (carré avec flèche vers le haut), puis choisis « Sur l’écran d’accueil ».";
      } else {
        msg =
          "L’invite d’installation automatique n’est pas disponible sur ce navigateur. Ouvre le menu du navigateur (⋮ ou icône dans la barre d’adresse) puis choisis « Installer l’application » ou « Ajouter à l’écran d’accueil ». Sur Android/PC, privilégie Google Chrome ou Microsoft Edge.";
      }
      const body = $("installGuideBody");
      if (body) body.textContent = msg;
      $<HTMLDialogElement>("dInstall")?.showModal();
    };
  }

  const installClose = $("installClose");
  if (installClose) installClose.onclick = () => $<HTMLDialogElement>("dInstall")?.close();

  const copyBtn = $<HTMLButtonElement>("installCopyUrl");
  if (copyBtn) {
    copyBtn.onclick = () => {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard
          .writeText(window.location.href)
          .then(() => {
            copyBtn.textContent = "✅ Lien copié";
            setTimeout(() => {
              copyBtn.textContent = "🔗 Copier le lien";
            }, 2000);
          })
          .catch(() => {
            prompt("Copie ce lien et ouvre-le dans Chrome ou Safari :", window.location.href);
          });
      } else {
        prompt("Copie ce lien et ouvre-le dans Chrome ou Safari :", window.location.href);
      }
    };
  }

  const updateBtn = $<HTMLButtonElement>("btnUpdate");
  if (updateBtn) {
    updateBtn.onclick = () => {
      if (!updateSW) return;
      updateBtn.disabled = true;
      updateBtn.textContent = "Mise à jour…";
      void updateSW(true);
    };
  }

  const sndBtn = $("snd");
  if (sndBtn) {
    syncSoundButton();
    sndBtn.onclick = () => {
      SoundEngine.toggle();
      syncSoundButton();
    };
  }

  const remEnable = $("reminderEnable");
  if (remEnable) {
    remEnable.onclick = () => {
      void enableHomeworkReminders({
        onInAppAlert: (payload) => emit("reminder:alert", payload),
        onOpenHomework: () => emit("navigate", { universe: "school", view: "homework" })
      });
    };
  }

  const remTest = $("reminderTest");
  if (remTest) {
    remTest.onclick = () => {
      void testHomeworkReminder();
    };
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && swRegistration && typeof swRegistration.update === "function") {
      swRegistration.update().catch(() => {});
    }
  });

  syncPwaBarVisibility();
}

export function registerAppServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!window.isSecureContext || !("serviceWorker" in navigator)) {
    setReminderSwStatus("failed", null, "Service worker indisponible hors HTTPS/localhost");
    return Promise.resolve(null);
  }

  if (swRegisteredOnce) {
    if (swRegistration && typeof swRegistration.update === "function") {
      swRegistration.update().catch(() => {});
    }
    return Promise.resolve(swRegistration);
  }

  swRegisteredOnce = true;
  setReminderSwStatus("checking", null, "");

  return new Promise((resolve) => {
    let settled = false;
    const finish = (reg: ServiceWorkerRegistration | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      resolve(reg);
    };

    const timeoutId = window.setTimeout(() => {
      setReminderSwStatus("failed", null, "délai de préparation dépassé");
      finish(null);
    }, 10000);

    try {
      updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
          revealUpdateButton();
        },
        onRegisteredSW(_swUrl, reg) {
          swRegistration = reg || null;
          if (reg?.waiting) revealUpdateButton();
          setReminderSwStatus("ready", swRegistration, "");
          finish(swRegistration);
        },
        onRegisterError(err) {
          const msg =
            err instanceof Error ? err.message : String(err || "enregistrement refusé");
          setReminderSwStatus("failed", null, msg);
          finish(null);
        }
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || "enregistrement refusé");
      setReminderSwStatus("failed", null, msg);
      finish(null);
    }
  });
}
