import { detectNavigation } from "./navigationService.js";

export const detectIntent = (message) => {
  const text = message.trim().toLowerCase();
  const route = detectNavigation(text);
  if (route && !/^(?:show|show me) my (?:preferences|courses|settings)[?.!]*$/.test(text)) {
    return { type: "navigation", route };
  }

  // =========================
  // INFORMATION INTENTS FIRST
  // =========================

  if (
    text.includes("enrolled course") ||
    text.includes("my courses") ||
    text.includes("courses enrolled") ||
    text.includes("what courses am i enrolled in") ||
    text.includes("which courses am i enrolled in")
  ) {
    return {
      type: "course_info",
    };
  }

  if (
    text.includes("my preferences") ||
    text.includes("what are my preferences") ||
    text.includes("show my preferences") ||
    text.includes("what is my learning goal") ||
    text.includes("show my learning goal") ||
    text.includes("what is my learning style") ||
    text.includes("show my learning style") ||
    text.includes("what is my experience level") ||
    text.includes("show my experience level")
  ) {
    return {
      type: "preference_info",
    };
  }

  if (
    text.includes("my settings") ||
    text.includes("show my settings") ||
    text.includes("what are my settings") ||
    text.includes("current language setting") ||
    text.includes("what language is my app set to")
  ) {
    return {
      type: "settings_info",
    };
  }

  if (
    /^(?:(?:show|check|view) )?(?:my )?progress[?.!]*$/.test(text) ||
    text.includes("how am i doing") ||
    text.includes("completed lessons") ||
    text.includes("learning progress") ||
    text.includes("course progress")
  ) {
    return {
      type: "progress_info",
    };
  }

  if (
    text.includes("current lesson") ||
    text.includes("where was i") ||
    text.includes("continue learning")
  ) {
    return {
      type: "current_lesson",
    };
  }

  return { type: "ai" };
};
