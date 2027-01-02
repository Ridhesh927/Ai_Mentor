export const DEFAULT_LOCALE = "en";
export const LANGUAGE_STORAGE_KEY = "i18nextLng";
export const LANGUAGE_SYNC_EVENT = "app:language-preference-sync";

export const SUPPORTED_LOCALES = Object.freeze([
  { code: "en", label: "English", nativeLabel: "English", dir: "ltr" },
  { code: "es", label: "Spanish", nativeLabel: "Español", dir: "ltr" },
  { code: "zh", label: "Chinese (Mandarin)", nativeLabel: "中文", dir: "ltr" },
  { code: "hi", label: "Hindi", nativeLabel: "हिन्दी", dir: "ltr" },
  { code: "ar", label: "Arabic", nativeLabel: "العربية", dir: "rtl" },
  { code: "pt", label: "Portuguese", nativeLabel: "Português", dir: "ltr" },
  { code: "fr", label: "French", nativeLabel: "Français", dir: "ltr" },
  { code: "ru", label: "Russian", nativeLabel: "Русский", dir: "ltr" },
  { code: "ja", label: "Japanese", nativeLabel: "日本語", dir: "ltr" },
  { code: "de", label: "German", nativeLabel: "Deutsch", dir: "ltr" },
]);

export const SUPPORTED_LOCALE_CODES = Object.freeze(SUPPORTED_LOCALES.map((locale) => locale.code));

const LOCALE_MAP = new Map(SUPPORTED_LOCALES.map((locale) => [locale.code, locale]));

const normalizeLocaleCandidate = (locale) => {
  if (typeof locale !== "string") return "";
  return locale.trim().toLowerCase().replace(/_/g, "-");
};

export const isSupportedLocale = (locale) => {
  const normalized = normalizeLocaleCandidate(locale);
  if (!normalized) return false;
  if (LOCALE_MAP.has(normalized)) return true;
  const baseCode = normalized.split("-")[0];
  return LOCALE_MAP.has(baseCode);
};

export const resolveSupportedLocale = (locale) => {
  const normalized = normalizeLocaleCandidate(locale);
  if (!normalized) return DEFAULT_LOCALE;
  if (LOCALE_MAP.has(normalized)) return normalized;
  const baseCode = normalized.split("-")[0];
  if (LOCALE_MAP.has(baseCode)) return baseCode;
  return DEFAULT_LOCALE;
};

export const getLocaleMetadata = (locale) => {
  return LOCALE_MAP.get(resolveSupportedLocale(locale)) || LOCALE_MAP.get(DEFAULT_LOCALE);
};

export const getLocaleDirection = (locale) => {
  return getLocaleMetadata(locale).dir;
};

export const applyDocumentLocale = (locale) => {
  const resolved = resolveSupportedLocale(locale);
  const dir = getLocaleDirection(resolved);
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.dir = dir;
    document.documentElement.lang = resolved;
  }
  return { locale: resolved, dir };
};

export const readStoredLocale = () => {
  if (typeof window === "undefined" || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return typeof raw === "string" && raw.trim().length > 0 ? raw : null;
  } catch {
    return null;
  }
};

export const persistStoredLocale = (locale) => {
  const resolved = resolveSupportedLocale(locale);
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, resolved);
    } catch {
      // Ignore storage write errors in restricted environments.
    }
  }
  return resolved;
};

export const sanitizeStoredLocale = () => {
  if (typeof window === "undefined" || !window.localStorage) return null;
  const raw = readStoredLocale();
  if (!raw) return null;
  const resolved = resolveSupportedLocale(raw);
  if (raw !== resolved) {
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, resolved);
    } catch {
      // Ignore storage write errors in restricted environments.
    }
  }
  return resolved;
};

export const resolvePreferredLocale = ({ serverLocale, storedLocale } = {}) => {
  const hasServerLocale = typeof serverLocale === "string" && serverLocale.trim().length > 0;
  const normalizedStored =
    typeof storedLocale === "string" && storedLocale.trim().length > 0
      ? resolveSupportedLocale(storedLocale)
      : null;

  if (hasServerLocale) {
    if (isSupportedLocale(serverLocale)) {
      const resolvedServer = resolveSupportedLocale(serverLocale);
      if (
        resolvedServer === DEFAULT_LOCALE &&
        normalizedStored &&
        normalizedStored !== DEFAULT_LOCALE
      ) {
        return normalizedStored;
      }
      return resolvedServer;
    }
    return DEFAULT_LOCALE;
  }

  return normalizedStored || DEFAULT_LOCALE;
};
