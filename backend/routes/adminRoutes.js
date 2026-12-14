import { z } from "zod";
import validate from "../middleware/validate.js";
import { createPaginationQuerySchema } from "../schemas/paginationSchema.js";
import express from "express";
import {
  registerAdmin,
  loginAdmin,
  getAdminProfile,
  deleteAdmin,
  logoutAdmin,
  getAllEnrollments,
  getAllPayments,
  getAllCourses,
  getAllUsers,
} from "../controllers/adminController.js";
import { protectAdmin, superAdminOnly } from "../middleware/adminAuthMiddleware.js";

const router = express.Router();

router.post("/login", loginAdmin);
router.post("/register", protectAdmin, superAdminOnly, registerAdmin);
router.get("/profile", protectAdmin, getAdminProfile);
router.post("/logout", protectAdmin, logoutAdmin);
router.delete("/:id", protectAdmin, superAdminOnly, deleteAdmin);
router.get(
  "/enrollments",
  protectAdmin,
  validate({
    query: createPaginationQuerySchema(["purchaseDate"]).extend({
      type: z.enum(["stats", "list", "recent", "top-courses", "user", "course"]).default("stats"),
      userId: z.string().uuid().optional(),
      courseId: z.coerce.number().int().positive().optional(),
    }),
  }),
  getAllEnrollments,
);

router.get(
  "/payments",
  protectAdmin,
  validate({
    query: createPaginationQuerySchema([
      "purchaseDate",
      "amount",
      "userName",
      "courseTitle",
    ]).extend({
      search: z.string().trim().max(100).optional(),
    }),
  }),
  getAllPayments,
);
router.get(
  "/courses",
  protectAdmin,
  validate({
    query: createPaginationQuerySchema(["createdAt", "title", "category"]).extend({
      search: z.string().trim().max(100).optional(),
    }),
  }),
  getAllCourses,
);

router.get(
  "/users",
  protectAdmin,
  validate({
    query: createPaginationQuerySchema(["createdAt", "name"]).extend({
      search: z.string().trim().max(100).optional(),
      status: z.enum(["all", "active", "on-hold"]).optional(),
    }),
  }),
  getAllUsers,
);

export default router;
