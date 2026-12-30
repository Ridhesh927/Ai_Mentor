
import { DataTypes } from "sequelize";
import { sequelize } from "../config/db.js";

const Assignment = sequelize.define(
  "Assignment",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    courseId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    lessonId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    title: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: {
        notEmpty: true,
      },
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    dueAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    allowedFileTypes: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: ["pdf", "doc", "docx", "zip"],
    },
    maxFileSizeMB: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 10,
      validate: {
        min: 1,
        max: 50,
      },
    },
    createdBy: {
      type: DataTypes.UUID,
      allowNull: false,
    },
  },
  {
    timestamps: true,
    tableName: "Assignments",
    sync: { alter: false },
  },
);

export default Assignment;
