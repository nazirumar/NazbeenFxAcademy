/**
 * Pure activity-type constant shared between server code and client
 * components. The Prisma enum values live in the generated client, which is
 * not importable from edge/client bundles — so the union is mirrored here
 * and kept in sync with prisma/schema.prisma (ActivityType).
 */

export type ActivityType =
  | "COURSE_ENROLLED"
  | "LESSON_STARTED"
  | "LESSON_COMPLETED"
  | "RESOURCE_VIEWED"
  | "STUDY_SESSION_STARTED"
  | "STUDY_SESSION_COMPLETED"
  | "GOAL_COMPLETED"
  | "PROFILE_UPDATED"
  | "PAYMENT_SUCCESS"
  | "PAYMENT_FAILED"
  | "SUBSCRIPTION_CANCELLED";
