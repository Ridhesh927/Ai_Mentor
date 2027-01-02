import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ensureProfileCompleteness,
  formatFullName,
  formatPublicUserProfile,
  resolveGoogleProfileNames,
} from "../utils/userUtils.js";

test("formatFullName handles missing values and extra whitespace", () => {
  assert.equal(formatFullName("Neeraj", "Saini"), "Neeraj Saini");
  assert.equal(formatFullName("Neeraj", undefined), "Neeraj");
  assert.equal(formatFullName(undefined, undefined), "");
  assert.equal(formatFullName("  Asha  ", "  de   Silva "), "Asha de Silva");
});

test("resolveGoogleProfileNames normalizes whitespace and preserves precedence", () => {
  assert.deepEqual(resolveGoogleProfileNames({ name: "  Asha   Rao " }), {
    firstName: "Asha",
    lastName: "Rao",
    fullName: "Asha Rao",
  });
  assert.deepEqual(resolveGoogleProfileNames({ name: "\tAsha\t  de   Silva\n" }), {
    firstName: "Asha",
    lastName: "de Silva",
    fullName: "Asha de Silva",
  });
  assert.deepEqual(resolveGoogleProfileNames({ name: "  Asha  " }), {
    firstName: "Asha",
    lastName: "",
    fullName: "Asha",
  });
  assert.deepEqual(
    resolveGoogleProfileNames({
      name: "Asha Rao",
      given_name: "Rao",
      family_name: "Asha",
    }),
    {
      firstName: "Rao",
      lastName: "Asha",
      fullName: "Rao Asha",
    },
  );
  assert.deepEqual(
    resolveGoogleProfileNames({
      name: "   \t  ",
      email: "asha.learner@example.com",
    }),
    {
      firstName: "asha.learner",
      lastName: "",
      fullName: "asha.learner",
    },
  );
  assert.deepEqual(
    resolveGoogleProfileNames({
      given_name: "Marie Claire",
      name: "Marie Claire",
    }),
    {
      firstName: "Marie Claire",
      lastName: "",
      fullName: "Marie Claire",
    },
  );
});

test("ensureProfileCompleteness handles missing and complete users", async () => {
  assert.equal(await ensureProfileCompleteness(null), false);
  let saves = 0;
  const user = {
    firstName: " Neeraj ",
    lastName: " Saini ",
    bio: " Developer ",
    avatar_url: " avatar.png ",
    googleId: null,
    isProfileComplete: false,
    async save() {
      saves += 1;
    },
  };

  assert.equal(await ensureProfileCompleteness(user), true);
  assert.equal(user.isProfileComplete, true);
  assert.equal(saves, 1);
});

test("Google-linked profiles require a password and unchanged state is not saved", async () => {
  let saves = 0;
  const user = {
    firstName: "Neeraj",
    lastName: "Saini",
    bio: "Developer",
    avatar_url: "avatar.png",
    googleId: "google-id",
    password: "",
    isProfileComplete: false,
    async save() {
      saves += 1;
    },
  };

  assert.equal(await ensureProfileCompleteness(user), false);
  assert.equal(saves, 0);
});

test("formatPublicUserProfile handles missing avatars, incomplete profiles, empty courses, and roles", () => {
  assert.equal(formatPublicUserProfile(null), null);
  assert.equal(formatPublicUserProfile(undefined), null);

  const incomplete = formatPublicUserProfile({
    id: "u-1",
    name: "Asha",
    email: "asha@example.com",
    password: "hashed-password",
    sessions: [{ id: "s1" }],
    resetPasswordToken: "secret-token",
  });

  assert.deepEqual(incomplete, {
    id: "u-1",
    firstName: null,
    lastName: null,
    name: "Asha",
    email: "asha@example.com",
    role: "user",
    bio: "",
    avatar_url: null,
    isProfileComplete: false,
    googleId: null,
    hasPassword: true,
    purchasedCourses: [],
  });
  assert.equal("password" in incomplete, false);
  assert.equal("sessions" in incomplete, false);
  assert.equal("resetPasswordToken" in incomplete, false);

  const adminWithoutPassword = formatPublicUserProfile({
    id: "u-2",
    firstName: "Admin",
    lastName: "One",
    name: "Admin One",
    email: "admin@example.com",
    role: "admin",
    bio: "Platform admin",
    avatar_url: "",
    isProfileComplete: false,
    googleId: "g-123",
    password: null,
    purchasedCourses: null,
  });

  assert.deepEqual(adminWithoutPassword, {
    id: "u-2",
    firstName: "Admin",
    lastName: "One",
    name: "Admin One",
    email: "admin@example.com",
    role: "admin",
    bio: "Platform admin",
    avatar_url: null,
    isProfileComplete: false,
    googleId: "g-123",
    hasPassword: false,
    purchasedCourses: [],
  });

  const superadmin = formatPublicUserProfile({
    id: "u-3",
    firstName: "Super",
    lastName: "Admin",
    name: "Super Admin",
    email: "super@example.com",
    role: "superadmin",
    bio: "Root",
    avatar_url: "https://cdn.test/super.png",
    isProfileComplete: true,
    googleId: null,
    password: "hash",
    purchasedCourses: [{ courseId: 10 }],
  });

  assert.equal(superadmin.role, "superadmin");
  assert.equal(superadmin.avatar_url, "https://cdn.test/super.png");
  assert.equal(superadmin.isProfileComplete, true);
  assert.equal(superadmin.hasPassword, true);
  assert.deepEqual(superadmin.purchasedCourses, [{ courseId: 10 }]);
});
