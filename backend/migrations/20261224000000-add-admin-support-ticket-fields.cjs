
"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const ticketColumns = await queryInterface.describeTable(
      "support_tickets"
    );

    if (!ticketColumns.assignedAdminId) {
      await queryInterface.addColumn("support_tickets", "assignedAdminId", {
        type: Sequelize.UUID,
        allowNull: true,
        references: {
          model: "Admins",
          key: "id",
        },
        onDelete: "SET NULL",
      });
    }

    const messageColumns = await queryInterface.describeTable(
      "support_ticket_messages"
    );

    if (!messageColumns.senderAdminId) {
      await queryInterface.addColumn(
        "support_ticket_messages",
        "senderAdminId",
        {
          type: Sequelize.UUID,
          allowNull: true,
          references: {
            model: "Admins",
            key: "id",
          },
          onDelete: "SET NULL",
        }
      );
    }

    if (!messageColumns.senderType) {
      await queryInterface.addColumn(
        "support_ticket_messages",
        "senderType",
        {
          type: Sequelize.ENUM("learner", "admin"),
          allowNull: false,
          defaultValue: "learner",
        }
      );
    }

    await queryInterface.changeColumn(
      "support_ticket_messages",
      "senderId",
      {
        type: Sequelize.UUID,
        allowNull: true,
        references: {
          model: "Users",
          key: "id",
        },
        onDelete: "CASCADE",
      }
    );
  },

  async down(queryInterface, Sequelize) {
    const [result] = await queryInterface.sequelize.query(`
      SELECT COUNT(*) AS count
      FROM support_ticket_messages
      WHERE "senderId" IS NULL
         OR "senderType" = 'admin'
    `);

    if (Number(result[0].count) > 0) {
      throw new Error(
        "Cannot reverse migration: Admin messages already exist."
      );
    }

    await queryInterface.changeColumn(
      "support_ticket_messages",
      "senderId",
      {
        type: Sequelize.UUID,
        allowNull: false,
        references: {
          model: "Users",
          key: "id",
        },
        onDelete: "CASCADE",
      }
    );

    await queryInterface.removeColumn(
      "support_ticket_messages",
      "senderType"
    );

    await queryInterface.removeColumn(
      "support_ticket_messages",
      "senderAdminId"
    );

    await queryInterface.removeColumn(
      "support_tickets",
      "assignedAdminId"
    );
  },
};
