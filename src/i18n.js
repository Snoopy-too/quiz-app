import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";

import en from "./locales/en.json";

const syncDocumentLang = (lng) => {
  if (typeof document !== "undefined" && lng) {
    document.documentElement.lang = lng;
  }
};

let jaLoadPromise = null;

export function ensureJapaneseLoaded() {
  if (i18n.hasResourceBundle("ja", "translation")) {
    return Promise.resolve();
  }
  if (!jaLoadPromise) {
    jaLoadPromise = import("./locales/ja.json")
      .then((mod) => {
        i18n.addResourceBundle("ja", "translation", mod.default, true, true);
        i18n.emit("loaded", { ja: { translation: true } });
      })
      .catch((err) => {
        jaLoadPromise = null;
        throw err;
      });
  }
  return jaLoadPromise;
}

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: {
        translation: en,
      },
    },
    fallbackLng: "en",
    partialBundledLanguages: true,
    debug: false,
    interpolation: {
      escapeValue: false,
    },
    react: {
      bindI18nStore: "added",
    },
    detection: {
      order: ["localStorage", "navigator"],
      caches: ["localStorage"],
    },
  });

const originalChangeLanguage = i18n.changeLanguage.bind(i18n);
i18n.changeLanguage = async (lng, callback) => {
  if (typeof lng === "string" && lng.startsWith("ja")) {
    await ensureJapaneseLoaded();
  }
  return originalChangeLanguage(lng, callback);
};

const initialLang = i18n.resolvedLanguage || i18n.language || "en";
syncDocumentLang(initialLang);
if (initialLang.startsWith("ja")) {
  void ensureJapaneseLoaded();
}

i18n.on("languageChanged", (lng) => {
  syncDocumentLang(lng);
  if (typeof lng === "string" && lng.startsWith("ja")) {
    void ensureJapaneseLoaded();
  }
});

export default i18n;
