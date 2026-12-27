import { DataTypes } from "sequelize";
import { sequelize } from "../config/db.js";

const SupportTicketMessage = sequelize.define(
  "SupportTicketMessage",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    ticketId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: "support_tickets",
        key: "id",
      },
    },
    senderId: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: "Users",
        key: "id",
      },
    },
    senderAdminId: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: "Admins",
        key: "id",
      },
    },
    senderType: {
      type: DataTypes.ENUM("learner", "admin"),
      allowNull: false,
      defaultValue: "learner",
    },
    message: {
      type: DataTypes.TEXT,
      allowNull: false,
      validate: {
        notEmpty: true,
        len: [1, 5000],
      },
    },
  },
  {
    tableName: "support_ticket_messages",
    timestamps: true,
  }
);

export default SupportTicketMessage;
