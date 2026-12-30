
import { test } from "node:test";
import assert from "node:assert/strict";
import Notification from "../models/Notification.js";
import {
  Assignment,
  AssignmentSubmission,
  Course,
  Lesson,
  Module,
} from "../models/modelAssociations.js";

import {
  createAssignment,
  getCourseAssignments,
  submitAssignment,
  getMyAssignmentSubmissions,
  getAssignmentSubmissions,
  reviewAssignmentSubmission,
  getAdminCourseAssignments,
} from "../controllers/assignmentController.js";

const courseId = 7;
const assignmentId = "00000000-0000-4000-8000-000000000010";

const createResponse = () => {
  const result = { statusCode: 200, body: undefined };

  const res = {
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
  };

  return { res, result };
};

test("assignment listing controllers", async (t) => {
  const originalAssignmentFindAll = Assignment.findAll;
  const originalAssignmentFindOne = Assignment.findOne;
  const originalCourseFindByPk = Course.findByPk;
  const originalSubmissionFindAll = AssignmentSubmission.findAll;
  try {
    await t.test("enrolled learner can view course assignments", async () => {
      const assignments = [{ id: assignmentId, title: "Python Task" }];

      Assignment.findAll = async (options) => {
        assert.equal(options.where.courseId, courseId);
        assert.ok(options.attributes.exclude.includes("createdBy"));
        return assignments;
      };

      const { res, result } = createResponse();

      await getCourseAssignments(
        {
          params: { courseId: String(courseId) },
          user: {
            id: "learner-1",
            purchasedCourses: [{ courseId }],
          },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 200);
      assert.equal(result.body.success, true);
      assert.deepEqual(result.body.assignments, assignments);
    });

    await t.test("learner without enrollment receives 403", async () => {
      const { res, result } = createResponse();

      await getCourseAssignments(
        {
          params: { courseId: String(courseId) },
          user: {
            id: "learner-1",
            purchasedCourses: [],
          },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 403);
      assert.equal(result.body.success, false);
    });

    await t.test("admin can view course assignments", async () => {
      const assignments = [{ id: assignmentId, title: "Python Task" }];

      Course.findByPk = async (id) => {
        assert.equal(String(id), String(courseId));
        return { id: courseId };
      };

      Assignment.findAll = async (options) => {
        assert.equal(String(options.where.courseId), String(courseId));
        return assignments;
      };

      const { res, result } = createResponse();

      await getAdminCourseAssignments(
        { params: { courseId: String(courseId) } },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 200);
      assert.equal(result.body.total, 1);
      assert.deepEqual(result.body.assignments, assignments);
    });

    await t.test("admin can view submissions for an assignment", async () => {
      const submissions = [
        { id: "submission-1", status: "submitted" },
      ];

      Assignment.findOne = async (options) => {
        assert.equal(options.where.id, assignmentId);
        assert.equal(options.where.courseId, courseId);
        return { id: assignmentId };
      };

      AssignmentSubmission.findAll = async (options) => {
        assert.equal(options.where.assignmentId, assignmentId);
        assert.equal(options.include[0].as, "learner");
        return submissions;
      };

      const { res, result } = createResponse();

      await getAssignmentSubmissions(
        {
          params: {
            courseId: String(courseId),
            assignmentId,
          },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 200);
      assert.equal(result.body.total, 1);
      assert.deepEqual(result.body.submissions, submissions);
    });
  } finally {
    Assignment.findAll = originalAssignmentFindAll;
    Assignment.findOne = originalAssignmentFindOne;
    AssignmentSubmission.findAll =
      AssignmentSubmission.findAll === originalAssignmentFindAll
        ? AssignmentSubmission.findAll
        : AssignmentSubmission.findAll;
    Course.findByPk = originalCourseFindByPk;
  }
});

test("assignment creation controller", async (t) => {
  const originalCourseFindByPk = Course.findByPk;
  const originalAssignmentCreate = Assignment.create;

  try {
    await t.test("admin can create an assignment", async () => {
      Course.findByPk = async () => ({ id: 7 });

      Assignment.create = async (data) => {
        assert.equal(data.courseId, 7);
        assert.equal(data.title, "Python Assignment");
        assert.equal(data.description, "Complete five Python problems.");
        assert.equal(data.createdBy, "admin-1");
        return { id: assignmentId, ...data };
      };

      const { res, result } = createResponse();

      await createAssignment(
        {
          params: { courseId: "7" },
          admin: { id: "admin-1" },
          body: {
            title: " Python Assignment ",
            description: " Complete five Python problems. ",
          },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 201);
      assert.equal(result.body.success, true);
      assert.equal(result.body.assignment.title, "Python Assignment");
    });

    await t.test("rejects missing title or description", async () => {
      const { res, result } = createResponse();

      await createAssignment(
        {
          params: { courseId: "7" },
          admin: { id: "admin-1" },
          body: { title: "", description: "" },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 400);
      assert.equal(
        result.body.message,
        "Title and description are required.",
      );
    });

    await t.test("returns 404 when course does not exist", async () => {
      Course.findByPk = async () => null;

      const { res, result } = createResponse();

      await createAssignment(
        {
          params: { courseId: "999" },
          admin: { id: "admin-1" },
          body: {
            title: "Python Assignment",
            description: "Complete five problems.",
          },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 404);
      assert.equal(result.body.message, "Course not found.");
    });

    await t.test("rejects an invalid deadline", async () => {
      Course.findByPk = async () => ({ id: 7 });

      const { res, result } = createResponse();

      await createAssignment(
        {
          params: { courseId: "7" },
          admin: { id: "admin-1" },
          body: {
            title: "Python Assignment",
            description: "Complete five problems.",
            dueAt: "invalid-date",
          },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 400);
      assert.equal(
        result.body.message,
        "Invalid assignment deadline.",
      );
    });
  } finally {
    Course.findByPk = originalCourseFindByPk;
    Assignment.create = originalAssignmentCreate;
  }
});

test("learner assignment submission controller", async (t) => {
  const originalAssignmentFindOne = Assignment.findOne;
  const originalSubmissionFindOne = AssignmentSubmission.findOne;
  const originalSubmissionCreate = AssignmentSubmission.create;

  try {
    await t.test("learner can submit an assignment link", async () => {
      Assignment.findOne = async () => ({
        id: assignmentId,
        dueAt: null,
      });

      AssignmentSubmission.findOne = async () => null;

      AssignmentSubmission.create = async (data) => ({
        id: "submission-1",
        ...data,
      });

      const { res, result } = createResponse();

      await submitAssignment(
        {
          params: {
            courseId: "7",
            assignmentId,
          },
          user: {
            id: "learner-1",
            purchasedCourses: [{ courseId: 7 }],
          },
          body: {
            assetUrl: "https://github.com/learner/python-project",
          },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 201);
      assert.equal(result.body.success, true);
      assert.equal(result.body.submission.assetType, "link");
    });

    await t.test("rejects learner without enrollment", async () => {
      Assignment.findOne = async () => ({
        id: assignmentId,
        dueAt: null,
      });

      const { res, result } = createResponse();

      await submitAssignment(
        {
          params: { courseId: "7", assignmentId },
          user: {
            id: "learner-1",
            purchasedCourses: [],
          },
          body: {
            assetUrl: "https://github.com/learner/project",
          },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 403);
    });

    await t.test("returns 404 for an invalid assignment", async () => {
      Assignment.findOne = async () => null;

      const { res, result } = createResponse();

      await submitAssignment(
        {
          params: { courseId: "7", assignmentId },
          user: {
            id: "learner-1",
            purchasedCourses: [{ courseId: 7 }],
          },
          body: {
            assetUrl: "https://github.com/learner/project",
          },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 404);
    });

    await t.test("rejects an invalid submission URL", async () => {
      Assignment.findOne = async () => ({
        id: assignmentId,
        dueAt: null,
      });

      const { res, result } = createResponse();

      await submitAssignment(
        {
          params: { courseId: "7", assignmentId },
          user: {
            id: "learner-1",
            purchasedCourses: [{ courseId: 7 }],
          },
          body: {
            assetUrl: "not-a-valid-url",
          },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 400);
      assert.equal(result.body.message, "Invalid submission URL.");
    });

    await t.test("rejects duplicate submissions", async () => {
      Assignment.findOne = async () => ({
        id: assignmentId,
        dueAt: null,
      });

      AssignmentSubmission.findOne = async () => ({
        id: "existing-submission",
        status: "submitted",
      });

      const { res, result } = createResponse();

      await submitAssignment(
        {
          params: { courseId: "7", assignmentId },
          user: {
            id: "learner-1",
            purchasedCourses: [{ courseId: 7 }],
          },
          body: {
            assetUrl: "https://github.com/learner/project",
          },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 409);
    });
  } finally {
    Assignment.findOne = originalAssignmentFindOne;
    AssignmentSubmission.findOne = originalSubmissionFindOne;
    AssignmentSubmission.create = originalSubmissionCreate;
  }
});

test("learner submission history controller", async (t) => {
  const originalAssignmentFindOne = Assignment.findOne;
  const originalSubmissionFindAll = AssignmentSubmission.findAll;

  try {
    await t.test("learner can view their own submissions", async () => {
      const submissions = [
        {
          id: "submission-1",
          userId: "learner-1",
          status: "submitted",
        },
      ];

      Assignment.findOne = async (options) => {
        assert.equal(options.where.id, assignmentId);
        assert.equal(options.where.courseId, 7);
        return { id: assignmentId };
      };

      AssignmentSubmission.findAll = async (options) => {
        assert.equal(options.where.assignmentId, assignmentId);
        assert.equal(options.where.userId, "learner-1");
        assert.ok(options.attributes.exclude.includes("reviewerId"));
        return submissions;
      };

      const { res, result } = createResponse();

      await getMyAssignmentSubmissions(
        {
          params: { courseId: "7", assignmentId },
          user: {
            id: "learner-1",
            purchasedCourses: [{ courseId: 7 }],
          },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 200);
      assert.equal(result.body.total, 1);
      assert.deepEqual(result.body.submissions, submissions);
    });

    await t.test("rejects learner without course enrollment", async () => {
      Assignment.findOne = async () => ({ id: assignmentId });

      const { res, result } = createResponse();

      await getMyAssignmentSubmissions(
        {
          params: { courseId: "7", assignmentId },
          user: {
            id: "learner-1",
            purchasedCourses: [],
          },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 403);
    });

    await t.test("returns 404 when assignment does not exist", async () => {
      Assignment.findOne = async () => null;

      const { res, result } = createResponse();

      await getMyAssignmentSubmissions(
        {
          params: { courseId: "7", assignmentId },
          user: {
            id: "learner-1",
            purchasedCourses: [{ courseId: 7 }],
          },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 404);
    });
  } finally {
    Assignment.findOne = originalAssignmentFindOne;
    AssignmentSubmission.findAll = originalSubmissionFindAll;
  }
});

test("instructor assignment review controller", async (t) => {
  const originalAssignmentFindOne = Assignment.findOne;
  const originalSubmissionFindOne = AssignmentSubmission.findOne;
  const originalNotificationCreate = Notification.create;

  let submission;

  try {
    await t.test("admin can accept a submission", async () => {
      submission = {
        id: "submission-1",
        assignmentId,
        userId: "learner-1",
        async update(data) {
          Object.assign(this, data);
          return this;
        },
      };

      Assignment.findOne = async () => ({
        id: assignmentId,
        title: "Python Assignment",
      });

      AssignmentSubmission.findOne = async () => submission;
      Notification.create = async (data) => data;

      const { res, result } = createResponse();

      await reviewAssignmentSubmission(
        {
          params: {
            courseId: "7",
            assignmentId,
            submissionId: "submission-1",
          },
          admin: { id: "admin-1" },
          body: {
            status: "accepted",
            feedback: "Excellent work!",
          },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 200);
      assert.equal(result.body.submission.status, "accepted");
      assert.equal(result.body.submission.feedback, "Excellent work!");
      assert.equal(result.body.submission.reviewerId, "admin-1");
    });

    await t.test("admin can request a revision", async () => {
      submission.status = "submitted";

      const { res, result } = createResponse();

      await reviewAssignmentSubmission(
        {
          params: {
            courseId: "7",
            assignmentId,
            submissionId: "submission-1",
          },
          admin: { id: "admin-1" },
          body: {
            status: "revision_requested",
            feedback: "Please improve your solution.",
          },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 200);
      assert.equal(result.body.submission.status, "revision_requested");
    });

    await t.test("rejects an invalid review status", async () => {
      const { res, result } = createResponse();

      await reviewAssignmentSubmission(
        {
          params: {
            courseId: "7",
            assignmentId,
            submissionId: "submission-1",
          },
          admin: { id: "admin-1" },
          body: {
            status: "pending",
          },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 400);
      assert.equal(result.body.message, "Invalid review status.");
    });

    await t.test("returns 404 when assignment does not exist", async () => {
      Assignment.findOne = async () => null;

      const { res, result } = createResponse();

      await reviewAssignmentSubmission(
        {
          params: {
            courseId: "7",
            assignmentId,
            submissionId: "submission-1",
          },
          admin: { id: "admin-1" },
          body: { status: "accepted" },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 404);
      assert.equal(result.body.message, "Assignment not found.");
    });

    await t.test("returns 404 when submission does not exist", async () => {
      Assignment.findOne = async () => ({
        id: assignmentId,
        title: "Python Assignment",
      });

      AssignmentSubmission.findOne = async () => null;

      const { res, result } = createResponse();

      await reviewAssignmentSubmission(
        {
          params: {
            courseId: "7",
            assignmentId,
            submissionId: "missing-submission",
          },
          admin: { id: "admin-1" },
          body: { status: "accepted" },
        },
        res,
        (error) => {
          throw error;
        },
      );

      assert.equal(result.statusCode, 404);
      assert.equal(result.body.message, "Submission not found.");
    });
  } finally {
    Assignment.findOne = originalAssignmentFindOne;
    AssignmentSubmission.findOne = originalSubmissionFindOne;
    Notification.create = originalNotificationCreate;
  }
});

