import { test } from "node:test";
import assert from "node:assert/strict";
import { createPaginationQuerySchema } from "../schemas/paginationSchema.js";

const schema = createPaginationQuerySchema(["createdAt", "name"]);

test("pagination uses default values", () => {
  const result = schema.safeParse({});
  assert.equal(result.success, true);
  assert.deepEqual(result.data, {
    page: 1,
    limit: 10,
    order: "DESC",
  });
});

test("pagination accepts valid custom values", () => {
  const result = schema.safeParse({
    page: "3",
    limit: "20",
    sort: "name",
    order: "ASC",
  });

  assert.equal(result.success, true);
  assert.deepEqual(result.data, {
    page: 3,
    limit: 20,
    sort: "name",
    order: "ASC",
  });
});

test("pagination accepts maximum limit of 50", () => {
  assert.equal(schema.safeParse({ limit: "50" }).success, true);
});

test("pagination rejects invalid page and limit values", () => {
  for (const page of ["0", "-1", "1.5", "abc"]) {
    assert.equal(schema.safeParse({ page }).success, false);
  }

  for (const limit of ["0", "-1", "1.5", "51", "abc"]) {
    assert.equal(schema.safeParse({ limit }).success, false);
  }
});

test("pagination accepts only allow-listed sorting fields", () => {
  assert.equal(schema.safeParse({ sort: "createdAt" }).success, true);
  assert.equal(schema.safeParse({ sort: "name" }).success, true);
  assert.equal(schema.safeParse({ sort: "password" }).success, false);
});

test("pagination accepts only ASC and DESC directions", () => {
  assert.equal(schema.safeParse({ order: "ASC" }).success, true);
  assert.equal(schema.safeParse({ order: "DESC" }).success, true);
  assert.equal(schema.safeParse({ order: "RANDOM" }).success, false);
});
