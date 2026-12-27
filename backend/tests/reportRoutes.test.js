
import { captureLogs } from "./helpers/captureLogs.js";
import { test, before, after, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.JWT_SECRET = "test-jwt-secret";
process.env.NODE_ENV = "test";

const { default: express } = await import("express");
const { default: jwt } = await import("jsonwebtoken");
const { Op } = await import("sequelize");
const { default: User } = await import("../models/User.js");
const { default: CourseReport } = await import("../models/CourseReport.js");
const { default: SupportTicket } = await import("../models/SupportTicket.js");
const { default: SupportTicketMessage } = await import("../models/SupportTicketMessage.js");
const { default: AdminNotification } = await import("../models/AdminNotification.js");
const { default: Notification } = await import("../models/Notification.js");
const { sequelize } = await import("../config/db.js");
const { default: reportRoutes } = await import("../routes/reportRoutes.js");
const { default: requestContext } = await import("../middleware/requestContext.js");
const { MODERATOR_ROLES, createReport } = await import("../controllers/reportController.js");

const REPORTER_ID = "11111111-1111-1111-1111-111111111111";
const ADMIN_ID = "22222222-2222-2222-2222-222222222222";
const SUPERADMIN_ID = "33333333-3333-3333-3333-333333333333";
const SUPERADMIN_2_ID = "44444444-4444-4444-4444-444444444444";
const OTHER_USER_ID = "55555555-5555-5555-5555-555555555555";

const originals = {
  userFindByPk: User.findByPk,
  userFindAll: User.findAll,
  reportCreate: CourseReport.create,
  supportTicketCreate: SupportTicket.create,
  supportTicketFindAll: SupportTicket.findAll,
  supportTicketFindByPk: SupportTicket.findByPk,
  supportTicketMessageCreate: SupportTicketMessage.create,
  notificationCreate: Notification.create,
  adminNotificationCreate: AdminNotification.create,
  transaction: sequelize.transaction,
};

// ---------------------------------------------------------------------------
// In-memory database
// ---------------------------------------------------------------------------
const users = new Map();
let committed;
let outsideTransaction;
let transactions;
let failures;
let moderatorFindAllOptions;
let notificationAttempts;

const resetDb = () => {
  committed = {
    reports: [],
    notifications: [],
    adminNotifications: [],
    tickets: [],
    ticketMessages: [],
  };

  outsideTransaction = [];
  transactions = [];
  failures = {};
  moderatorFindAllOptions = [];
  notificationAttempts = 0;
};

const failOnce = (key, error = new Error(`injected ${key} failure`)) => {
  failures[key] = error;
};

const maybeFail = (key) => {
  const error = failures[key];

  if (error) {
    delete failures[key];
    throw error;
  }
};

const write = (table, row, options = {}) => {
  if (options.transaction) {
    options.transaction.buffer.push({ table, row });
  } else {
    outsideTransaction.push(table);
    committed[table].push(row);
  }

  return row;
};

const roleMatches = (where, user) => {
  const condition = where?.role;

  if (condition === undefined) return true;

  if (
    condition &&
    typeof condition === "object" &&
    Array.isArray(condition[Op.in])
  ) {
    return condition[Op.in].includes(user.role);
  }

  return user.role === condition;
};

const installFakes = () => {
  User.findByPk = async (id) => users.get(String(id)) ?? null;

  User.findAll = async (options = {}) => {
    moderatorFindAllOptions.push(options);
    maybeFail("moderatorLookup");

    return [...users.values()].filter((user) =>
      roleMatches(options.where, user)
    );
  };

  CourseReport.create = async (values, options) => {
    maybeFail("reportCreate");

    return write(
      "reports",
      {
        id: `report-${committed.reports.length + 1}`,
        ...values,
      },
      options
    );
  };

  SupportTicket.create = async (values, options) => {
    const existingCount =
      committed.tickets.length +
      (options?.transaction?.buffer.filter(
        (item) => item.table === "tickets"
      ).length ?? 0);

    const id = values.id ??
      `66666666-6666-4666-8666-${String(existingCount + 1).padStart(12, "0")}`;

    return write(
      "tickets",
      {
        ...values,
        id,
      },
      options
    );
  };

  SupportTicket.findAll = async (options = {}) => {
    let tickets = [...committed.tickets];

    if (options.where?.requesterId) {
      tickets = tickets.filter(
        (ticket) => ticket.requesterId === options.where.requesterId
      );
    }

    return tickets;
  };

 SupportTicket.findByPk = async (id) => {
  const ticket = committed.tickets.find((item) => item.id === id);

  if (!ticket) return null;

  return {
    ...ticket,
    async update(values) {
      Object.assign(ticket, values);
      Object.assign(this, values);
      return this;
    },
  };
};

  SupportTicketMessage.create = async (values, options) => {
    return write(
      "ticketMessages",
      {
        ...values,
        id: values.id ?? "77777777-7777-7777-7777-777777777777",
      },
      options
    );
  };

  Notification.create = async (values, options) => {
    notificationAttempts += 1;

    if (failures.notificationAt === notificationAttempts) {
      delete failures.notificationAt;
      throw new Error("injected moderator notification failure");
    }

    return write(
      "notifications",
      {
        id: `n-${notificationAttempts}`,
        ...values,
      },
      options
    );
  };

  AdminNotification.create = async (values, options) => {
    maybeFail("dashboardNotification");

    return write(
      "adminNotifications",
      {
        id: "admin-n",
        ...values,
      },
      options
    );
  };

  // Managed transaction: resolve = commit, reject = rollback.
  sequelize.transaction = async (callback) => {
    const transaction = {
      buffer: [],
      state: "open",
    };

    transactions.push(transaction);

    try {
      const result = await callback(transaction);

      maybeFail("commit");

      for (const { table, row } of transaction.buffer) {
        committed[table].push(row);
      }

      transaction.state = "committed";
      return result;
    } catch (error) {
      transaction.state = "rolled_back";
      transaction.buffer = [];
      throw error;
    }
  };
};

const restoreFakes = () => {
  User.findByPk = originals.userFindByPk;
  User.findAll = originals.userFindAll;
  CourseReport.create = originals.reportCreate;
  SupportTicket.create = originals.supportTicketCreate;
  SupportTicket.findAll = originals.supportTicketFindAll;
  SupportTicket.findByPk = originals.supportTicketFindByPk;
  SupportTicketMessage.create = originals.supportTicketMessageCreate;
  Notification.create = originals.notificationCreate;
  AdminNotification.create = originals.adminNotificationCreate;
  sequelize.transaction = originals.transaction;
};

const seedUsers = () => {
  users.clear();

  const add = (user) => users.set(user.id, user);

  add({
    id: REPORTER_ID,
    name: "Asha",
    role: "user",
    isBlocked: false,
  });

  add({
    id: ADMIN_ID,
    name: "Admin",
    role: "admin",
    isBlocked: false,
  });

  add({
    id: SUPERADMIN_ID,
    name: "Super One",
    role: "superadmin",
    isBlocked: false,
  });

  add({
    id: SUPERADMIN_2_ID,
    name: "Super Two",
    role: "superadmin",
    isBlocked: false,
  });

  add({
    id: OTHER_USER_ID,
    name: "Bystander",
    role: "user",
    isBlocked: false,
  });
};

// ---------------------------------------------------------------------------
// HTTP test server
// ---------------------------------------------------------------------------
let server;
let baseUrl;
let records;

before(async () => {
  const app = express();

  app.use(requestContext);
  app.use(express.json());
  app.use("/api/course-reports", reportRoutes);

  server = http.createServer(app);

  await new Promise((resolve) => server.listen(0, resolve));

  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  restoreFakes();

  await new Promise((resolve) => server.close(resolve));
  await new Promise((resolve) => setImmediate(resolve));
});

beforeEach(() => {
  resetDb();
  seedUsers();
  installFakes();

  records = captureLogs(mock);
  mock.method(console, "error", () => {});
});

afterEach(() => {
  mock.restoreAll();
});

// ---------------------------------------------------------------------------
// Request helpers
// ---------------------------------------------------------------------------
const tokenFor = (id = REPORTER_ID) =>
  jwt.sign({ id }, process.env.JWT_SECRET);

const validBody = () => ({
  reportType: "Course",
  subType: "Outdated content",
  description: "The video in lesson 3 is broken",
  courseName: "React Basics",
});

const postReport = (
  body = validBody(),
  { token = tokenFor(), headers = {} } = {}
) =>
  fetch(`${baseUrl}/api/course-reports`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: JSON.stringify(body),
  });

