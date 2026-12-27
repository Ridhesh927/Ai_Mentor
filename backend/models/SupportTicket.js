
import { DataTypes } from "sequelize";
import { sequelize } from "../config/db.js";
import User from "./User.js";

const SupportTicket = sequelize.define(
  "SupportTicket",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    requesterId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: User,
        key: "id",
      },
    },
    assignedStaffId: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: User,
        key: "id",
      },
    },
    assignedAdminId: {
  type: DataTypes.UUID,
  allowNull: true,
  references: {
    model: "Admins",
    key: "id",
  },
    },
    subject: {
      type: DataTypes.STRING(150),
      allowNull: false,
      validate: {
        notEmpty: true,
        len: [3, 150],
      },
    },
    category: {
      type: DataTypes.ENUM(
        "technical",
        "account",
        "course",
        "payment",
        "other"
      ),
      allowNull: false,
    },
    priority: {
      type: DataTypes.ENUM("low", "normal", "high", "urgent"),
      allowNull: false,
      defaultValue: "normal",
    },
    status: {
      type: DataTypes.ENUM(
        "open",
        "in_progress",
        "waiting_for_learner",
        "resolved",
        "closed"
      ),
      allowNull: false,
      defaultValue: "open",
    },
  },
  {
    tableName: "support_tickets",
    timestamps: true,
  }
);

export default SupportTicket;
