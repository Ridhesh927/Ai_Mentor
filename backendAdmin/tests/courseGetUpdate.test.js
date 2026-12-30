import { after, afterEach, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.TEST_DB_DIALECT = "sqlite";

const models = await import("../models/index.js");
const { Course, Module, Lesson, LessonContent } = models;
const sequelize = Course.sequelize;

if (sequelize.getDialect() !== "sqlite") {
  throw new Error("These tests must run against SQLite only.");
}

const { getCourseById, updateCourse } = await import("../controllers/courseController.js");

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

const makeReq = (id, body = {}) => ({
  id: "test-req-id",
  method: "GET",
  originalUrl: `/api/admin/courses/${id}`,
  admin: { id: "admin-1", role: "admin" },
  params: { id: String(id) },
  body,
});

let counter = 0;

const seedCourse = async () => {
  counter += 1;

  const course = await Course.create({
    title: `Course ${counter}`,
    category: "Engineering",
    priceValue: 499,
    currency: "INR",
    status: "published",
  });

  const module = await Module.create({
    courseId: course.id,
    title: "Introduction",
    order: 1,
  });

  const lesson = await Lesson.create({
    moduleId: module.id,
    title: "Getting Started",
    duration: "10 min",
    type: "video",
    order: 1,
  });

  const content = await LessonContent.create({
    lessonId: lesson.id,
    introduction: "Introduction to the course",
    keyConcepts: ["Basics", "Overview"],
  });

  return { course, module, lesson, content };
};

before(async () => {
  await sequelize.authenticate();
  await sequelize.sync({ force: true });
});

beforeEach(async () => {
  await LessonContent.destroy({ where: {} });
  await Lesson.destroy({ where: {} });
  await Module.destroy({ where: {} });
  await Course.destroy({ where: {} });
});

afterEach(() => {
  mock.restoreAll();
});

after(async () => {
  await sequelize.close();
});

test("getCourseById returns course with nested modules, lessons, and content", async () => {
  const { course } = await seedCourse();
  const { state, res } = createResponse();

  await getCourseById(makeReq(course.id), res);

  assert.equal(state.statusCode, 200);
  assert.equal(state.body.success, true);
  assert.equal(state.body.data.id, course.id);
  assert.equal(state.body.data.modules.length, 1);
  assert.equal(state.body.data.modules[0].lessons.length, 1);
  assert.equal(
    state.body.data.modules[0].lessons[0].content.introduction,
    "Introduction to the course",
  );
});

test("getCourseById rejects an invalid course ID", async () => {
  const { state, res } = createResponse();

  await getCourseById(makeReq("abc"), res);

  assert.equal(state.statusCode, 400);
  assert.equal(state.body.success, false);
});

test("getCourseById returns 404 when the course does not exist", async () => {
  const { state, res } = createResponse();

  await getCourseById(makeReq("999999"), res);

  assert.equal(state.statusCode, 404);
  assert.equal(state.body.message, "Course not found");
});

test("updateCourse updates editable fields and persists the changes", async () => {
  const { course } = await seedCourse();
  const { state, res } = createResponse();

  await updateCourse(
    makeReq(course.id, {
      title: "Updated Course",
      category: "Development",
      priceValue: 799,
      currency: "INR",
      level: "Beginner",
      rating: 4.5,
    }),
    res,
  );

  assert.equal(state.statusCode, 200);
  assert.equal(state.body.success, true);
  assert.equal(state.body.data.title, "Updated Course");
  assert.equal(state.body.data.category, "Development");
  assert.equal(state.body.data.priceValue, 799);
  assert.equal(state.body.data.rating, 4.5);

  const updated = await Course.findByPk(course.id);
  assert.equal(updated.title, "Updated Course");
  assert.equal(updated.priceValue, 799);
});

test("updateCourse rejects an invalid course ID", async () => {
  const { state, res } = createResponse();

  await updateCourse(makeReq("1abc", { title: "Updated" }), res);

  assert.equal(state.statusCode, 400);
});

test("updateCourse returns 404 when the course does not exist", async () => {
  const { state, res } = createResponse();

  await updateCourse(makeReq("999999", { title: "Updated" }), res);

  assert.equal(state.statusCode, 404);
});

test("updateCourse rejects an empty update body", async () => {
  const { course } = await seedCourse();
  const { state, res } = createResponse();

  await updateCourse(makeReq(course.id, {}), res);

  assert.equal(state.statusCode, 400);
});

test("updateCourse rejects unsupported fields and does not change status", async () => {
  const { course } = await seedCourse();
  const { state, res } = createResponse();

  await updateCourse(makeReq(course.id, { status: "disabled" }), res);

  assert.equal(state.statusCode, 400);

  const unchanged = await Course.findByPk(course.id);
  assert.equal(unchanged.status, "published");
});

test("updateCourse rejects invalid field values", async (t) => {
  const cases = [
    { body: { title: "" }, field: "title" },
    { body: { category: "   " }, field: "category" },
    { body: { priceValue: -1 }, field: "priceValue" },
    { body: { priceValue: 10.5 }, field: "priceValue" },
    { body: { lessonsCount: -1 }, field: "lessonsCount" },
    { body: { studentsCount: 1.5 }, field: "studentsCount" },
    { body: { rating: 6 }, field: "rating" },
    { body: { rating: "4.5" }, field: "rating" },
  ];

  for (const entry of cases) {
    await t.test(`rejects invalid ${entry.field}`, async () => {
      const { course } = await seedCourse();
      const { state, res } = createResponse();

      await updateCourse(makeReq(course.id, entry.body), res);

      assert.equal(state.statusCode, 400);
      const unchanged = await Course.findByPk(course.id);
      assert.equal(unchanged.title, course.title);
    });
  }
});
test("updateCourse rejects attempts to change the course ID", async () => {
  const { course } = await seedCourse();
  const { state, res } = createResponse();

  await updateCourse(makeReq(course.id, { id: 999 }), res);

  assert.equal(state.statusCode, 400);
  const unchanged = await Course.findByPk(course.id);
  assert.equal(unchanged.id, course.id);
});
