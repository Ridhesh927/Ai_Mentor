import uploadAssignmentFile from "../middleware/assignmentUpload.js";
import express from "express";
import {
  getCourses,
  getCourseById,
  getCourseLearningData,
  getStatsCards,
  getMyCourses,
  addCourse,
  deleteCourse,
  updateLessonVideo,
  addSubtopics,
  addLessons,
  addModules,
  generateCourseSyllabusWithAI,
  getRecommendedCourses,
} from "../controllers/courseController.js";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/authMiddleware.js";
import {
  protectAdmin,
  anyAdmin,
} from "../middleware/adminAuthMiddleware.js";
import validate from "../middleware/validate.js";
import {
  addCourseSchema,
  addModulesSchema,
  addLessonsSchema,
  updateLessonVideoSchema,
  addSubtopicsSchema,
  getCoursesQuerySchema,
} from "../schemas/courseSchema.js";
import { syllabusGenerationLimiter } from "../middleware/aiRateLimiter.js";
import feedbackRoutes from "./feedbackRoutes.js";
import {
  createAssignment,
  getCourseAssignments,
  submitAssignment,
  getMyAssignmentSubmissions,
  getAssignmentSubmissions,
  reviewAssignmentSubmission,
  getAdminCourseAssignments,
} from "../controllers/assignmentController.js";
const router = express.Router();

/* =======================
   FIXED ORDER (IMPORTANT)
======================= */

// PUBLIC
router.route("/").get(validate({ query: getCoursesQuerySchema }), getCourses);

// PROTECTED (KEEP BEFORE :id)
router.route("/my-courses").get(protect, validate({ query: getCoursesQuerySchema }), getMyCourses);
router.route("/stats/cards").get(protect, getStatsCards);
router.route("/recommendations").get(protect, getRecommendedCourses);
// COURSE LEARNING
router.route("/:id/learning").get(protect, getCourseLearningData);
// ASSIGNMENT ROUTES

// Learner: view assignments
router
  .route("/:courseId/assignments")
  .get(protect, getCourseAssignments);

// Admin: create assignment
router
  .route("/:courseId/assignments")
  .post(protectAdmin, anyAdmin, createAssignment);

  // Admin: View all assignments for a course
router
  .route("/admin/:courseId/assignments")
  .get(protectAdmin, anyAdmin, getAdminCourseAssignments);
// Learner: submit assignment
router
  .route("/:courseId/assignments/:assignmentId/submissions")
  .post(protect, uploadAssignmentFile, submitAssignment);
// Learner: view own submissions
router
  .route("/:courseId/assignments/:assignmentId/my-submissions")
  .get(protect, getMyAssignmentSubmissions);

// Admin: view all submissions
router
  .route("/admin/:courseId/assignments/:assignmentId/submissions")
  .get(protectAdmin, anyAdmin, getAssignmentSubmissions);

// Admin: review submission
router
  .route("/admin/:courseId/assignments/:assignmentId/submissions/:submissionId/review")
  .put(protectAdmin, anyAdmin, reviewAssignmentSubmission);
// DYNAMIC (ALWAYS LAST)
router.route("/:id").get(getCourseById);

// ADMIN (PROTECTED + ADMIN ONLY)
router.route("/").post(protect, admin, validate(addCourseSchema), addCourse);
router.route("/:id").delete(protect, admin, deleteCourse);
router
  .route("/:id/generate-syllabus")
  .post(protect, admin, syllabusGenerationLimiter, generateCourseSyllabusWithAI);
router.route("/:courseId/modules").post(protect, admin, validate(addModulesSchema), addModules);
router
  .route("/:courseId/modules/:moduleId/lessons")
  .post(protect, admin, validate(addLessonsSchema), addLessons);
router
  .route("/:courseId/lessons/:lessonId/video")
  .put(protect, admin, validate(updateLessonVideoSchema), updateLessonVideo);
router
  .route("/:courseId/subtopics")
  .post(protect, admin, validate(addSubtopicsSchema), addSubtopics);

// FEEDBACK (nested)
router.use("/:courseId/feedback", feedbackRoutes);

export default router;
