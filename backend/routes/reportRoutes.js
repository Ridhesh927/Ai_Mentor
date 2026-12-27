
import express from "express";

import {
  createReport,
  createSupportTicket,
  listSupportTickets,
  getSupportTicket,
  replyToSupportTicket,
  updateSupportTicketStatus,
} from "../controllers/reportController.js";

import { protect } from "../middleware/authMiddleware.js";
import validate from "../middleware/validate.js";

import { createReportSchema } from "../schemas/reportSchema.js";

import {
  createSupportTicketSchema,
  supportTicketMessageSchema,
  updateSupportTicketStatusSchema,
  supportTicketIdSchema,
} from "../schemas/supportTicketSchema.js";

const router = express.Router();

// --------------------------------------------------
// EXISTING COURSE REPORT ROUTE
// --------------------------------------------------

router.post(
  "/",
  protect,
  validate(createReportSchema),
  createReport
);

// --------------------------------------------------
// SUPPORT TICKET ROUTES
// --------------------------------------------------

// Create a new support ticket
router.post(
  "/tickets",
  protect,
  validate(createSupportTicketSchema),
  createSupportTicket
);

// Get all tickets belonging to the learner,
// or all tickets for authorized staff
router.get(
  "/tickets",
  protect,
  listSupportTickets
);

// Get details of a specific ticket
router.get(
  "/tickets/:id",
  protect,
  validate({
    params: supportTicketIdSchema,
  }),
  getSupportTicket
);

// Reply to a support ticket
router.post(
  "/tickets/:id/messages",
  protect,
  validate({
    params: supportTicketIdSchema,
    body: supportTicketMessageSchema,
  }),
  replyToSupportTicket
);

// Update ticket status (authorized staff only)
router.patch(
  "/tickets/:id/status",
  protect,
  validate({
    params: supportTicketIdSchema,
    body: updateSupportTicketStatusSchema,
  }),
  updateSupportTicketStatus
);

export default router;
