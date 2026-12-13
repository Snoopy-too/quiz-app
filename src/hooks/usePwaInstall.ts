import { useCallback, useEffect, useState } from "react";
import {
  detectInstallEnvironment,
  isInstallBannerDismissed,
  PWA_DISMISS_STORAGE_KEY,
  serializeInstallDismissal,
  type InstallEnvironment,
} from "../domain/pwaInstall";

import {
  clearCapturedInstallPrompt,
  getCapturedInstallPrompt,
  initPwaInstallCapture,
  registerPwaServiceWorker,
  subscribeInstallPrompt,
  type BeforeInstallPromptEvent,
  type PromptListener,
} from "../utils/pwaBootstrap";

export { initPwaInstallCapture, registerPwaServiceWorker, type BeforeInstallPromptEvent };

function readBrowserEnvironment(): InstallEnvironment {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return detectInstallEnvironment({ userAgent: "" });
  }
  const nav = navigator as Navigator & { standalone?: boolean };
  const matchMediaStandalone =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;

  return detectInstallEnvironment({
    userAgent: navigator.userAgent || "",
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    matchMediaStandalone,
    navigatorStandalone: Boolean(nav.standalone),
  });
}

function readDismissedFlag(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return isInstallBannerDismissed(window.localStorage.getItem(PWA_DISMISS_STORAGE_KEY));
  } catch {
    return false;
  }
}

export interface UsePwaInstallResult extends InstallEnvironment {
  canNativeInstall: boolean;
  isDismissed: boolean;
  shouldShowBanner: boolean;
  canShowInstallAction: boolean;
  triggerNativeInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;
  dismissBanner: () => void;
}

export function usePwaInstall(): UsePwaInstallResult {
  const [env, setEnv] = useState<InstallEnvironment>(readBrowserEnvironment);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => getCapturedInstallPrompt(),
  );
  const [isDismissed, setIsDismissed] = useState<boolean>(readDismissedFlag);

  useEffect(() => {
    initPwaInstallCapture();

    const handlePromptChange: PromptListener = (nextPrompt) => {
      setDeferredPrompt(nextPrompt);
    };
    const unsubscribePrompt = subscribeInstallPrompt(handlePromptChange);

    const handleAppInstalled = () => {
      setEnv((prev) => ({ ...prev, isStandalone: true }));
    };
    window.addEventListener("appinstalled", handleAppInstalled);

    const mediaQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(display-mode: standalone)")
        : null;
    const handleDisplayModeChange = () => {
      setEnv(readBrowserEnvironment());
    };
    mediaQuery?.addEventListener?.("change", handleDisplayModeChange);

    return () => {
      unsubscribePrompt();
      window.removeEventListener("appinstalled", handleAppInstalled);
      mediaQuery?.removeEventListener?.("change", handleDisplayModeChange);
    };
  }, []);

  const triggerNativeInstall = useCallback(async () => {
    if (!deferredPrompt) return "unavailable";
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      clearCapturedInstallPrompt();
      if (choice.outcome === "accepted") {
        setEnv((prev) => ({ ...prev, isStandalone: true }));
        return "accepted";
      }
      return "dismissed";
    } catch {
      return "unavailable";
    }
  }, [deferredPrompt]);

  const dismissBanner = useCallback(() => {
    try {
      window.localStorage.setItem(PWA_DISMISS_STORAGE_KEY, serializeInstallDismissal());
    } catch {
      // Ignore storage quota or private browsing errors
    }
    setIsDismissed(true);
  }, []);

  const canNativeInstall = Boolean(deferredPrompt && !env.isStandalone);
  const canShowInstallAction =
    !env.isStandalone && (env.isMobile || env.platform === "macos-safari" || canNativeInstall);
  const shouldShowBanner = canShowInstallAction && !isDismissed;

  return {
    ...env,
    canNativeInstall,
    isDismissed,
    shouldShowBanner,
    canShowInstallAction,
    triggerNativeInstall,
    dismissBanner,
  };
}
