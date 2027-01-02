import { DataTypes } from "sequelize";
import { sequelize } from "../config/db.js";
import { parseCoursePrice } from "../utils/coursePrice.js";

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
      type: DataTypes.FLOAT,
      allowNull: false,
      defaultValue: 0,
      set(value) {
        const result = parseCoursePrice(value, { allowUndefined: false });
        this.setDataValue("priceValue", result.ok ? result.value : value);
      },
      validate: {
        isFiniteNonNegative(value) {
          const result = parseCoursePrice(value, { allowUndefined: false });
          if (!result.ok) {
            throw new Error(result.message);
          }
        },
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
