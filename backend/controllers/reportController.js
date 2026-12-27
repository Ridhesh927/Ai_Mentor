
import { Op } from "sequelize";
import { sequelize } from "../config/db.js";
import User from "../models/User.js";
import { createNotification } from "./notificationController.js";
import AdminNotification from "../models/AdminNotification.js";
import CourseReport from "../models/CourseReport.js";
import SupportTicket from "../models/SupportTicket.js";
import SupportTicketMessage from "../models/SupportTicketMessage.js";
import { sendServerError } from "../utils/apiError.js";

export const MODERATOR_ROLES = ["admin", "superadmin"];

const DASHBOARD_MESSAGE_MAX_LENGTH = 255;

const truncate = (text, max) =>
  text.length > max ? `${text.slice(0, max - 3)}...` : text;
// --------------------------------------------------
// CREATE COURSE REPORT
// Existing course-report functionality
// --------------------------------------------------


export const createReport = async (req, res) => {
  if (!req.user || !req.user.id) {
    return res.status(401).json({
      success: false,
      error: {
        code: "UNAUTHORIZED",
        message: "User not authenticated",
        details: [],
      },
    });
  }

  const { reportType, subType, description, courseName, email, phone } = req.body;

  try {
    const report = await sequelize.transaction(async (transaction) => {
      const created = await CourseReport.create(
        {
          userId: req.user.id,
          reportType,
          subType,
          description,
          courseName: courseName || null,
          email: email || null,
          phone: phone || null,
        },
        { transaction },
      );

      const moderators = await User.findAll({
        where: { role: { [Op.in]: MODERATOR_ROLES } },
        attributes: ["id"],
        transaction,
      });

      const reporterName = req.user.name || "A user";
      const subTypeLabel = subType ? ` (${subType})` : "";
      const courseLabel = courseName ? ` for course "${courseName}"` : "";
      const descriptionLabel = description
        ? `: "${description.slice(0, 100)}${description.length > 100 ? "..." : ""}"`
        : "";
      const message = `${reporterName} reported a course issue${courseLabel}${subTypeLabel}${descriptionLabel}`;

      for (const moderator of moderators) {
        await createNotification(moderator.id, {
          title: "Course Report Submitted",
          message,
          type: "security",
          metadata: {
            reportId: created.id,
            reportType,
            subType,
            courseName,
          },
          transaction,
        });
      }

      await AdminNotification.create(
        {
          title: "Course Report Submitted",
          message: truncate(message, DASHBOARD_MESSAGE_MAX_LENGTH),
          type: "report",
        },
        { transaction },
      );

      return created;
    });

    return res.status(201).json(report);
  } catch (err) {
    return sendServerError(req, res, err, "reportController.createReport");
  }
};


export const createSupportTicket = async (req, res) => {
  if (!req.user?.id) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  const {
    subject,
    category,
    priority = "normal",
    message,
  } = req.body;

  try {
    const ticket = await sequelize.transaction(async (transaction) => {
      const newTicket = await SupportTicket.create(
        {
          requesterId: req.user.id,
          subject,
          category,
          priority,
          status: "open",
        },
        { transaction }
      );

      await SupportTicketMessage.create(
        {
          ticketId: newTicket.id,
          senderId: req.user.id,
          message,
        },
        { transaction }
      );

      const moderators = await User.findAll({
        where: {
          role: {
            [Op.in]: MODERATOR_ROLES,
          },
        },
        attributes: ["id"],
        transaction,
      });

      for (const moderator of moderators) {
        await createNotification(
          moderator.id,
          {
            title: "New Support Ticket",
            message: truncate(
              `A learner submitted a support ticket: ${subject}`,
              DASHBOARD_MESSAGE_MAX_LENGTH
            ),
            type: "system",
            metadata: {
              ticketId: newTicket.id,
              category,
              priority,
            },
            transaction,
          }
        );
      }

      return newTicket;
    });

    return res.status(201).json({
      success: true,
      message: "Support ticket created successfully",
      ticket,
    });
  } catch (error) {
    console.error("Create support ticket error:", error);

    return sendServerError(
      req,
      res,
      error,
      "reportController.createSupportTicket"
    );
  }
};

// Learners see only their own tickets.
// Staff can see all tickets.
// --------------------------------------------------

export const listSupportTickets = async (req, res) => {
  if (!req.user?.id) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  try {
    const isStaff = MODERATOR_ROLES.includes(req.user.role);

    const where = isStaff
      ? {}
      : {
          requesterId: req.user.id,
        };

    const tickets = await SupportTicket.findAll({
      where,
      include: [
        {
          model: SupportTicketMessage,
          as: "messages",
          attributes: [
            "id",
            "ticketId",
            "senderId",
            "message",
            "createdAt",
          ],
        },
      ],
      order: [
        ["createdAt", "DESC"],
        [{ model: SupportTicketMessage, as: "messages" }, "createdAt", "ASC"],
      ],
    });

    return res.status(200).json({
      success: true,
      count: tickets.length,
      tickets,
    });
  } catch (error) {
    console.error("List support tickets error:", error);

    return sendServerError(req, res, error, "reportController.listSupportTickets");
  }
};


