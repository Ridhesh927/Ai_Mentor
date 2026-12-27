
import { z } from "zod";

export const createSupportTicketSchema = z.object({
  subject: z
    .string()
    .trim()
    .min(3, "Subject must contain at least 3 characters")
    .max(150, "Subject cannot exceed 150 characters"),

  category: z.enum(["technical", "account", "course", "payment", "other"]),

  priority: z.enum(["low", "normal", "high", "urgent"]).optional(),

  message: z
    .string()
    .trim()
    .min(1, "Message is required")
    .max(5000, "Message cannot exceed 5000 characters"),
});

export const supportTicketMessageSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Message is required")
    .max(5000, "Message cannot exceed 5000 characters"),
});

export const updateSupportTicketStatusSchema = z.object({
  status: z.enum([
    "open",
    "in_progress",
    "waiting_for_learner",
    "resolved",
    "closed",
  ]),
});

export const supportTicketIdSchema = z.object({
  id: z.string().uuid("Invalid support ticket ID"),
});
