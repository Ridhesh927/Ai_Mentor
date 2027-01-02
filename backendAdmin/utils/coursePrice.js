const NON_NEGATIVE_DECIMAL_PATTERN = /^\d+(?:\.\d+)?$/;
const NEGATIVE_DECIMAL_PATTERN = /^-\d+(?:\.\d+)?$/;

/**
 * Parse and validate a course price as a finite non-negative decimal number.
 * Preserves explicit zero and (when allowed) the omitted-price default of 0,
 * while rejecting null, blanks, negatives, non-finite values, and partial numbers.
 */
export const parseCoursePrice = (value, { allowUndefined = true } = {}) => {
  if (value === undefined) {
    if (allowUndefined) {
      return { ok: true, value: 0 };
    }
    return { ok: false, message: "Price value is required" };
  }

  if (value === null) {
    return { ok: false, message: "Price value cannot be null" };
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return { ok: false, message: "Price value must be a finite non-negative number" };
    }
    if (value < 0) {
      return { ok: false, message: "Price value cannot be negative" };
    }
    return { ok: true, value: value === 0 ? 0 : value };
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) {
      return { ok: false, message: "Price value cannot be blank" };
    }
    if (!NON_NEGATIVE_DECIMAL_PATTERN.test(trimmed)) {
      if (NEGATIVE_DECIMAL_PATTERN.test(trimmed)) {
        return { ok: false, message: "Price value cannot be negative" };
      }
      return { ok: false, message: "Price value must be a finite non-negative decimal" };
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      return { ok: false, message: "Price value must be a finite non-negative number" };
    }
    return { ok: true, value: parsed === 0 ? 0 : parsed };
  }

  return { ok: false, message: "Price value must be a finite non-negative number" };
};
