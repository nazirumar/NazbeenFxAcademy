import { Prisma } from "@prisma/client";

/** Shared server-side audience filter used by legacy and communications-center announcements. */
export function audienceWhere(
  audience:
    | "ALL"
    | "STUDENTS"
    | "INSTRUCTORS"
    | "ACTIVE_SUBSCRIBERS"
    | "COURSE_ENROLLEES"
    | "PLAN_MEMBERS",
  audienceRef?: string | null,
): Prisma.UserWhereInput {
  switch (audience) {
    case "STUDENTS":
      return { role: { in: ["STUDENT", "MEMBER"] }, status: "ACTIVE" };
    case "INSTRUCTORS":
      return { role: { in: ["INSTRUCTOR", "MENTOR"] }, status: "ACTIVE" };
    case "ACTIVE_SUBSCRIBERS":
      return { status: "ACTIVE", subscriptions: { some: { status: "ACTIVE" } } };
    case "COURSE_ENROLLEES":
      return audienceRef
        ? { status: "ACTIVE", enrollments: { some: { courseId: audienceRef, status: "ACTIVE" } } }
        : { status: "ACTIVE", enrollments: { some: { status: "ACTIVE" } } };
    case "PLAN_MEMBERS":
      return audienceRef
        ? { status: "ACTIVE", subscriptions: { some: { status: "ACTIVE", planId: audienceRef } } }
        : { status: "ACTIVE", subscriptions: { some: { status: "ACTIVE" } } };
    default:
      return { status: "ACTIVE" };
  }
}
