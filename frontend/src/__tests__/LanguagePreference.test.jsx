import React from "react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import i18n from "../i18n/index.js";
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  SUPPORTED_LOCALE_CODES,
  getLocaleDirection,
  isSupportedLocale,
  resolvePreferredLocale,
  resolveSupportedLocale,
  sanitizeStoredLocale,
} from "../i18n/locales/supportedLocales.js";
import { AuthProvider, useAuth } from "../context/AuthContext.jsx";
import { ThemeProvider } from "../context/ThemeContext.jsx";
import Settings from "../pages/Settings.jsx";

const { mockFetch, mockToastSuccess, mockToastError } = vi.hoisted(() => ({
  mockFetch: vi.fn(),
  mockToastSuccess: vi.fn(),
  mockToastError: vi.fn(),
}));

vi.mock("firebase/auth", () => ({
  signOut: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../firebase.js", () => ({
  auth: null,
}));

vi.mock("react-hot-toast", () => ({
  default: {
    success: mockToastSuccess,
    error: mockToastError,
  },
}));

vi.mock("../components/common/FloatingAssistant.jsx", () => ({
  default: () => null,
}));

vi.mock("../components/Preferences", () => ({
  default: () => <div data-testid="learning-preferences" />,
}));

const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => JSON.stringify(body),
  json: async () => body,
  headers: { get: () => null },
});

const renderSettingsPage = () =>
  render(
    <HelmetProvider>
      <MemoryRouter>
        <ThemeProvider>
          <AuthProvider>
            <Settings />
          </AuthProvider>
        </ThemeProvider>
      </MemoryRouter>
    </HelmetProvider>,
  );

describe("Supported locale metadata and fallback handling", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("exposes only shipped supported locales and resolves variants safely", () => {
    expect(SUPPORTED_LOCALE_CODES).toEqual([
      "en",
      "es",
      "zh",
      "hi",
      "ar",
      "pt",
      "fr",
      "ru",
      "ja",
      "de",
    ]);
    expect(SUPPORTED_LOCALES).toHaveLength(10);
    expect(isSupportedLocale("ar")).toBe(true);
    expect(isSupportedLocale("ar-SA")).toBe(true);
    expect(isSupportedLocale("xx")).toBe(false);

    expect(resolveSupportedLocale("ar-EG")).toBe("ar");
    expect(resolveSupportedLocale("FR_ca")).toBe("fr");
    expect(resolveSupportedLocale("xx")).toBe(DEFAULT_LOCALE);
    expect(resolveSupportedLocale("")).toBe(DEFAULT_LOCALE);
    expect(resolveSupportedLocale(null)).toBe(DEFAULT_LOCALE);

    expect(getLocaleDirection("ar")).toBe("rtl");
    expect(getLocaleDirection("ar-SA")).toBe("rtl");
    expect(getLocaleDirection("en")).toBe("ltr");
    expect(getLocaleDirection("xx")).toBe("ltr");
  });

  it("sanitizes unsupported stored locales in localStorage to default", () => {
    localStorage.setItem("i18nextLng", "unsupported-xx");
    expect(sanitizeStoredLocale()).toBe("en");
    expect(localStorage.getItem("i18nextLng")).toBe("en");

    expect(resolvePreferredLocale({ serverLocale: "xx", storedLocale: "ar" })).toBe("en");
    expect(resolvePreferredLocale({ serverLocale: "en", storedLocale: "ar" })).toBe("ar");
  });
});

