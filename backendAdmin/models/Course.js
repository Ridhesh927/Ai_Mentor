import { DataTypes } from "sequelize";
import { sequelize } from "../config/db.js";
import { parseCoursePrice } from "../utils/coursePrice.js";

export const COURSE_STATUSES = ["published", "disabled", "deleted"];
export const INITIAL_COURSE_STATUSES = COURSE_STATUSES.filter((status) => status !== "deleted");
export const DEFAULT_COURSE_STATUS = "published";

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
      defaultValue: DEFAULT_COURSE_STATUS,
      validate: {
        isIn: [COURSE_STATUSES],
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
