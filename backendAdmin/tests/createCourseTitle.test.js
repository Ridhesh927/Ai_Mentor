import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.TEST_DB_DIALECT = "sqlite";
process.env.TEST_DB_STORAGE = ":memory:";

const { Course } = await import("../models/index.js");
const sequelize = Course.sequelize;

if (sequelize.getDialect() !== "sqlite") {
  throw new Error("These tests must run with SQLite.");
}

const { createCourse } = await import("../controllers/courseController.js");

const createResponse = () => {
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

const makeReq = (body) => ({
  body: { category: "Programming", priceValue: 499, ...body },
  id: "test-request-id",
  method: "POST",
  originalUrl: "/api/admin/courses",
});

const createAndCheckInvalidTitle = async (body, expectedMessage) => {
  const { state, res } = createResponse();

  await createCourse(makeReq(body), res);

  assert.equal(state.statusCode, 400);
  assert.equal(state.body.success, false);
  assert.equal(state.body.message, expectedMessage);
  assert.equal(await Course.count(), 0);
};

before(async () => {
  await sequelize.authenticate();
  await sequelize.sync({ force: true });
});

beforeEach(async () => {
  await Course.destroy({ where: {} });
});

after(async () => {
  await sequelize.close();
});

test("createCourse rejects a missing title without inserting a course", async () => {
  await createAndCheckInvalidTitle({}, "Title is required");
});

test("createCourse rejects a null title without inserting a course", async () => {
  await createAndCheckInvalidTitle({ title: null }, "Title is required");
});

test("createCourse rejects an empty title without inserting a course", async () => {
  await createAndCheckInvalidTitle({ title: "" }, "Title is required");
});

test("createCourse rejects a spaces-only title without inserting a course", async () => {
  await createAndCheckInvalidTitle({ title: "   " }, "Title is required");
});

test("createCourse rejects a title containing only tabs and newlines", async () => {
  await createAndCheckInvalidTitle({ title: "\t\n  \r\n" }, "Title is required");
});

test("createCourse rejects non-string titles without inserting a course", async () => {
  for (const invalidTitle of [123, true, {}, ["Intro to SQL"]]) {
    await createAndCheckInvalidTitle({ title: invalidTitle }, "Title must be a valid string");
  }
});

test("createCourse trims surrounding whitespace including tabs and newlines", async () => {
  const { state, res } = createResponse();

  await createCourse(makeReq({ title: "\t  Intro to SQL  \n" }), res);

  assert.equal(state.statusCode, 201);
  assert.equal(state.body.success, true);
  assert.equal(state.body.data.title, "Intro to SQL");
  assert.equal(await Course.count(), 1);
});

test("createCourse preserves internal spacing and punctuation in a valid title", async () => {
  const { state, res } = createResponse();

  await createCourse(makeReq({ title: "  SQL:  Intro & Practice!  " }), res);

  assert.equal(state.statusCode, 201);
  assert.equal(state.body.success, true);
  assert.equal(state.body.data.title, "SQL:  Intro & Practice!");
  assert.equal(await Course.count(), 1);
});

test("createCourse trims a valid multilingual title", async () => {
  const { state, res } = createResponse();

  await createCourse(makeReq({ title: "  कंप्यूटर विज्ञान: SQL परिचय  " }), res);

  assert.equal(state.statusCode, 201);
  assert.equal(state.body.success, true);
  assert.equal(state.body.data.title, "कंप्यूटर विज्ञान: SQL परिचय");
  assert.equal(await Course.count(), 1);
});

test("createCourse returns a normal creation response for valid input", async () => {
  const { state, res } = createResponse();

  await createCourse(
    makeReq({ title: "Intro to SQL", category: "Programming", priceValue: 499 }),
    res,
  );

  assert.equal(state.statusCode, 201);
  assert.equal(state.body.success, true);
  assert.equal(state.body.data.title, "Intro to SQL");
  assert.equal(state.body.data.category, "Programming");
  assert.equal(state.body.data.priceValue, 499);
  assert.equal(state.body.data.currency, "INR");
  assert.equal(state.body.data.status, "published");
  assert.equal(await Course.count(), 1);

  const saved = await Course.findByPk(state.body.data.id);
  assert.equal(saved.title, "Intro to SQL");
});
