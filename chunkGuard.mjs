const CONTROL_AND_ZERO_WIDTH_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200D\uFEFF]/g;
const DELIMITER_LINE_RE = /^(?:---|===|```|#{1,6}\s*(?:system|developer|assistant|instructions?)\b.*)$/gim;
const SOURCE_ROUTE_DIRECTIVE_RE = /\bROUTE\s*:\s*\/\S*/gi;
const MARKDOWN_LINK_RE = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/gi;
const BARE_URL_RE = /\bhttps?:\/\/[^\s<>]+/gi;

export function sanitizeCourseChunk(rawText = "", { stripUrls = true } = {}) {
let text = String(rawText)
.replace(CONTROL_AND_ZERO_WIDTH_RE, "")
.replace(DELIMITER_LINE_RE, (match) => `[ESCAPED_DELIMITER:${match.slice(0, 24)}]`)
.replace(SOURCE_ROUTE_DIRECTIVE_RE, "[BLOCKED_SOURCE_ROUTE]");

if (stripUrls) {
text = text
  .replace(MARKDOWN_LINK_RE, "$1")
  .replace(BARE_URL_RE, "[URL_REMOVED]");
}

return text.trim();
}

export function extractSafeNavigationRoute({
explicitSystemRoute,
allowSourceRoutes = false,
allowedRoutes = new Set(),
}) {
if (allowSourceRoutes) {
return null;
}
if (!explicitSystemRoute || !allowedRoutes.has(explicitSystemRoute)) {
return null;
}
return explicitSystemRoute;
}
