
"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();

    if (!tables.includes("support_tickets")) {
      await queryInterface.createTable("support_tickets", {
        id: {
          type: Sequelize.UUID,
          primaryKey: true,
          allowNull: false,
        },
        requesterId: {
          type: Sequelize.UUID,
          allowNull: false,
          references: { model: "Users", key: "id" },
          onDelete: "CASCADE",
        },
        assignedStaffId: {
          type: Sequelize.UUID,
          allowNull: true,
          references: { model: "Users", key: "id" },
          onDelete: "SET NULL",
        },
        subject: {
          type: Sequelize.STRING(150),
          allowNull: false,
        },
        category: {
          type: Sequelize.ENUM(
            "technical",
            "account",
            "course",
            "payment",
            "other"
          ),
          allowNull: false,
        },
        priority: {
          type: Sequelize.ENUM("low", "normal", "high", "urgent"),
          allowNull: false,
          defaultValue: "normal",
        },
        status: {
          type: Sequelize.ENUM(
            "open",
            "in_progress",
            "waiting_for_learner",
            "resolved",
            "closed"
          ),
          allowNull: false,
          defaultValue: "open",
        },
        createdAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
        updatedAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
      });
    }

    const updatedTables = await queryInterface.showAllTables();

    if (!updatedTables.includes("support_ticket_messages")) {
      await queryInterface.createTable("support_ticket_messages", {
        id: {
          type: Sequelize.UUID,
          primaryKey: true,
          allowNull: false,
        },
        ticketId: {
          type: Sequelize.UUID,
          allowNull: false,
          references: { model: "support_tickets", key: "id" },
          onDelete: "CASCADE",
        },
        senderId: {
          type: Sequelize.UUID,
          allowNull: false,
          references: { model: "Users", key: "id" },
          onDelete: "CASCADE",
        },
        message: {
          type: Sequelize.TEXT,
          allowNull: false,
        },
        createdAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
        updatedAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable("support_ticket_messages");
    await queryInterface.dropTable("support_tickets");
  },
};
