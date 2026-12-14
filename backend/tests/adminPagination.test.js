import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Op } from "sequelize";

process.env.NODE_ENV = "test";

const { default: User } = await import("../models/User.js");
const { default: Course } = await import("../models/Course.js");
const admin = await import("../controllers/adminController.js");

const originals = {
  userFindAndCountAll: User.findAndCountAll,
  courseFindAndCountAll: Course.findAndCountAll,
};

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

beforeEach(() => {
  User.findAndCountAll = async () => ({ count: 0, rows: [] });
  Course.findAndCountAll = async () => ({ count: 0, rows: [] });
});

after(() => {
  User.findAndCountAll = originals.userFindAndCountAll;
  Course.findAndCountAll = originals.courseFindAndCountAll;
});

test("admin courses use pagination, sorting and search", async () => {
  let options;
  const rows = [{ id: 1, title: "Java" }];

  Course.findAndCountAll = async (value) => {
    options = value;
    return { count: 21, rows };
  };

  const { state, res } = response();

  await admin.getAllCourses(
    {
      validatedQuery: {
        page: 2,
        limit: 10,
        sort: "title",
        order: "ASC",
        search: "Java",
      },
    },
    res,
  );

  assert.equal(options.limit, 10);
  assert.equal(options.offset, 10);
  assert.deepEqual(options.order, [["title", "ASC"]]);

  const orSymbol = Object.getOwnPropertySymbols(options.where).find(
    (symbol) => symbol === Op.or,
  );

  assert.ok(orSymbol);
  assert.deepEqual(options.where[Op.or], [
    { title: { [Op.iLike]: "%Java%" } },
    { category: { [Op.iLike]: "%Java%" } },
  ]);

  assert.equal(state.statusCode, 200);
  assert.deepEqual(state.body.data, rows);
  assert.deepEqual(state.body.pagination, {
    page: 2,
    limit: 10,
    total: 21,
    totalPages: 3,
  });
});

test("admin courses return correct metadata for empty results", async () => {
  const { state, res } = response();

  await admin.getAllCourses(
    {
      validatedQuery: {
        page: 1,
        limit: 10,
        order: "DESC",
      },
    },
    res,
  );

  assert.equal(state.statusCode, 200);
  assert.deepEqual(state.body.data, []);
  assert.deepEqual(state.body.pagination, {
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 0,
  });
});

test("admin users preserve search and status filters with pagination", async () => {
  let options;
  const rows = [{ id: "u1", name: "Amrita" }];

  User.findAndCountAll = async (value) => {
    options = value;
    return { count: 15, rows };
  };

  const { state, res } = response();

  await admin.getAllUsers(
    {
      validatedQuery: {
        page: 2,
        limit: 5,
        sort: "name",
        order: "ASC",
        search: "Amrita",
        status: "active",
      },
    },
    res,
  );

  assert.equal(options.limit, 5);
  assert.equal(options.offset, 5);
  assert.deepEqual(options.order, [["name", "ASC"]]);
  assert.equal(options.where.status, "active");
  assert.deepEqual(options.where[Op.or], [
    { name: { [Op.iLike]: "%Amrita%" } },
    { email: { [Op.iLike]: "%Amrita%" } },
  ]);

  assert.equal(state.statusCode, 200);
  assert.deepEqual(state.body.data, rows);
  assert.deepEqual(state.body.pagination, {
    page: 2,
    limit: 5,
    total: 15,
    totalPages: 3,
  });
});

test("admin users return an empty paginated result", async () => {
  const { state, res } = response();

  await admin.getAllUsers(
    {
      validatedQuery: {
        page: 1,
        limit: 10,
        order: "DESC",
        status: "all",
      },
    },
    res,
  );

  assert.equal(state.statusCode, 200);
  assert.deepEqual(state.body.data, []);
  assert.deepEqual(state.body.pagination, {
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 0,
  });
});
