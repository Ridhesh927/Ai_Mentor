import {
  CORRELATION_ID_HEADER,
  REQUEST_ID_HEADER,
  getRequestContext,
  resolveCorrelationId,
} from "../middleware/requestContext.js";

export function getAIServiceHeaders(
  serviceKey = process.env.AI_SERVICE_KEY,
  explicitCorrelationId = null,
) {
  if (typeof serviceKey !== "string" || !serviceKey.trim()) {
    throw new Error("AI service credential is not configured");
  }

  const headers = { "x-service-key": serviceKey.trim() };
  const context = getRequestContext();
  const correlationId =
    context?.correlationId ??
    (explicitCorrelationId ? resolveCorrelationId(explicitCorrelationId) : null);
  if (correlationId) headers[CORRELATION_ID_HEADER] = correlationId;
  if (context?.requestId) headers[REQUEST_ID_HEADER] = context.requestId;
  return headers;
}
