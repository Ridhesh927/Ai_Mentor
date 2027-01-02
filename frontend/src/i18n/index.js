import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import {
  DEFAULT_LOCALE,
  LANGUAGE_STORAGE_KEY,
  LANGUAGE_SYNC_EVENT,
  SUPPORTED_LOCALE_CODES,
  applyDocumentLocale,
  resolveSupportedLocale,
  sanitizeStoredLocale,
} from "./locales/supportedLocales.js";

import en from "./locales/en.json";
import es from "./locales/es.json";
import zh from "./locales/zh.json";
import hi from "./locales/hi.json";
import ar from "./locales/ar.json";
import pt from "./locales/pt.json";
import fr from "./locales/fr.json";
import ru from "./locales/ru.json";
import ja from "./locales/ja.json";
import de from "./locales/de.json";

sanitizeStoredLocale();

i18n.on("languageChanged", (lng) => {
  const resolved = resolveSupportedLocale(lng);
  applyDocumentLocale(resolved);
  if (lng && lng !== resolved) {
    i18n.changeLanguage(resolved);
  }
});

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      es: { translation: es },
      zh: { translation: zh },
      hi: { translation: hi },
      ar: { translation: ar },
      pt: { translation: pt },
      fr: { translation: fr },
      ru: { translation: ru },
      ja: { translation: ja },
      de: { translation: de },
    },
    supportedLngs: SUPPORTED_LOCALE_CODES,
    nonExplicitSupportedLngs: true,
    load: "languageOnly",
    fallbackLng: DEFAULT_LOCALE,
    detection: {
      order: ["localStorage", "navigator"],
      caches: ["localStorage"],
      lookupLocalStorage: LANGUAGE_STORAGE_KEY,
    },
    interpolation: {
      escapeValue: false,
    },
  });

const initialLocale = resolveSupportedLocale(i18n.resolvedLanguage || i18n.language);
applyDocumentLocale(initialLocale);

if (typeof window !== "undefined") {
  window.addEventListener(LANGUAGE_SYNC_EVENT, (event) => {
    const requested = event?.detail?.locale;
    if (!requested) return;
    const resolved = resolveSupportedLocale(requested);
    applyDocumentLocale(resolved);
    if (i18n.resolvedLanguage !== resolved || i18n.language !== resolved) {
      i18n.changeLanguage(resolved);
    }
  });
}

export default i18n;
