export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt: () => Promise<void>;
}

export type PromptListener = (event: BeforeInstallPromptEvent | null) => void;

let capturedPrompt: BeforeInstallPromptEvent | null = null;
let listenersInitialized = false;
const promptListeners = new Set<PromptListener>();

function notifyPromptListeners(): void {
  for (const listener of promptListeners) {
    listener(capturedPrompt);
  }
}

export function getCapturedInstallPrompt(): BeforeInstallPromptEvent | null {
  return capturedPrompt;
}

export function clearCapturedInstallPrompt(): void {
  capturedPrompt = null;
  notifyPromptListeners();
}

export function subscribeInstallPrompt(listener: PromptListener): () => void {
  promptListeners.add(listener);
  return () => {
    promptListeners.delete(listener);
  };
}

/**
 * Registers global listeners as early as possible (in main.jsx) so the
 * browser's `beforeinstallprompt` event is never missed before components mount.
 */
export function initPwaInstallCapture(): void {
  if (typeof window === "undefined" || listenersInitialized) return;
  listenersInitialized = true;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    capturedPrompt = event as BeforeInstallPromptEvent;
    notifyPromptListeners();
  });

  window.addEventListener("appinstalled", () => {
    capturedPrompt = null;
    notifyPromptListeners();
  });
}

/**
 * Registers the minimal pass-through service worker for PWA installability.
 */
export function registerPwaServiceWorker(): void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  const isSecureContext =
    window.location.protocol === "https:" ||
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1";
  if (!isSecureContext) return;

  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Service worker registration is progressive enhancement; ignore errors silently.
    });
  });
}