// --------------------------------------------------
// GET SUPPORT TICKET DETAILS
// Learners can view only their own tickets.
// Staff can view all tickets.
// --------------------------------------------------

export const getSupportTicket = async (req, res) => {
  if (!req.user?.id) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  try {
    const ticket = await SupportTicket.findByPk(req.params.id, {
      include: [
        {
          model: SupportTicketMessage,
          as: "messages",
          attributes: [
            "id",
            "ticketId",
            "senderId",
            "message",
            "createdAt",
          ],
          order: [["createdAt", "ASC"]],
        },
      ],
    });

    if (!ticket) {
      return res.status(404).json({
        success: false,
        message: "Support ticket not found",
      });
    }

    const isStaff = MODERATOR_ROLES.includes(req.user.role);
    const isRequester = ticket.requesterId === req.user.id;

    if (!isStaff && !isRequester) {
      return res.status(403).json({
        success: false,
        message: "You are not allowed to view this ticket",
      });
    }

    return res.status(200).json({
      success: true,
      ticket,
    });
  } catch (error) {
    console.error("Get support ticket error:", error);
    return sendServerError(req, res, error, "reportController.getSupportTicket");
  }
};

// --------------------------------------------------
// REPLY TO SUPPORT TICKET
// Learners can reply to their own tickets.
// Authorized staff can reply to tickets.
// --------------------------------------------------

export const replyToSupportTicket = async (req, res) => {
  if (!req.user?.id) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  const { message } = req.body;

  try {
    const ticket = await SupportTicket.findByPk(req.params.id);

    if (!ticket) {
      return res.status(404).json({
        success: false,
        message: "Support ticket not found",
      });
    }

    const isStaff = MODERATOR_ROLES.includes(req.user.role);
    const isRequester = ticket.requesterId === req.user.id;

    if (!isStaff && !isRequester) {
      return res.status(403).json({
        success: false,
        message: "You are not allowed to reply to this ticket",
      });
    }

    if (ticket.status === "closed") {
      return res.status(400).json({
        success: false,
        message: "Cannot reply to a closed ticket",
      });
    }

    const reply = await SupportTicketMessage.create({
      ticketId: ticket.id,
      senderId: req.user.id,
      message,
    });

    if (isStaff) {
      await ticket.update({
        status: "waiting_for_learner",
      });

      await createNotification(ticket.requesterId, {
        title: "Support Ticket Response",
        message: truncate(
          `Support staff replied to your ticket: ${ticket.subject}`,
          255
        ),
        type: "system",
        metadata: {
          ticketId: ticket.id,
        },
      });
    } else {
      await ticket.update({
        status: "open",
      });

      const moderators = await User.findAll({
        where: {
          role: {
            [Op.in]: MODERATOR_ROLES,
          },
        },
        attributes: ["id"],
      });

      for (const moderator of moderators) {
        await createNotification(moderator.id, {
          title: "New Support Ticket Reply",
          message: truncate(
            `A learner replied to ticket: ${ticket.subject}`,
            255
          ),
          type: "system",
          metadata: {
            ticketId: ticket.id,
          },
        });
      }
    }

    return res.status(201).json({
      success: true,
      message: "Reply submitted successfully",
      reply,
      ticket,
    });
  } catch (error) {
    console.error("Reply to support ticket error:", error);
    return sendServerError(req, res, error, "reportController.replyToSupportTicket");
  }
};


// --------------------------------------------------
// UPDATE SUPPORT TICKET STATUS
// Only authorized staff can update ticket status.
// --------------------------------------------------

export const updateSupportTicketStatus = async (req, res) => {
  if (!req.user?.id) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  const isStaff = MODERATOR_ROLES.includes(req.user.role);

  if (!isStaff) {
    return res.status(403).json({
      success: false,
      message: "Only authorized staff can update ticket status",
    });
  }

  const { status } = req.body;

  const allowedTransitions = {
    open: ["in_progress", "resolved", "closed"],
    in_progress: ["waiting_for_learner", "resolved", "closed"],
    waiting_for_learner: ["in_progress", "resolved", "closed"],
    resolved: ["open", "closed"],
    closed: [],
  };

  try {
    const ticket = await SupportTicket.findByPk(req.params.id);

    if (!ticket) {
      return res.status(404).json({
        success: false,
        message: "Support ticket not found",
      });
    }

    if (!allowedTransitions[ticket.status]?.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot change ticket status from ${ticket.status} to ${status}`,
      });
    }

    await ticket.update({
      status,
      assignedStaffId: ticket.assignedStaffId || req.user.id,
    });

    await createNotification(ticket.requesterId, {
      title: "Support Ticket Status Updated",
      message: truncate(
        `Your ticket "${ticket.subject}" is now ${status.replaceAll("_", " ")}.`,
        255
      ),
      type: "system",
      metadata: {
        ticketId: ticket.id,
        status,
      },
    });

    return res.status(200).json({
      success: true,
      message: "Ticket status updated successfully",
      ticket,
    });
  } catch (error) {
    console.error("Update support ticket status error:", error);
    return sendServerError(req, res, error, "reportController.updateSupportTicketStatus");
  }
};
