
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      await queryInterface.createTable(
        "Assignments",
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            allowNull: false,
          },
          courseId: {
            type: Sequelize.INTEGER,
            allowNull: false,
            references: {
              model: "Courses",
              key: "id",
            },
            onUpdate: "CASCADE",
            onDelete: "CASCADE",
          },
          lessonId: {
            type: Sequelize.INTEGER,
            allowNull: true,
            references: {
              model: "Lessons",
              key: "id",
            },
            onUpdate: "CASCADE",
            onDelete: "SET NULL",
          },
          title: {
            type: Sequelize.STRING,
            allowNull: false,
          },
          description: {
            type: Sequelize.TEXT,
            allowNull: false,
          },
          dueAt: {
            type: Sequelize.DATE,
            allowNull: true,
          },
          allowedFileTypes: {
            type: Sequelize.JSONB,
            allowNull: false,
            defaultValue: ["pdf", "doc", "docx", "zip"],
          },
          maxFileSizeMB: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 10,
          },
          createdBy: {
            type: Sequelize.UUID,
            allowNull: false,
            references: {
              model: "Admins",
              key: "id",
            },
            onUpdate: "CASCADE",
            onDelete: "RESTRICT",
          },
          createdAt: {
            type: Sequelize.DATE,
            allowNull: false,
          },
          updatedAt: {
            type: Sequelize.DATE,
            allowNull: false,
          },
        },
        { transaction },
      );

      await queryInterface.createTable(
        "AssignmentSubmissions",
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            allowNull: false,
          },
          assignmentId: {
            type: Sequelize.UUID,
            allowNull: false,
            references: {
              model: "Assignments",
              key: "id",
            },
            onUpdate: "CASCADE",
            onDelete: "CASCADE",
          },
          userId: {
            type: Sequelize.UUID,
            allowNull: false,
            references: {
              model: "Users",
              key: "id",
            },
            onUpdate: "CASCADE",
            onDelete: "CASCADE",
          },
          assetType: {
            type: Sequelize.ENUM("file", "link"),
            allowNull: false,
          },
          assetUrl: {
            type: Sequelize.TEXT,
            allowNull: false,
          },
          assetPublicId: {
            type: Sequelize.STRING,
            allowNull: true,
          },
          status: {
            type: Sequelize.ENUM(
              "submitted",
              "accepted",
              "revision_requested",
              "rejected",
            ),
            allowNull: false,
            defaultValue: "submitted",
          },
          feedback: {
            type: Sequelize.TEXT,
            allowNull: true,
          },
          reviewerId: {
            type: Sequelize.UUID,
            allowNull: true,
            references: {
              model: "Admins",
              key: "id",
            },
            onUpdate: "CASCADE",
            onDelete: "SET NULL",
          },
          submittedAt: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.NOW,
          },
          reviewedAt: {
            type: Sequelize.DATE,
            allowNull: true,
          },
          createdAt: {
            type: Sequelize.DATE,
            allowNull: false,
          },
          updatedAt: {
            type: Sequelize.DATE,
            allowNull: false,
          },
        },
        { transaction },
      );

      await queryInterface.addIndex(
        "Assignments",
        ["courseId"],
        { name: "assignments_course_id_idx", transaction },
      );

      await queryInterface.addIndex(
        "AssignmentSubmissions",
        ["assignmentId", "userId"],
        { name: "assignment_submissions_assignment_user_idx", transaction },
      );

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      await queryInterface.dropTable("AssignmentSubmissions", {
        transaction,
      });

      await queryInterface.dropTable("Assignments", {
        transaction,
      });

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
