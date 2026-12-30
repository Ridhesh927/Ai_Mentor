
import { DataTypes } from "sequelize";
import { sequelize } from "../config/db.js";

const AssignmentSubmission = sequelize.define(
  "AssignmentSubmission",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    assignmentId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    userId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    assetType: {
      type: DataTypes.ENUM("file", "link"),
      allowNull: false,
    },
    assetUrl: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    assetPublicId: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    status: {
      type: DataTypes.ENUM(
        "submitted",
        "accepted",
        "revision_requested",
        "rejected",
      ),
      allowNull: false,
      defaultValue: "submitted",
    },
    feedback: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    reviewerId: {
      type: DataTypes.UUID,
      allowNull: true,
    },
    submittedAt: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    reviewedAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    timestamps: true,
    tableName: "AssignmentSubmissions",
    indexes: [
      {
        fields: ["assignmentId", "userId"],
      },
    ],
  },
);

export default AssignmentSubmission;
