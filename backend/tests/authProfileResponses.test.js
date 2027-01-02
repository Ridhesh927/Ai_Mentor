import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "profile-responses-test-secret";

const { default: User } = await import("../models/User.js");
const { default: Notification } = await import("../models/Notification.js");
const { authServices } = await import("../services/authExternalServices.js");
const { register, login, googleLogin } = await import("../controllers/authController.js");

const COMMON_PUBLIC_FIELDS = [
  "id",
  "firstName",
  "lastName",
  "name",
  "email",
  "role",
  "bio",
  "avatar_url",
  "isProfileComplete",
  "googleId",
  "hasPassword",
  "purchasedCourses",
];

const extractCommonProfile = (body) => {
  const profile = {};
  for (const field of COMMON_PUBLIC_FIELDS) {
    profile[field] = body[field];
  }
  return profile;
};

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

const originals = {
  findOne: User.findOne,
  create: User.create,
  notificationCreate: Notification.create,
  verifyGoogleIdToken: authServices.verifyGoogleIdToken,
  uploadAvatar: authServices.uploadAvatar,
};

beforeEach(() => {
  User.findOne = async () => null;
  User.create = async () => {
    throw new Error("unexpected User.create");
  };
  Notification.create = async (data) => ({ id: "notif-1", ...data });
  authServices.verifyGoogleIdToken = async () => {
    throw new Error("unexpected verifyGoogleIdToken");
  };
  authServices.uploadAvatar = async () => {
    throw new Error("unexpected uploadAvatar");
  };
});

after(() => {
  User.findOne = originals.findOne;
  User.create = originals.create;
  Notification.create = originals.notificationCreate;
  authServices.verifyGoogleIdToken = originals.verifyGoogleIdToken;
  authServices.uploadAvatar = originals.uploadAvatar;
});

test("register returns shared public profile fields with incomplete profile, missing avatar, and empty courses", async () => {
  User.findOne = async () => null;
  User.create = async (data) => ({
    id: "reg-1",
    ...data,
    role: "user",
    bio: "",
    avatar_url: null,
    isProfileComplete: false,
    googleId: null,
    purchasedCourses: [],
    async save() {},
  });

  const { state, res } = createResponse();
  await register(
    {
      body: {
        firstName: "Asha",
        lastName: "Rao",
        name: "Asha Rao",
        email: "asha@example.com",
        password: "Password123!",
      },
    },
    res,
  );

  assert.equal(state.statusCode, 201);
  assert.equal(state.body.isNewUser, true);
  assert.ok(state.body.token);
  assert.deepEqual(extractCommonProfile(state.body), {
    id: "reg-1",
    firstName: "Asha",
    lastName: "Rao",
    name: "Asha Rao",
    email: "asha@example.com",
    role: "user",
    bio: "",
    avatar_url: null,
    isProfileComplete: false,
    googleId: null,
    hasPassword: true,
    purchasedCourses: [],
  });
});

test("login returns shared public profile fields for incomplete profile, missing avatar, and different roles", async () => {
  for (const role of ["user", "admin", "superadmin"]) {
    const storedUser = {
      id: `login-${role}`,
      firstName: "Asha",
      lastName: "Rao",
      name: "Asha Rao",
      email: `${role}@example.com`,
      password: "hashed-password",
      role,
      bio: "",
      avatar_url: undefined,
      isProfileComplete: false,
      googleId: undefined,
      purchasedCourses: [],
      isBlocked: false,
      matchPassword: async (pwd) => pwd === "Password123!",
      async save() {},
    };
    User.findOne = async () => storedUser;

    const { state, res } = createResponse();
    await login(
      {
        body: {
          email: storedUser.email,
          password: "Password123!",
        },
      },
      res,
    );

    assert.equal(state.statusCode, 200);
    assert.equal(state.body.isNewUser, false);
    assert.ok(state.body.token);
    assert.deepEqual(extractCommonProfile(state.body), {
      id: `login-${role}`,
      firstName: "Asha",
      lastName: "Rao",
      name: "Asha Rao",
      email: `${role}@example.com`,
      role,
      bio: "",
      avatar_url: null,
      isProfileComplete: false,
      googleId: null,
      hasPassword: true,
      purchasedCourses: [],
    });
  }
});

