import express from "express";
import { z } from "zod";
import {
  getCourseCommunityStats,
  getCourseDiscussions,
  getGlobalDiscussions,
  createCommunityPost,
  editCommunityPost,
  deleteCommunityPost,
  likeCommunityPost,
  dislikeCommunityPost,
  replyCommunityPost,
  getAllCoursePosts,
  reportContent,
  getReports,
  moderateReport,
  unhideContent,
  editReply,
  deleteReply,
} from "../controllers/communityController.js";
import { protect, admin } from "../middleware/authMiddleware.js";
import validate from "../middleware/validate.js";
import { createPaginationQuerySchema } from "../schemas/paginationSchema.js";
import {
  createPostSchema,
  editPostSchema,
  replySchema,
  editReplySchema,
  reportContentSchema,
  moderateReportSchema,
} from "../schemas/communitySchema.js";

const router = express.Router();

/* =======================
   REPORTS / MODERATION (must be before /:id routes)
======================= */
router.get("/reports", protect, admin, validate({ query: createPaginationQuerySchema(["createdAt"]) }), getReports);
router.put("/reports/:reportId", protect, admin, validate(moderateReportSchema), moderateReport);

/* =======================
   COURSE COMMUNITY
======================= */
// List courses with post counts
router.get("/courses", protect, getCourseCommunityStats);

// Get all course-type posts (for the 2-column grid)
router.get("/course-posts", protect, validate({ query: createPaginationQuerySchema(["popular"]) }), getAllCoursePosts);

// Get posts for a specific course
router.get("/course/:courseId", protect, validate({ query: createPaginationQuerySchema(["popular"]) }), getCourseDiscussions);

/* =======================
   GLOBAL COMMUNITY
======================= */
router.get("/global", protect, validate({ query: createPaginationQuerySchema(["popular"]).extend({ category: z.string().optional() }) }), getGlobalDiscussions);

/* =======================
   CRUD
======================= */
router.post("/", protect, validate(createPostSchema), createCommunityPost);
router.put("/:id", protect, validate(editPostSchema), editCommunityPost);
router.delete("/:id", protect, deleteCommunityPost);
router.put("/:id/like", protect, likeCommunityPost);
router.put("/:id/dislike", protect, dislikeCommunityPost);
router.post("/:id/reply", protect, validate(replySchema), replyCommunityPost);
router.put("/:id/reply/:replyId", protect, validate(editReplySchema), editReply);
router.delete("/:id/reply/:replyId", protect, deleteReply);
router.put("/:id/unhide", protect, admin, unhideContent);
router.post("/:id/report", protect, validate(reportContentSchema), reportContent);

export default router;
