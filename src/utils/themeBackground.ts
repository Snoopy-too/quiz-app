import type { CSSProperties } from "react";
import { sanitizeHttpsUrl } from "./sanitize";

export interface ThemeBackgroundInput {
  background_image_url?: string | null;
  primary_color?: string | null;
  secondary_color?: string | null;
}

export interface ResolvedBackgroundConfig {
  style: CSSProperties;
  overlay: boolean;
}

/**
 * Resolves a safe CSS background configuration for quiz themes without
 * `backgroundAttachment: "fixed"` (which causes full-viewport repaints on iPad Safari).
 */
export function resolveBackgroundConfig(
  theme: ThemeBackgroundInput | null | undefined,
  fallbackPrimary = "#1B5E4A",
  fallbackSecondary = "#0F3D2E",
): ResolvedBackgroundConfig {
  const safeImageUrl = theme?.background_image_url
    ? sanitizeHttpsUrl(theme.background_image_url, { allowRelative: true })
    : "";

  if (safeImageUrl) {
    return {
      style: {
        backgroundImage: `url("${safeImageUrl}")`,
        backgroundSize: "cover",
        backgroundPosition: "center",
      },
      overlay: true,
    };
  }

  const primary = theme?.primary_color || fallbackPrimary;
  const secondary = theme?.secondary_color || fallbackSecondary;

  return {
    style: {
      background: `linear-gradient(135deg, ${primary} 0%, ${secondary} 100%)`,
    },
    overlay: false,
  };
}