test("googleLogin returns shared public profile fields for new user without password or avatar", async () => {
  authServices.verifyGoogleIdToken = async () => ({
    uid: "google-uid-1",
    email: "google.new@example.com",
    email_verified: true,
    name: "Google Learner",
    given_name: "Google",
    family_name: "Learner",
  });

  User.findOne = async () => null;
  User.create = async (data) => ({
    id: "google-user-1",
    ...data,
    bio: "",
    isProfileComplete: false,
    purchasedCourses: [],
    async save() {},
  });

  const { state, res } = createResponse();
  await googleLogin({ body: { idToken: "mock-token" } }, res);

  assert.equal(state.statusCode, 200);
  assert.equal(state.body.isNewUser, true);
  assert.ok(state.body.token);
  assert.deepEqual(extractCommonProfile(state.body), {
    id: "google-user-1",
    firstName: "Google",
    lastName: "Learner",
    name: "Google Learner",
    email: "google.new@example.com",
    role: "user",
    bio: "",
    avatar_url: null,
    isProfileComplete: false,
    googleId: "google-uid-1",
    hasPassword: false,
    purchasedCourses: [],
  });
});

test("googleLogin sets hasPassword correctly for returning Google user with and without password", async () => {
  authServices.verifyGoogleIdToken = async () => ({
    uid: "google-uid-2",
    email: "returning@example.com",
    email_verified: true,
    name: "Returning User",
    given_name: "Returning",
    family_name: "User",
  });

  for (const passwordValue of [null, "hashed-password"]) {
    User.findOne = async () => ({
      id: "google-ret-1",
      firstName: "Returning",
      lastName: "User",
      name: "Returning User",
      email: "returning@example.com",
      role: "user",
      bio: "Bio",
      avatar_url: null,
      googleId: "google-uid-2",
      password: passwordValue,
      isProfileComplete: Boolean(passwordValue),
      purchasedCourses: [{ courseId: 42 }],
      isBlocked: false,
      async save() {},
    });

    const { state, res } = createResponse();
    await googleLogin({ body: { idToken: "mock-token" } }, res);

    assert.equal(state.statusCode, 200);
    assert.equal(state.body.isNewUser, false);
    assert.equal(state.body.hasPassword, Boolean(passwordValue));
    assert.equal(state.body.isProfileComplete, Boolean(passwordValue));
    assert.deepEqual(state.body.purchasedCourses, [{ courseId: 42 }]);
  }
});

test("register, login, and googleLogin return identical common public profile fields for equivalent stored profiles", async () => {
  const baseProfile = {
    id: "learner-1095",
    firstName: "Asha",
    lastName: "Rao",
    name: "Asha Rao",
    email: "asha.consistent@example.com",
    role: "user",
    bio: "",
    avatar_url: null,
    isProfileComplete: false,
    googleId: "google-1095",
    password: "hashed-password",
    purchasedCourses: [],
    isBlocked: false,
  };

  // 1. Registration
  User.findOne = async () => null;
  User.create = async () => ({
    ...baseProfile,
    async save() {},
  });
  const regOutcome = createResponse();
  await register(
    {
      body: {
        firstName: baseProfile.firstName,
        lastName: baseProfile.lastName,
        name: baseProfile.name,
        email: baseProfile.email,
        password: "Password123!",
      },
    },
    regOutcome.res,
  );

  // 2. Password login
  User.findOne = async () => ({
    ...baseProfile,
    matchPassword: async (pwd) => pwd === "Password123!",
    async save() {},
  });
  const loginOutcome = createResponse();
  await login(
    {
      body: {
        email: baseProfile.email,
        password: "Password123!",
      },
    },
    loginOutcome.res,
  );

  // 3. Google login
  authServices.verifyGoogleIdToken = async () => ({
    uid: baseProfile.googleId,
    email: baseProfile.email,
    email_verified: true,
    name: baseProfile.name,
    given_name: baseProfile.firstName,
    family_name: baseProfile.lastName,
  });
  User.findOne = async () => ({
    ...baseProfile,
    async save() {},
  });
  const googleOutcome = createResponse();
  await googleLogin({ body: { idToken: "mock-token" } }, googleOutcome.res);

  assert.equal(regOutcome.state.statusCode, 201);
  assert.equal(loginOutcome.state.statusCode, 200);
  assert.equal(googleOutcome.state.statusCode, 200);

  assert.equal(regOutcome.state.body.isNewUser, true);
  assert.equal(loginOutcome.state.body.isNewUser, false);
  assert.equal(googleOutcome.state.body.isNewUser, false);

  const regCommon = extractCommonProfile(regOutcome.state.body);
  const loginCommon = extractCommonProfile(loginOutcome.state.body);
  const googleCommon = extractCommonProfile(googleOutcome.state.body);

  assert.deepEqual(regCommon, loginCommon);
  assert.deepEqual(loginCommon, googleCommon);
});
