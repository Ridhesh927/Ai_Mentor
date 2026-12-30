import User from "./User.js";
import Course from "./Course.js";
import Module from "./Module.js";
import Lesson from "./Lesson.js";
import LessonContent from "./LessonContent.js";
import Preference from "./Preference.js";
import AIVideo from "./AIVideo.js";
import CalendarTask from "./CalendarTask.js";
import CourseFeedback from "./CourseFeedback.js";
import FlashcardDeck from "./FlashcardDeck.js";
import Admin from "./Admin.js";
import Assignment from "./Assignment.js";
import AssignmentSubmission from "./AssignmentSubmission.js";

/* ======================
   COURSE → MODULE
====================== */

Course.hasMany(Module, {
  foreignKey: "courseId",
  as: "modules",
  onDelete: "CASCADE",
});

Module.belongsTo(Course, {
  foreignKey: "courseId",
});

/* ======================
   MODULE → LESSON
====================== */

Module.hasMany(Lesson, {
  foreignKey: "moduleId",
  as: "lessons",
  onDelete: "CASCADE",
});

Lesson.belongsTo(Module, {
  foreignKey: "moduleId",
});

/* ======================
   LESSON → CONTENT
====================== */

Lesson.hasOne(LessonContent, {
  foreignKey: "lessonId",
  as: "content",
  onDelete: "CASCADE",
});

LessonContent.belongsTo(Lesson, {
  foreignKey: "lessonId",
});

/* ======================
   USER → PREFERENCE
====================== */

User.hasOne(Preference, {
  foreignKey: "user_id",
  as: "preferences",
  onDelete: "CASCADE",
});

Preference.belongsTo(User, {
  foreignKey: "user_id",
});

/* ======================
   LESSON → AI VIDEO
====================== */

Lesson.hasMany(AIVideo, {
  foreignKey: "lessonId",
  as: "aiVideos",
  onDelete: "CASCADE",
});

AIVideo.belongsTo(Lesson, {
  foreignKey: "lessonId",
});

/* ======================
   USER → AI VIDEO
====================== */

User.hasMany(AIVideo, {
  foreignKey: "userId",
  as: "aiVideos",
  onDelete: "SET NULL",
});

AIVideo.belongsTo(User, {
  foreignKey: "userId",
  as: "user",
});

/* ======================
   USER → CALENDAR TASK
====================== */

User.hasMany(CalendarTask, {
  foreignKey: "userId",
  as: "calendarTasks",
  onDelete: "CASCADE",
});

CalendarTask.belongsTo(User, {
  foreignKey: "userId",
});

/* ======================
   COURSE → FEEDBACK
====================== */

Course.hasMany(CourseFeedback, {
  foreignKey: "courseId",
  as: "feedbacks",
  onDelete: "CASCADE",
});

CourseFeedback.belongsTo(Course, {
  foreignKey: "courseId",
});

/* ======================
   USER → FEEDBACK
====================== */

User.hasMany(CourseFeedback, {
  foreignKey: "userId",
  as: "feedbacks",
  onDelete: "CASCADE",
});

CourseFeedback.belongsTo(User, {
  foreignKey: "userId",
});

/* ======================
   USER → FLASHCARD DECK
====================== */

User.hasMany(FlashcardDeck, {
  foreignKey: "userId",
  as: "flashcardDecks",
  onDelete: "CASCADE",
});

FlashcardDeck.belongsTo(User, {
  foreignKey: "userId",
});

/* ======================
   COURSE → FLASHCARD DECK
====================== */

Course.hasMany(FlashcardDeck, {
  foreignKey: "courseId",
  as: "flashcardDecks",
  onDelete: "CASCADE",
});

FlashcardDeck.belongsTo(Course, {
  foreignKey: "courseId",
});

/* ======================
   LESSON → FLASHCARD DECK
====================== */

Lesson.hasMany(FlashcardDeck, {
  foreignKey: "lessonId",
  as: "flashcardDecks",
  onDelete: "CASCADE",
});

FlashcardDeck.belongsTo(Lesson, {
  foreignKey: "lessonId",
});

/* ======================
   COURSE → ASSIGNMENT
====================== */

Course.hasMany(Assignment, {
  foreignKey: "courseId",
  as: "assignments",
  onDelete: "CASCADE",
});

Assignment.belongsTo(Course, {
  foreignKey: "courseId",
});

/* ======================
   ADMIN → ASSIGNMENT
====================== */

Admin.hasMany(Assignment, {
  foreignKey: "createdBy",
  as: "createdAssignments",
  onDelete: "RESTRICT",
});

Assignment.belongsTo(Admin, {
  foreignKey: "createdBy",
  as: "creator",
});

/* ======================
   ASSIGNMENT → SUBMISSION
====================== */

Assignment.hasMany(AssignmentSubmission, {
  foreignKey: "assignmentId",
  as: "submissions",
  onDelete: "CASCADE",
});

AssignmentSubmission.belongsTo(Assignment, {
  foreignKey: "assignmentId",
});

/* ======================
   USER → ASSIGNMENT SUBMISSION
====================== */

User.hasMany(AssignmentSubmission, {
  foreignKey: "userId",
  as: "assignmentSubmissions",
  onDelete: "CASCADE",
});

AssignmentSubmission.belongsTo(User, {
  foreignKey: "userId",
  as: "learner",
});

/* ======================
   ADMIN → REVIEWED SUBMISSION
====================== */

Admin.hasMany(AssignmentSubmission, {
  foreignKey: "reviewerId",
  as: "reviewedSubmissions",
  onDelete: "SET NULL",
});

AssignmentSubmission.belongsTo(Admin, {
  foreignKey: "reviewerId",
  as: "reviewer",
});

/* ======================
   EXPORT ALL MODELS
====================== */

export {
  Course,
  Module,
  Lesson,
  LessonContent,
  User,
  AIVideo,
  Preference,
  CalendarTask,
  CourseFeedback,
  FlashcardDeck,
  Admin,
  Assignment,
  AssignmentSubmission,
};
