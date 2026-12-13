import { APP_ROUTES } from "./routeMap.js";

const destinations = new Map([
  ...Object.entries(APP_ROUTES),
  ["profile", APP_ROUTES.settings],
  ["course", APP_ROUTES.courses],
  ["watch history", APP_ROUTES.history],
  ["discussions", APP_ROUTES.community],
  ["report", APP_ROUTES.reports],
  ["theme in settings", APP_ROUTES.settings],
]);

export const detectNavigation = (message) => {
  const command = message.trim().toLowerCase().replace(/\s+/g, " ");
  const match = command.match(
    /^(?:(?:can|could|would) you )?(?:please )?(?:go to|take me to|open|show(?: me)?|browse|visit|change|navigate to) (?:my |the |a )?([a-z ]+?)(?: please)?[.!?]*$/,
  );
  return match ? (destinations.get(match[1]) ?? null) : null;
};