describe("Learner Language Selector and Persisted Preference UI", () => {
  let settingsStore;

  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem("token", "learner-jwt-token");
    localStorage.setItem(
      "user",
      JSON.stringify({
        id: "learner-1",
        firstName: "Asha",
        lastName: "Rao",
        email: "asha@example.com",
        role: "user",
        isProfileComplete: true,
        settings: { appearance: { theme: "light", language: "en" } },
      }),
    );

    settingsStore = {
      notifications: {
        emailNotifications: true,
        pushNotifications: true,
        courseUpdates: true,
        discussionReplies: true,
      },
      security: { twoFactorAuth: false, loginAlerts: true },
      appearance: { theme: "light", language: "en" },
    };

    mockFetch.mockImplementation(async (url, options = {}) => {
      const target = String(url);
      if (target.endsWith("/api/users/profile")) {
        return jsonResponse({
          id: "learner-1",
          firstName: "Asha",
          lastName: "Rao",
          email: "asha@example.com",
          role: "user",
          isProfileComplete: true,
          settings: settingsStore,
        });
      }
      if (target.endsWith("/api/users/settings")) {
        if (options.method === "PUT") {
          const payload = JSON.parse(options.body || "{}");
          settingsStore = {
            ...settingsStore,
            ...payload,
            appearance: {
              ...settingsStore.appearance,
              ...(payload.appearance || {}),
            },
          };
          return jsonResponse({
            message: "Settings updated successfully",
            settings: settingsStore,
          });
        }
        return jsonResponse(settingsStore);
      }
      return jsonResponse({});
    });

    vi.stubGlobal("fetch", mockFetch);
    window.matchMedia = vi.fn().mockImplementation(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    await i18n.changeLanguage("en");
  });

  afterEach(async () => {
    cleanup();
    vi.unstubAllGlobals();
    localStorage.clear();
    await i18n.changeLanguage("en");
  });

  it("lists only supported locales, switches to Arabic with RTL, persists without signing out, and survives reload", async () => {
    const firstRender = renderSettingsPage();

    const languageNavButtons = await screen.findAllByRole("button", { name: /^Language$/i });
    fireEvent.click(languageNavButtons[0]);

    const select = await screen.findByLabelText(/Interface Language/i);
    const optionValues = Array.from(select.querySelectorAll("option")).map((opt) => opt.value);
    expect(optionValues).toEqual(SUPPORTED_LOCALE_CODES);
    expect(select.value).toBe("en");

    // Verify Cancel reverts unsaved selection without saving
    fireEvent.change(select, { target: { value: "fr" } });
    expect(select.value).toBe("fr");
    fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
    expect(select.value).toBe("en");

    // Select Arabic and save
    fireEvent.change(select, { target: { value: "ar" } });
    fireEvent.click(screen.getByRole("button", { name: /Save Changes/i }));

    await waitFor(() => {
      expect(document.documentElement.dir).toBe("rtl");
      expect(document.documentElement.lang).toBe("ar");
    });

    // Visible UI labels update to Arabic and session remains intact
    expect(await screen.findByRole("heading", { name: "إعدادات اللغة" })).toBeInTheDocument();
    expect(localStorage.getItem("i18nextLng")).toBe("ar");
    expect(localStorage.getItem("token")).toBe("learner-jwt-token");
    expect(mockToastSuccess).toHaveBeenCalledWith("تم تحديث إعدادات اللغة بنجاح!");

    const putCall = mockFetch.mock.calls.find(
      ([url, opts]) => String(url).endsWith("/api/users/settings") && opts?.method === "PUT",
    );
    expect(putCall).toBeTruthy();
    expect(JSON.parse(putCall[1].body)).toEqual({ appearance: { language: "ar" } });

    // Simulate page reload where server still returns default "en" or persisted "ar"
    firstRender.unmount();
    settingsStore.appearance.language = "en";
    renderSettingsPage();

    const arabicNavButtons = await screen.findAllByRole("button", { name: "اللغة" });
    fireEvent.click(arabicNavButtons[0]);

    const reloadedSelect = await screen.findByLabelText("لغة الواجهة");
    expect(reloadedSelect.value).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
    expect(document.documentElement.lang).toBe("ar");
  });

  it("falls back safely to English LTR when the saved server locale is unsupported", async () => {
    settingsStore.appearance.language = "xx-unsupported";

    renderSettingsPage();

    const languageNavButtons = await screen.findAllByRole("button", { name: /^Language$/i });
    fireEvent.click(languageNavButtons[0]);

    const select = await screen.findByLabelText(/Interface Language/i);
    await waitFor(() => {
      expect(select.value).toBe("en");
      expect(document.documentElement.dir).toBe("ltr");
      expect(document.documentElement.lang).toBe("en");
    });
  });

  it("applies persisted user language on sign-in and falls back on unsupported sign-in locale", async () => {
    const AuthConsumer = () => {
      const { login } = useAuth();
      return (
        <div>
          <button
            type="button"
            onClick={() =>
              login({
                id: "u-es",
                email: "es@example.com",
                token: "tok-es",
                settings: { appearance: { language: "es" } },
              })
            }
          >
            Login ES
          </button>
          <button
            type="button"
            onClick={() =>
              login({
                id: "u-bad",
                email: "bad@example.com",
                token: "tok-bad",
                settings: { appearance: { language: "invalid-lang" } },
              })
            }
          >
            Login Bad
          </button>
        </div>
      );
    };

    localStorage.clear();
    render(
      <MemoryRouter>
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>
      </MemoryRouter>,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Login ES" }));
    });
    await waitFor(() => {
      expect(i18n.language).toBe("es");
      expect(document.documentElement.dir).toBe("ltr");
      expect(document.documentElement.lang).toBe("es");
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Login Bad" }));
    });
    await waitFor(() => {
      expect(i18n.language).toBe("en");
      expect(document.documentElement.dir).toBe("ltr");
      expect(document.documentElement.lang).toBe("en");
    });
  });
});
