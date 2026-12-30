import uploadAssignmentToCloudinary from "../services/assignmentUploadService.js";
import { Op } from "sequelize";

import {
  Assignment,
  AssignmentSubmission,
  Course,
  Lesson,
  Module,
  User,
} from "../models/modelAssociations.js";

import { sequelize } from "../config/db.js";
import { createNotification } from "./notificationController.js";
const isValidFileSignature = (file) => {
  const buffer = file.buffer;
  const extension = file.originalname.split(".").pop().toLowerCase();

  if (extension === "pdf") {
    return buffer.subarray(0, 5).toString() === "%PDF-";
  }

  if (extension === "doc") {
    return buffer.subarray(0, 8).equals(
      Buffer.from("D0CF11E0A1B11AE1", "hex"),
    );
  }

  if (["docx", "zip"].includes(extension)) {
    return (
      buffer.subarray(0, 4).equals(Buffer.from("504B0304", "hex")) ||
      buffer.subarray(0, 4).equals(Buffer.from("504B0506", "hex")) ||
      buffer.subarray(0, 4).equals(Buffer.from("504B0708", "hex"))
    );
  }

  return false;
};
export const createAssignment = async (req, res, next) => {
  try {
    const { courseId } = req.params;
    const {
      lessonId,
      title,
      description,
      dueAt,
      allowedFileTypes,
      maxFileSizeMB,
    } = req.body;

    if (!title?.trim() || !description?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Title and description are required.",
      });
    }

    const course = await Course.findByPk(courseId);

    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found.",
      });
    }

    if (lessonId) {
  const lesson = await Lesson.findByPk(lessonId);

  if (!lesson) {
    return res.status(400).json({
      success: false,
      message: "Invalid lesson for this course.",
    });
  }

  const module = await Module.findByPk(lesson.moduleId);

  if (!module || Number(module.courseId) !== Number(courseId)) {
    return res.status(400).json({
      success: false,
      message: "Invalid lesson for this course.",
    });
  }
}

    if (dueAt && Number.isNaN(Date.parse(dueAt))) {
      return res.status(400).json({
        success: false,
        message: "Invalid assignment deadline.",
      });
    }

    const assignment = await Assignment.create({
      courseId: Number(courseId),
      lessonId: lessonId || null,
      title: title.trim(),
      description: description.trim(),
      dueAt: dueAt || null,
      allowedFileTypes: allowedFileTypes || ["pdf", "doc", "docx", "zip"],
      maxFileSizeMB: maxFileSizeMB || 10,
      createdBy: req.admin.id,
    });

    return res.status(201).json({
      success: true,
      message: "Assignment created successfully.",
      assignment,
    });
  } catch (error) {
    next(error);
  }
};

export const getCourseAssignments = async (req, res, next) => {
  try {
    const { courseId } = req.params;
    const user = req.user;

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    const isEnrolled = user.purchasedCourses?.some(
      (course) => Number(course.courseId) === Number(courseId),
    );

    if (!isEnrolled) {
      return res.status(403).json({
        success: false,
        message: "You must be enrolled in this course to view assignments.",
      });
    }

    const assignments = await Assignment.findAll({
      where: { courseId: Number(courseId) },
      order: [["createdAt", "DESC"]],
      attributes: {
        exclude: ["createdBy"],
      },
    });

    return res.status(200).json({
      success: true,
      total: assignments.length,
      assignments,
    });
  } catch (error) {
    next(error);
  }
};
// Admin: Get all assignments for a course
export const getAdminCourseAssignments = async (req, res, next) => {
  try {
    const { courseId } = req.params;

    const course = await Course.findByPk(courseId);

    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found.",
      });
    }

    const assignments = await Assignment.findAll({
      where: { courseId },
      order: [["createdAt", "DESC"]],
    });

    return res.status(200).json({
      success: true,
      total: assignments.length,
      assignments,
    });
  } catch (error) {
    next(error);
  }
};
export const getAssignmentSubmissions = async (req, res, next) => {
  try {
    const { courseId, assignmentId } = req.params;

    const assignment = await Assignment.findOne({
      where: {
        id: assignmentId,
        courseId: Number(courseId),
      },
    });

    if (!assignment) {
      return res.status(404).json({
        success: false,
        message: "Assignment not found.",
      });
    }

    const submissions = await AssignmentSubmission.findAll({
      where: { assignmentId },
      include: [
        {
          model: User,
          as: "learner",
          attributes: ["id", "name", "email"],
        },
      ],
      order: [["submittedAt", "DESC"]],
    });

    return res.status(200).json({
      success: true,
      total: submissions.length,
      submissions,
    });
  } catch (error) {
    next(error);
  }
};