const postSupportTicket = (
  body = {
    subject: "Login problem",
    category: "technical",
    priority: "normal",
    message: "I cannot log in to my learner account.",
  },
  { token = tokenFor(), headers = {} } = {}
) =>
  fetch(`${baseUrl}/api/course-reports/tickets`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: JSON.stringify(body),
  });

const getSupportTickets = ({ token = tokenFor() } = {}) =>
  fetch(`${baseUrl}/api/course-reports/tickets`, {
    method: "GET",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

const getSupportTicket = (id, { token = tokenFor() } = {}) =>
  fetch(`${baseUrl}/api/course-reports/tickets/${id}`, {
    method: "GET",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  const replyToSupportTicket = (
  id,
  message,
  { token = tokenFor() } = {}
) =>
  fetch(`${baseUrl}/api/course-reports/tickets/${id}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message }),
  });

  const updateSupportTicketStatus = (
  id,
  status,
  { token = tokenFor() } = {}
) =>
  fetch(`${baseUrl}/api/course-reports/tickets/${id}/status`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ status }),
  });

const assertNothingPersisted = () => {
  assert.deepEqual(committed.reports, []);
  assert.deepEqual(committed.notifications, []);
  assert.deepEqual(committed.adminNotifications, []);
  assert.deepEqual(outsideTransaction, []);
};

const MODERATOR_IDS = [
  ADMIN_ID,
  SUPERADMIN_ID,
  SUPERADMIN_2_ID,
].sort();

// ---------------------------------------------------------------------------
// Role tests
// ---------------------------------------------------------------------------
test("moderator roles are valid values of the User.role enum", () => {
  assert.deepEqual(MODERATOR_ROLES, ["admin", "superadmin"]);

  const enumValues = User.getAttributes().role.values;

  for (const role of MODERATOR_ROLES) {
    assert.ok(
      enumValues.includes(role),
      `User.role enum does not contain "${role}"`
    );
  }
});

// ---------------------------------------------------------------------------
// Authentication tests
// ---------------------------------------------------------------------------
test("rejects a request without a token and writes nothing", async () => {
  const res = await postReport(validBody(), { token: null });
  const body = await res.json();

  assert.equal(res.status, 401);
  assert.equal(body.success, false);
  assert.equal(body.error.code, "UNAUTHORIZED");
  assert.equal(body.error.message, "Not authorized, no token");
  assert.equal(transactions.length, 0);

  assertNothingPersisted();
});

test("rejects an invalid token and writes nothing", async () => {
  const res = await postReport(validBody(), {
    token: "not-a-real-jwt",
  });

  assert.equal(res.status, 401);
  assert.equal(transactions.length, 0);

  assertNothingPersisted();
});

test("rejects a token for a user that no longer exists", async () => {
  const res = await postReport(validBody(), {
    token: tokenFor("99999999-9999-9999-9999-999999999999"),
  });

  const body = await res.json();

  assert.equal(res.status, 401);
  assert.equal(body.success, false);
  assert.equal(body.error.code, "UNAUTHORIZED");
  assert.equal(body.error.message, "User not found");

  assertNothingPersisted();
});

test("rejects a suspended account", async () => {
  users.get(REPORTER_ID).isBlocked = true;

  const res = await postReport();

  assert.equal(res.status, 403);
  assert.equal(transactions.length, 0);

  assertNothingPersisted();
});

test("authentication runs before validation", async () => {
  const res = await postReport({}, { token: null });

  assert.equal(res.status, 401);
});

test("controller refuses a request that has no authenticated user", async () => {
  let status;
  let body;

  const res = {
    status(code) {
      status = code;
      return this;
    },
    json(payload) {
      body = payload;
      return this;
    },
  };

  await createReport({ body: validBody() }, res);

  assert.equal(status, 401);
  assert.equal(body.success, false);
  assert.equal(body.error.code, "UNAUTHORIZED");
  assert.equal(body.error.message, "User not authenticated");
  assert.equal(transactions.length, 0);

  assertNothingPersisted();
});

// ---------------------------------------------------------------------------
// Course report validation
// ---------------------------------------------------------------------------
const invalidBodies = [
  ["missing reportType", { description: "x" }, "reportType"],
  ["blank reportType", { reportType: "   ", description: "x" }, "reportType"],
  ["missing description", { reportType: "Course" }, "description"],
  ["blank description", { reportType: "Course", description: "   " }, "description"],
  [
    "oversized description",
    { reportType: "Course", description: "a".repeat(5001) },
    "description",
  ],
  [
    "invalid email",
    { reportType: "Course", description: "x", email: "not-an-email" },
    "email",
  ],
  [
    "oversized phone",
    { reportType: "Course", description: "x", phone: "1".repeat(31) },
    "phone",
  ],
  [
    "oversized courseName",
    { reportType: "Course", description: "x", courseName: "c".repeat(256) },
    "courseName",
  ],
  [
    "non-string description",
    { reportType: "Course", description: 42 },
    "description",
  ],
];

for (const [label, body, field] of invalidBodies) {
  test(`validation rejects ${label} with 400 and writes nothing`, async () => {
    const res = await postReport(body);
    const payload = await res.json();

    assert.equal(res.status, 400);
    assert.equal(payload.success, false);
    assert.equal(payload.error.code, "VALIDATION_ERROR");
    assert.equal(payload.error.message, "Validation failed");

    assert.ok(
      payload.error.details.some((issue) => issue.path === field),
      `expected an error for "${field}", got ${JSON.stringify(payload.error.details)}`
    );

    assert.equal(transactions.length, 0);

    assertNothingPersisted();
  });
}

test("accepts the payload sent by the certificate report page", async () => {
  const res = await postReport({
    reportType: "certificate",
    subType: "certificate_complaint",
    description: "My certificate shows the wrong name",
    email: "asha@example.com",
    phone: "+91 98765 43210",
    courseName: "Certificate Issue",
  });

  assert.equal(res.status, 201);
});

test("accepts the payload sent by the course report modal (empty subType)", async () => {
  const res = await postReport({
    reportType: "Other",
    subType: "",
    description: "General feedback",
    courseName: "General",
  });

  assert.equal(res.status, 201);
});

// ---------------------------------------------------------------------------
// Course report success tests
// ---------------------------------------------------------------------------
test("persists the report for the authenticated user and answers 201", async () => {
  const res = await postReport({
    ...validBody(),
    email: "asha@example.com",
    phone: "12345",
  });

  const body = await res.json();

  assert.equal(res.status, 201);
  assert.equal(committed.reports.length, 1);

  const [report] = committed.reports;

  assert.equal(report.userId, REPORTER_ID);
  assert.equal(report.reportType, "Course");
  assert.equal(report.subType, "Outdated content");
  assert.equal(report.description, "The video in lesson 3 is broken");
  assert.equal(report.courseName, "React Basics");
  assert.equal(report.email, "asha@example.com");
  assert.equal(report.phone, "12345");
  assert.equal(body.id, report.id);
});

test("stores null for omitted optional contact fields", async () => {
  const res = await postReport({
    reportType: "Course",
    subType: "",
    description: "x",
    email: "",
  });

  assert.equal(res.status, 201);

  const [report] = committed.reports;

  assert.equal(report.email, null);
  assert.equal(report.phone, null);
  assert.equal(report.courseName, null);
});

test("looks up admin and superadmin users inside the transaction", async () => {
  await postReport();

  assert.equal(moderatorFindAllOptions.length, 1);

  const [options] = moderatorFindAllOptions;

  assert.deepEqual(options.where.role[Op.in], MODERATOR_ROLES);
  assert.ok(
    options.transaction,
    "moderator lookup must use the request transaction"
  );
});

test("notifies every admin and superadmin and no regular user", async () => {
  const res = await postReport();
  const [report] = committed.reports;

  assert.equal(res.status, 201);

  assert.deepEqual(
    committed.notifications.map((n) => n.userId).sort(),
    MODERATOR_IDS
  );

  assert.ok(!committed.notifications.some((n) => n.userId === REPORTER_ID));
  assert.ok(!committed.notifications.some((n) => n.userId === OTHER_USER_ID));

  for (const notification of committed.notifications) {
    assert.equal(notification.title, "Course Report Submitted");
    assert.equal(notification.type, "security");
    assert.equal(notification.metadata.reportId, report.id);

    assert.match(
      notification.message,
      /Asha reported a course issue for course "React Basics"/
    );
  }
});

test("creates one admin dashboard notification", async () => {
  await postReport();

  assert.equal(committed.adminNotifications.length, 1);
  assert.equal(committed.adminNotifications[0].type, "report");
  assert.equal(
    committed.adminNotifications[0].title,
    "Course Report Submitted"
  );
});

test("keeps the dashboard message within the 255 character column", async () => {
  users.get(REPORTER_ID).name = "N".repeat(200);

  const res = await postReport({
    ...validBody(),
    courseName: "C".repeat(200),
  });

  assert.equal(res.status, 201);

  assert.ok(committed.adminNotifications[0].message.length <= 255);
});

test("runs every write in one committed transaction", async () => {
  await postReport();

  assert.equal(transactions.length, 1);
  assert.equal(transactions[0].state, "committed");
  assert.deepEqual(outsideTransaction, []);
});

// ---------------------------------------------------------------------------
// Course report failure handling
// ---------------------------------------------------------------------------
const assertRolledBack = async (res) => {
  const body = await res.json();

  assert.equal(res.status, 500);
  assert.equal(body.success, false);
  assert.equal(body.message, "Internal server error");

  if ("error" in body) {
    assert.equal(body.error, body.message);
  }

  assert.ok(body.requestId, "response must carry a request id");

  assert.equal(
    body.requestId,
    res.headers.get("x-request-id")
  );

  assert.ok(
    !JSON.stringify(body).includes("injected"),
    "internal error text must not leak"
  );

  assert.equal(transactions.length, 1);
  assert.equal(transactions[0].state, "rolled_back");

  assertNothingPersisted();

  const failuresForRequest = records.filter(
    (entry) => entry.level === 50 && entry.requestId === body.requestId
  );

  assert.equal(
    failuresForRequest.length,
    1,
    "failure must be logged once with its request ID"
  );

  const logged =
    JSON.stringify(records) +
    console.error.mock.calls.map((c) => c.arguments.join(" ")).join("\n");

  assert.ok(logged.includes(body.requestId), "log must carry the request id");
  assert.ok(!logged.includes("injected"), "internal error text must not reach the logs");
};

test("report creation failure rolls back and sends no notifications", async () => {
  failOnce("reportCreate");

  const res = await postReport();

  await assertRolledBack(res);

  assert.equal(moderatorFindAllOptions.length, 0);
  assert.equal(notificationAttempts, 0);
});

test("moderator lookup failure rolls back the already created report", async () => {
  failOnce("moderatorLookup");

  const res = await postReport();

  await assertRolledBack(res);

  assert.equal(notificationAttempts, 0);
});

test("first moderator notification failure rolls back the report", async () => {
  failures.notificationAt = 1;

  const res = await postReport();

  await assertRolledBack(res);
});

test("a later moderator notification failure discards earlier notifications", async () => {
  failures.notificationAt = 3;

  const res = await postReport();

  await assertRolledBack(res);

  assert.equal(
    notificationAttempts,
    3,
    "two notifications were written before the failure"
  );
});

test("dashboard notification failure rolls back the report and every moderator notification", async () => {
  failOnce("dashboardNotification");

  const res = await postReport();

  await assertRolledBack(res);

  assert.equal(notificationAttempts, MODERATOR_IDS.length);
});

test("commit failure answers 500 and persists nothing", async () => {
  failOnce("commit");

  const res = await postReport();

  await assertRolledBack(res);
});

// ---------------------------------------------------------------------------
// Course report retry behaviour
// ---------------------------------------------------------------------------
test("retrying after a failed attempt creates exactly one report and one set of notifications", async () => {
  failOnce("dashboardNotification");

  const first = await postReport();

  assert.equal(first.status, 500);

  assertNothingPersisted();

  const second = await postReport();

  assert.equal(second.status, 201);
  assert.equal(committed.reports.length, 1);

  assert.deepEqual(
    committed.notifications.map((n) => n.userId).sort(),
    MODERATOR_IDS
  );

  assert.equal(committed.adminNotifications.length, 1);

  assert.deepEqual(
    transactions.map((t) => t.state),
    ["rolled_back", "committed"]
  );

  assert.equal(
    committed.notifications[0].metadata.reportId,
    committed.reports[0].id
  );
});

test("retrying after a mid-notification failure leaves no notification from the failed attempt", async () => {
  failures.notificationAt = 2;

  const first = await postReport();

  assert.equal(first.status, 500);

  const second = await postReport();

  assert.equal(second.status, 201);
  assert.equal(committed.notifications.length, MODERATOR_IDS.length);

  assert.equal(
    new Set(committed.notifications.map((n) => n.userId)).size,
    MODERATOR_IDS.length
  );
});

// ---------------------------------------------------------------------------
// Support ticket tests
// ---------------------------------------------------------------------------
test("creates a support ticket and notifies all moderators", async () => {
  const res = await postSupportTicket();
  const body = await res.json();

  assert.equal(res.status, 201);
  assert.equal(body.success, true);
  assert.equal(committed.tickets.length, 1);

  const ticket = committed.tickets[0];

  assert.equal(ticket.requesterId, REPORTER_ID);
  assert.equal(ticket.subject, "Login problem");
  assert.equal(ticket.category, "technical");
  assert.equal(ticket.priority, "normal");
  assert.equal(ticket.status, "open");

  assert.equal(committed.ticketMessages.length, 1);
  assert.equal(committed.ticketMessages[0].ticketId, ticket.id);

  assert.equal(
    committed.ticketMessages[0].message,
    "I cannot log in to my learner account."
  );

  assert.deepEqual(
    committed.notifications.map((n) => n.userId).sort(),
    MODERATOR_IDS
  );

  assert.equal(transactions.length, 1);
  assert.equal(transactions[0].state, "committed");
});

test("learners can only see their own support tickets", async () => {
  await postSupportTicket();

  await postSupportTicket(
    {
      subject: "Payment problem",
      category: "payment",
      priority: "normal",
      message: "My payment is not showing.",
    },
    {
      token: tokenFor(OTHER_USER_ID),
    }
  );

  const res = await getSupportTickets();
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.tickets.length, 1);
  assert.equal(body.tickets[0].requesterId, REPORTER_ID);
});

test("learners can view only their own support tickets", async () => {
  await postSupportTicket();

  const ticket = committed.tickets[0];

  // Ticket owner can view it.
  const ownResponse = await getSupportTicket(ticket.id);
  
  assert.equal(ownResponse.status, 200);

  // Another learner cannot view it.
  const otherResponse = await getSupportTicket(
    ticket.id,
    {
      token: tokenFor(OTHER_USER_ID),
    }
  );

  assert.equal(otherResponse.status, 403);
});
 test("learners can reply to their own support tickets", async () => {
  await postSupportTicket();

  const ticket = committed.tickets[0];

  const response = await replyToSupportTicket(
    ticket.id,
    "I have tried resetting my password, but it still does not work."
  );

  const body = await response.json();
 

  assert.equal(response.status, 201);
  assert.equal(body.success, true);

  assert.equal(committed.ticketMessages.length, 2);

  const reply = committed.ticketMessages[1];

  assert.equal(reply.ticketId, ticket.id);
  assert.equal(reply.senderId, REPORTER_ID);
  assert.equal(
    reply.message,
    "I have tried resetting my password, but it still does not work."
  );
});
test("learners cannot reply to another learner's support ticket", async () => {
  await postSupportTicket();

  const ticket = committed.tickets[0];

  const response = await replyToSupportTicket(
    ticket.id,
    "I want to reply to this ticket.",
    {
      token: tokenFor(OTHER_USER_ID),
    }
  );

  const body = await response.json();

  assert.equal(response.status, 403);
  assert.equal(body.success, false);
  assert.equal(committed.ticketMessages.length, 1);
});
test("admin can update a support ticket status", async () => {
  await postSupportTicket();

  const ticket = committed.tickets[0];

  const response = await updateSupportTicketStatus(
    ticket.id,
    "in_progress",
    {
      token: tokenFor(ADMIN_ID),
    }
  );

  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(committed.tickets[0].status, "in_progress");
});
test("learners cannot update support ticket status", async () => {
  await postSupportTicket();

  const ticket = committed.tickets[0];

  const response = await updateSupportTicketStatus(
    ticket.id,
    "resolved"
  );

  const body = await response.json();

  assert.equal(response.status, 403);
  assert.equal(body.success, false);
  assert.equal(committed.tickets[0].status, "open");
});
test("closed support tickets cannot be reopened", async () => {
  await postSupportTicket();

  const ticket = committed.tickets[0];

  ticket.status = "closed";

  const response = await updateSupportTicketStatus(
    ticket.id,
    "open",
    {
      token: tokenFor(ADMIN_ID),
    }
  );

  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.success, false);
  assert.equal(committed.tickets[0].status, "closed");
});
test("admin can reply to a learner's support ticket", async () => {
  await postSupportTicket();

  const ticket = committed.tickets[0];

  const response = await replyToSupportTicket(
    ticket.id,
    "Our support team is checking your login issue.",
    {
      token: tokenFor(ADMIN_ID),
    }
  );

  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.success, true);
  assert.equal(committed.ticketMessages.length, 2);

  const reply = committed.ticketMessages[1];

  assert.equal(reply.senderId, ADMIN_ID);
  assert.equal(
    reply.message,
    "Our support team is checking your login issue."
  );

  assert.equal(
    committed.notifications.some(
      (notification) => notification.userId === REPORTER_ID
    ),
    true
  );
});