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
    title: DataTypes.STRING,
    category: DataTypes.STRING,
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