export const submitAssignment = async (req, res, next) => {
  let uploadedFile = null;

  try {
    const { courseId, assignmentId } = req.params;
    const userId = req.user.id;
    if (req.file && req.body.assetUrl) {
  return res.status(400).json({
    success: false,
    message: "Submit either a file or a link, not both.",
  });
}
    const assignment = await Assignment.findOne({
      where: {
        id: assignmentId,
        courseId: Number(courseId),
      },
    });

    if (!assignment) {
      return res.status(404).json({
        success: false,
        message: "Assignment not found.",
      });
    }

    const isEnrolled = req.user.purchasedCourses?.some(
      (course) => Number(course.courseId) === Number(courseId),
    );

    if (!isEnrolled) {
      return res.status(403).json({
        success: false,
        message: "You must be enrolled to submit this assignment.",
      });
    }

    if (assignment.dueAt && new Date() > new Date(assignment.dueAt)) {
      return res.status(400).json({
        success: false,
        message: "Assignment deadline has passed.",
      });
    }

    const previousSubmission = await AssignmentSubmission.findOne({
      where: { assignmentId, userId },
      order: [["submittedAt", "DESC"]],
    });

    if (
      previousSubmission &&
      previousSubmission.status !== "revision_requested"
    ) {
      return res.status(409).json({
        success: false,
        message: "A submission already exists for this assignment.",
      });
    }

    let assetType;
    let assetUrl;
    let assetPublicId = null;

    if (req.file) {
      assetType = "file";

      const extension = req.file.originalname
        .split(".")
        .pop()
        .toLowerCase();

      const allowedTypes = assignment.allowedFileTypes || [
        "pdf",
        "doc",
        "docx",
        "zip",
      ];

      if (!allowedTypes.includes(extension)) {
        return res.status(400).json({
          success: false,
          message: "This file type is not allowed.",
        });
      }
      if (!isValidFileSignature(req.file)) {
  return res.status(400).json({
    success: false,
    message: "File content does not match its extension.",
  });
}

      const maxSize = assignment.maxFileSizeMB * 1024 * 1024;

      if (req.file.size > maxSize) {
        return res.status(400).json({
          success: false,
          message: `File size must not exceed ${assignment.maxFileSizeMB} MB.`,
        });
      }

      uploadedFile = await uploadAssignmentToCloudinary(req.file);

      assetUrl = uploadedFile.secure_url;
      assetPublicId = uploadedFile.public_id;
    } else {
      assetType = "link";

      const submittedUrl = req.body.assetUrl;

      if (!submittedUrl || typeof submittedUrl !== "string") {
        return res.status(400).json({
          success: false,
          message: "Please provide a submission link or upload a file.",
        });
      }

      let parsedUrl;

      try {
        parsedUrl = new URL(submittedUrl);
      } catch {
        return res.status(400).json({
          success: false,
          message: "Invalid submission URL.",
        });
      }

      if (!["http:", "https:"].includes(parsedUrl.protocol)) {
        return res.status(400).json({
          success: false,
          message: "Only HTTP and HTTPS links are allowed.",
        });
      }

      assetUrl = parsedUrl.toString();
    }

    const submission = await AssignmentSubmission.create({
      assignmentId,
      userId,
      assetType,
      assetUrl,
      assetPublicId,
      status: "submitted",
      submittedAt: new Date(),
    });

    return res.status(201).json({
      success: true,
      message: "Assignment submitted successfully.",
      submission,
    });
  } catch (error) {
    if (uploadedFile?.public_id) {
      try {
        const { v2: cloudinary } = await import("cloudinary");

        await cloudinary.uploader.destroy(uploadedFile.public_id, {
          resource_type: "raw",
        });
      } catch (cleanupError) {
        console.error("Failed to clean up uploaded assignment:", cleanupError);
      }
    }

    next(error);
  }
};


export const getMyAssignmentSubmissions = async (req, res, next) => {
  try {
    const { courseId, assignmentId } = req.params;
    const userId = req.user.id;

    const assignment = await Assignment.findOne({
      where: {
        id: assignmentId,
        courseId: Number(courseId),
      },
    });

    if (!assignment) {
      return res.status(404).json({
        success: false,
        message: "Assignment not found.",
      });
    }

    const isEnrolled = req.user.purchasedCourses?.some(
      (course) => Number(course.courseId) === Number(courseId),
    );

    if (!isEnrolled) {
      return res.status(403).json({
        success: false,
        message: "You must be enrolled in this course.",
      });
    }

    const submissions = await AssignmentSubmission.findAll({
      where: {
        assignmentId,
        userId,
      },
      order: [["submittedAt", "DESC"]],
      attributes: {
        exclude: ["reviewerId"],
      },
    });

    return res.status(200).json({
      success: true,
      total: submissions.length,
      submissions,
    });
  } catch (error) {
    next(error);
  }
};

export const reviewAssignmentSubmission = async (req, res, next) => {
  try {
    const { courseId, assignmentId, submissionId } = req.params;
    const { status, feedback } = req.body;

    const allowedStatuses = [
      "accepted",
      "revision_requested",
      "rejected",
    ];

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid review status.",
      });
    }

    const assignment = await Assignment.findOne({
      where: {
        id: assignmentId,
        courseId: Number(courseId),
      },
    });

    if (!assignment) {
      return res.status(404).json({
        success: false,
        message: "Assignment not found.",
      });
    }

    const submission = await AssignmentSubmission.findOne({
      where: {
        id: submissionId,
        assignmentId,
      },
    });

    if (!submission) {
      return res.status(404).json({
        success: false,
        message: "Submission not found.",
      });
    }

    await submission.update({
      status,
      feedback: feedback?.trim() || null,
      reviewerId: req.admin.id,
      reviewedAt: new Date(),
    });
    await createNotification(submission.userId, {
  title: "Assignment Reviewed",
  message: `Your assignment "${assignment.title}" has been reviewed. Status: ${status.replaceAll("_", " ")}.`,
  type: "academic",
  metadata: {
    assignmentId,
    submissionId,
    courseId,
    status,
  },
});
    return res.status(200).json({
      success: true,
      message: "Submission reviewed successfully.",
      submission,
    });
  } catch (error) {
    next(error);
  }
};
