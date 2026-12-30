import { DataTypes } from "sequelize";
import { sequelize } from "../config/db.js";

const Course = sequelize.define(
  "Course",
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    title: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    category: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    categoryColor: DataTypes.STRING,
    lessons: DataTypes.STRING,
    lessonsCount: DataTypes.INTEGER,
    level: DataTypes.STRING,
    price: DataTypes.STRING,
    priceValue: {
      type: DataTypes.INTEGER,
      allowNull: false,
      validate: {
        min: 0,
      },
    },
    currency: DataTypes.STRING,
    rating: DataTypes.FLOAT,
    students: DataTypes.STRING,
    studentsCount: DataTypes.INTEGER,
    image: DataTypes.STRING,
    status: {
      type: DataTypes.STRING,
      defaultValue: "published",
      validate: {
        isIn: [["published", "disabled", "deleted"]],
      },
    },
  },
  {
    timestamps: true,
    tableName: "Courses",
    sync: { alter: false },
  },
);

export default Course;
