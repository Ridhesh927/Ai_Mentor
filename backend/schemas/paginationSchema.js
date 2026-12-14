import { z } from "zod";
import { DEFAULT_PAGE, DEFAULT_LIMIT, MAX_LIMIT } from "../utils/pagination.js";

export const createPaginationQuerySchema = (sortFields = []) =>
  z.object({
    page: z.coerce
      .number()
      .int("Page must be an integer")
      .min(1, "Page must be at least 1")
      .default(DEFAULT_PAGE),

    limit: z.coerce
      .number()
      .int("Limit must be an integer")
      .min(1, "Limit must be at least 1")
      .max(MAX_LIMIT, `Limit cannot exceed ${MAX_LIMIT}`)
      .default(DEFAULT_LIMIT),

    sort: sortFields.length
      ? z.enum(sortFields).optional()
      : z.string().optional(),

    order: z.enum(["ASC", "DESC"]).default("DESC"),
  });
