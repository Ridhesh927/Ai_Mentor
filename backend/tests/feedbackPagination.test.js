import { after, test } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";

const { default: CourseFeedback } = await import("../models/CourseFeedback.js");
const feedback = await import("../controllers/feedbackController.js");

const originalFindAll = CourseFeedback.findAll;

const response = () => {
  const state = { statusCode: 200, body: undefined };
  return {
    state,
    res: {
      status(code) {
        state.statusCode = code;
        return this;
      },
      json(body) {
        state.body = body;
        return this;
      },
    },
  };
};

after(() => {
  CourseFeedback.findAll = originalFindAll;
});

test("course feedback uses pagination, sorting and correct metadata", async () => {
  const calls = [];

  CourseFeedback.findAll = async (options) => {
    calls.push(options);

    if (calls.length === 1) {
      return [{
        id: 1,
        rating: 5,
        review: "Excellent",
        userName: "Test User",
        userAvatar: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }];
    }

    if (calls.length === 2) {
      return [{ avgRating: "4.5", totalReviews: "12" }];
    }

    return [{ rating: 5, count: "8" }];
  };

  const { state, res } = response();

  await feedback.getCourseFeedback(
    {
      params: { courseId: "1" },
      validatedQuery: {
        page: 2,
        limit: 5,
        sort: "rating",
        order: "ASC",
      },
    },
    res,
    (error) => {
      throw error;
    },
  );

  assert.equal(calls.length, 3);
  assert.equal(calls[0].limit, 5);
  assert.equal(calls[0].offset, 5);
  assert.deepEqual(calls[0].order, [["rating", "ASC"]]);

  assert.equal(state.statusCode, 200);
  assert.equal(state.body.totalReviews, 12);
  assert.equal(state.body.reviews.length, 1);
  assert.deepEqual(state.body.pagination, {
    page: 2,
    limit: 5,
    total: 12,
    totalPages: 3,
  });
});

test("course feedback returns correct pagination metadata for empty results", async () => {
  CourseFeedback.findAll = async () => [];

  const { state, res } = response();

  await feedback.getCourseFeedback(
    {
      params: { courseId: "1" },
      validatedQuery: {
        page: 1,
        limit: 10,
        order: "DESC",
      },
    },
    res,
    (error) => {
      throw error;
    },
  );

  assert.equal(state.statusCode, 200);
  assert.equal(state.body.totalReviews, 0);
  assert.deepEqual(state.body.pagination, {
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 0,
  });
});
