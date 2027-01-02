import { after, afterEach, before, beforeEach, mock, test } from "node:test";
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
const { parseCoursePrice } = await import("../utils/coursePrice.js");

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
  body: { title: "Test Course", category: "Engineering", ...body },
  id: "test-request-id",
  method: "POST",
  originalUrl: "/api/admin/courses",
});

const assertCreateCourseRejects = async (body, label) => {
  const { state, res } = createResponse();

  await createCourse(makeReq(body), res);

  assert.equal(state.statusCode, 400, `Expected 400 for ${label}, got ${state.statusCode}`);
  assert.equal(state.body?.success, false, `Expected success: false for ${label}`);
  assert.match(
    state.body?.message ?? "",
    /price/i,
    `Expected field-specific price error message for ${label}, got ${JSON.stringify(state.body)}`,
  );
  assert.equal(await Course.count(), 0, `Expected no DB write for ${label}`);
};

const assertCreateCourseAccepts = async (body, expectedPrice, label) => {
  const { state, res } = createResponse();

  await createCourse(makeReq(body), res);

  assert.equal(state.statusCode, 201, `Expected 201 for ${label}, got ${state.statusCode}`);
  assert.equal(state.body?.success, true);
  assert.equal(state.body?.data?.priceValue, expectedPrice);
  assert.equal(state.body?.data?.status, "published");

  const stored = await Course.findByPk(state.body.data.id);
  assert.ok(stored, `Expected stored course for ${label}`);
  assert.equal(stored.priceValue, expectedPrice);
  assert.equal(Object.is(stored.priceValue, -0), false);
};

before(async () => {
  await sequelize.authenticate();
  await sequelize.sync({ force: true });
});

beforeEach(async () => {
  await Course.destroy({ where: {} });
});

afterEach(() => {
  mock.restoreAll();
});

after(async () => {
  await sequelize.close();
});

test("createCourse defaults omitted priceValue to 0 and persists the course", async () => {
  await assertCreateCourseAccepts({}, 0, "omitted priceValue");
});

test("createCourse accepts valid free and paid whole/decimal prices", async () => {
  const cases = [
    { input: 0, expected: 0, label: "numeric zero" },
    { input: -0, expected: 0, label: "negative zero number normalized to zero" },
    { input: "0", expected: 0, label: "string zero" },
    { input: "0.00", expected: 0, label: "decimal string zero" },
    { input: 499, expected: 499, label: "whole number" },
    { input: "499", expected: 499, label: "whole numeric string" },
    { input: " 499 ", expected: 499, label: "trimmed numeric string" },
    { input: 49.99, expected: 49.99, label: "decimal number" },
    { input: "49.99", expected: 49.99, label: "decimal numeric string" },
    { input: "0.5", expected: 0.5, label: "fractional decimal string" },
  ];

  for (const { input, expected, label } of cases) {
    await Course.destroy({ where: {} });
    await assertCreateCourseAccepts({ priceValue: input }, expected, label);
  }
});

test("createCourse rejects malformed strings without inserting a course", async () => {
  const malformedInputs = [
    "abc",
    "499abc",
    "499oops",
    "abc499",
    "12.3.4",
    "499.",
    ".5",
    ".",
    "1e3",
    "0x10",
    "0b10",
    "0o10",
    "$499",
    "1,000",
    "+499",
    "499 INR",
  ];

  for (const priceValue of malformedInputs) {
    await assertCreateCourseRejects(
      { priceValue },
      `malformed string ${JSON.stringify(priceValue)}`,
    );
  }
});

test("createCourse rejects negative and non-finite prices without inserting a course", async () => {
  const invalidNumbers = [
    -100,
    -0.01,
    -1,
    "-100",
    "-0.01",
    "-0",
    NaN,
    Infinity,
    -Infinity,
    "NaN",
    "Infinity",
    "-Infinity",
    "1e500",
    "9".repeat(400),
  ];

  for (const priceValue of invalidNumbers) {
    await assertCreateCourseRejects(
      { priceValue },
      `negative/non-finite ${String(priceValue).slice(0, 20)}`,
    );
  }
});

test("createCourse rejects blanks, whitespace, null, and non-numeric values", async () => {
  const invalidValues = [null, "", " ", "   ", "\t\n", "49 9", "4 99", true, false, [], [499], {}];

  for (const priceValue of invalidValues) {
    await assertCreateCourseRejects(
      { priceValue },
      `invalid type/blank ${JSON.stringify(priceValue)}`,
    );
  }
});

test("createCourse does not invoke Course.create when priceValue validation fails", async () => {
  const createSpy = mock.method(Course, "create", async () => {
    throw new Error("Course.create should not be called for invalid priceValue");
  });

  for (const priceValue of ["abc", "499oops", -100, "", "   ", null, NaN, Infinity]) {
    const { state, res } = createResponse();
    await createCourse(makeReq({ priceValue }), res);
    assert.equal(state.statusCode, 400);
    assert.equal(state.body?.success, false);
  }

  assert.equal(createSpy.mock.callCount(), 0);
});

test("Course model rejects invalid prices directly as defense in depth", async () => {
  const omitted = await Course.create({ title: "Omitted", category: "General" });
  assert.equal(omitted.priceValue, 0);

  const validString = await Course.create({
    title: "String Price",
    category: "General",
    priceValue: "499.5",
  });
  assert.equal(validString.priceValue, 499.5);
  assert.equal(typeof validString.priceValue, "number");

  for (const bad of [null, "", "   ", "abc", "499abc", -100, "-100", NaN, Infinity, -Infinity]) {
    await assert.rejects(
      Course.create({
        title: "Invalid Model Price",
        category: "General",
        priceValue: bad,
      }),
      /SequelizeValidationError/,
    );
  }

  await assert.rejects(validString.update({ priceValue: -5 }), /SequelizeValidationError/);
  await validString.reload();
  assert.equal(validString.priceValue, 499.5);
  assert.equal(await Course.count(), 2);
});

test("parseCoursePrice distinguishes omitted undefined when allowUndefined is disabled", () => {
  assert.deepEqual(parseCoursePrice(undefined), { ok: true, value: 0 });
  assert.deepEqual(parseCoursePrice(undefined, { allowUndefined: false }), {
    ok: false,
    message: "Price value is required",
  });
});
