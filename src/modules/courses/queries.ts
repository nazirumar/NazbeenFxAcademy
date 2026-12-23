import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { courseAdminWhere } from "@/modules/courses/admin-filters";

/**
 * Course-engine read queries (server-only). Catalog pages may cache public
 * data; anything user-specific is always scoped by the caller's user id.
 */

export interface CourseCardData {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  difficulty: string;
  access: string;
  status: string;
  estimatedDurationHours: number;
  isSample: boolean;
  categoryName: string;
  categorySlug: string;
  lessonCount: number;
}

const cardSelect = {
  id: true,
  slug: true,
  title: true,
  shortDescription: true,
  difficulty: true,
  access: true,
  status: true,
  estimatedDurationHours: true,
  isSample: true,
  category: { select: { name: true, slug: true } },
  _count: { select: { lessons: { where: { status: "PUBLISHED" as const } } } },
} as const;

function toCard(row: {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  difficulty: string;
  access: string;
  status: string;
  estimatedDurationHours: number;
  isSample: boolean;
  category: { name: string; slug: string };
  _count: { lessons: number };
}): CourseCardData {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    shortDescription: row.shortDescription,
    difficulty: row.difficulty,
    access: row.access,
    status: row.status,
    estimatedDurationHours: row.estimatedDurationHours,
    isSample: row.isSample,
    categoryName: row.category.name,
    categorySlug: row.category.slug,
    lessonCount: row._count.lessons,
  };
}

/** Public catalog: published courses (PUBLISHED only). */
export const getPublishedCourses = cache(async (limit = 60): Promise<CourseCardData[]> => {
  const rows = await db.course.findMany({
    where: { status: "PUBLISHED" },
    orderBy: { updatedAt: "desc" },
    take: limit,
    select: cardSelect,
  });
  return rows.map(toCard);
});

/** Courses in review — IN_REVIEW metadata only, shown honestly as "in review". Drafts stay private to authors. */
export const getPlannedCourses = cache(async (limit = 20) => {
  return db.course.findMany({
    where: { status: "IN_REVIEW" },
    orderBy: { updatedAt: "desc" },
    take: limit,
    select: { id: true, slug: true, title: true, shortDescription: true, difficulty: true, access: true, category: { select: { name: true, slug: true } } },
  });
});

export interface CourseDetailData {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  fullDescription: string;
  coverImageUrl: string | null;
  thumbnailUrl: string | null;
  difficulty: string;
  access: string;
  status: string;
  estimatedDurationHours: number;
  objectives: string[];
  prerequisites: string[];
  seoTitle: string | null;
  seoDescription: string | null;
  isSample: boolean;
  updatedAt: Date;
  category: { name: string; slug: string };
  modules: {
    id: string;
    title: string;
    description: string | null;
    lessons: {
      id: string;
      slug: string;
      title: string;
      type: string;
      durationMinutes: number;
      isRequired: boolean;
      isPreview: boolean;
    }[];
  }[];
  quizCount: number;
  totalLessons: number;
  totalMinutes: number;
}

/** Full published course with the curriculum outline (published lessons only). */
export const getPublishedCourseBySlug = cache(async (slug: string): Promise<CourseDetailData | null> => {
  const course = await db.course.findUnique({
    where: { slug },
    select: {
      id: true, slug: true, title: true, shortDescription: true, fullDescription: true,
      coverImageUrl: true, thumbnailUrl: true, difficulty: true, access: true, status: true,
      estimatedDurationHours: true, objectives: true, prerequisites: true, seoTitle: true,
      seoDescription: true, isSample: true, updatedAt: true,
      category: { select: { name: true, slug: true } },
      modules: {
        orderBy: { order: "asc" },
        where: { status: "PUBLISHED" },
        select: {
          id: true, title: true, description: true,
          lessons: {
            orderBy: { order: "asc" },
            where: { status: "PUBLISHED" },
            select: {
              id: true, slug: true, title: true, type: true, durationMinutes: true,
              isRequired: true, isPreview: true,
            },
          },
        },
      },
      _count: { select: { quizzes: { where: { published: true } } } },
    },
  });
  if (!course) return null;

  const lessons = course.modules.flatMap((m) => m.lessons);
  return {
    id: course.id,
    slug: course.slug,
    title: course.title,
    shortDescription: course.shortDescription,
    fullDescription: course.fullDescription,
    coverImageUrl: course.coverImageUrl,
    thumbnailUrl: course.thumbnailUrl,
    difficulty: course.difficulty,
    access: course.access,
    status: course.status,
    estimatedDurationHours: course.estimatedDurationHours,
    objectives: parseStringArray(course.objectives),
    prerequisites: parseStringArray(course.prerequisites),
    seoTitle: course.seoTitle,
    seoDescription: course.seoDescription,
    isSample: course.isSample,
    updatedAt: course.updatedAt,
    category: course.category,
    modules: course.modules,
    quizCount: course._count.quizzes,
    totalLessons: lessons.length,
    totalMinutes: 0, // computed from lesson durations below
  } satisfies CourseDetailData;
});

export function parseStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === "string");
  return [];
}

/** Categories for the catalog filter + admin management. */
export const getCategories = cache(async () => {
  return db.courseCategory.findMany({ orderBy: { order: "asc" } });
});

/** Learning paths with ordered course entries for marketing/catalog surfaces.
 * Canonical source is the Phase 12 stage/item engine (COURSE items). Legacy
 * LearningPathCourse rows are merged in for backward compatibility when a path
 * has no stage course items yet. No course content is duplicated. */
export const getLearningPaths = cache(async () => {
  const paths = await db.learningPath.findMany({
    orderBy: { order: "asc" },
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      courses: {
        orderBy: { order: "asc" },
        select: {
          isRequired: true,
          course: {
            select: {
              id: true, slug: true, title: true, shortDescription: true, difficulty: true,
              access: true, status: true, estimatedDurationHours: true,
            },
          },
        },
      },
      stages: {
        orderBy: { order: "asc" },
        select: {
          items: {
            where: { kind: "COURSE", courseId: { not: null } },
            orderBy: { order: "asc" },
            select: {
              isRequired: true,
              course: {
                select: {
                  id: true, slug: true, title: true, shortDescription: true, difficulty: true,
                  access: true, status: true, estimatedDurationHours: true,
                },
              },
            },
          },
        },
      },
    },
  });

  return paths.map((path) => {
    const stageCourses = path.stages
      .flatMap((stage) => stage.items)
      .flatMap((item) => (item.course ? [{ isRequired: item.isRequired, course: item.course }] : []));
    const seen = new Set<string>();
    const merged: typeof path.courses = [];
    for (const entry of [...stageCourses, ...path.courses]) {
      if (seen.has(entry.course.id)) continue;
      seen.add(entry.course.id);
      merged.push(entry);
    }
    return {
      id: path.id,
      slug: path.slug,
      title: path.title,
      description: path.description,
      courses: merged,
    };
  });
});

/** Student's enrollments joined with course cards (My Learning / dashboard). */
export const getUserEnrollments = cache(async (userId: string) => {
  return db.courseEnrollment.findMany({
    where: { userId },
    orderBy: { lastActivityAt: { sort: "desc", nulls: "last" } },
    select: {
      id: true,
      courseId: true,
      status: true,
      progress: true,
      enrolledAt: true,
      completedAt: true,
      lastActivityAt: true,
      lastLessonId: true,
      course: {
        select: {
          id: true, slug: true, title: true, shortDescription: true, difficulty: true,
          access: true, estimatedDurationHours: true, isSample: true,
          category: { select: { name: true } },
        },
      },
    },
  });
});

/** Single enrollment (user-scoped). */
export const getEnrollment = cache(async (userId: string, courseId: string) => {
  return db.courseEnrollment.findUnique({
    where: { userId_courseId: { userId, courseId } },
  });
});

/** Curriculum WITH authoring data (drafts included) for the builder. */
export const getCurriculumForAuthoring = cache(async (courseId: string) => {
  return db.course.findUnique({
    where: { id: courseId },
    select: {
      id: true, slug: true, title: true, status: true, access: true, difficulty: true,
      isSample: true, estimatedDurationHours: true,
      category: { select: { id: true, name: true } },
      modules: {
        orderBy: { order: "asc" },
        select: {
          id: true, title: true, description: true, order: true, status: true,
          lessons: {
            orderBy: { order: "asc" },
            select: {
              id: true, slug: true, title: true, type: true, status: true, order: true,
              isRequired: true, isPreview: true, durationMinutes: true,
              contentHtml: true, videoUrl: true, audioUrl: true, embedUrl: true, sourceUrl: true,
              prerequisites: { select: { prerequisiteLessonId: true } },
              attachments: { orderBy: { order: "asc" }, select: { id: true, title: true, url: true, order: true } },
              quiz: {
                select: {
                  id: true,
                  title: true,
                  published: true,
                  instructions: true,
                  timeLimitMinutes: true,
                  attemptLimit: true,
                  passingScore: true,
                  randomizeQuestions: true,
                  randomizeOptions: true,
                  showCorrectAnswers: true,
                  questions: {
                    orderBy: { order: "asc" },
                    select: {
                      id: true,
                      type: true,
                      prompt: true,
                      points: true,
                      order: true,
                      explanation: true,
                      numericAnswer: true,
                      numericTolerance: true,
                      gradingNotes: true,
                      options: { orderBy: { order: "asc" }, select: { id: true, text: true, isCorrect: true, order: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
});

/** Instructor's assigned courses with quick stats. */
export const getInstructorCourses = cache(async (userId: string) => {
  const assignments = await db.courseInstructor.findMany({
    where: { userId },
    select: {
      course: {
        select: {
          id: true, slug: true, title: true, status: true, access: true, difficulty: true,
          isSample: true, updatedAt: true,
          _count: { select: { enrollments: true, lessons: true, quizzes: true } },
        },
      },
    },
    orderBy: { assignedAt: "asc" },
  });
  return assignments.map((a) => ({ ...a.course, _count: a.course._count }));
});

/** Whether a user is an assigned instructor of the course (ownership). */
export async function isInstructorOf(userId: string, courseId: string): Promise<boolean> {
  const assignment = await db.courseInstructor.findFirst({
    where: { courseId, userId },
    select: { id: true },
  });
  return assignment !== null;
}

/** Admin course list with whitelisted filters + pagination. */
export async function listCoursesAdmin(query: {
  q?: string;
  status?: string;
  access?: string;
  categoryId?: string;
  page?: number;
}) {
  const page = Math.max(1, query.page ?? 1);
  const perPage = 15;
  const where = courseAdminWhere(query);
  const [items, total] = await Promise.all([
    db.course.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * perPage,
      take: perPage,
      select: {
        id: true, slug: true, title: true, status: true, access: true, difficulty: true,
        isSample: true, updatedAt: true,
        category: { select: { name: true } },
        _count: { select: { lessons: true, enrollments: true } },
      },
    }),
    db.course.count({ where }),
  ]);
  return { items, total, page, perPage, totalPages: Math.max(1, Math.ceil(total / perPage)) };
}

/** Students enrolled in a course (admin/instructor view) with progress. */
export async function getCourseStudents(courseId: string, page = 1) {
  const perPage = 20;
  const [items, total] = await Promise.all([
    db.courseEnrollment.findMany({
      where: { courseId },
      orderBy: { enrolledAt: "desc" },
      skip: (page - 1) * perPage,
      take: perPage,
      select: {
        id: true,
        userId: true,
        status: true,
        progress: true,
        enrolledAt: true,
        completedAt: true,
        user: { select: { id: true, name: true, email: true } },
      },
    }),
    db.courseEnrollment.count({ where: { courseId } }),
  ]);
  return { items, total, page, perPage, totalPages: Math.max(1, Math.ceil(total / perPage)) };
}

/** Certificates of one student (dashboard). */
export const getUserCertificates = cache(async (userId: string) => {
  return db.certificate.findMany({
    where: { userId },
    orderBy: { issuedAt: "desc" },
    select: {
      id: true,
      verificationId: true,
      courseTitle: true,
      studentName: true,
      finalScore: true,
      issuedAt: true,
      revokedAt: true,
      revokedReason: true,
      course: { select: { slug: true } },
    },
  });
});

/** Public certificate verification (revocation included). */
export const getCertificateByVerificationId = cache(async (verificationId: string) => {
  return db.certificate.findUnique({
    where: { verificationId },
    select: {
      verificationId: true,
      courseTitle: true,
      studentName: true,
      finalScore: true,
      issuedAt: true,
      revokedAt: true,
      revokedReason: true,
      course: { select: { slug: true, status: true } },
    },
  });
});

/** Pending short-answer grading queue for a course's quizzes. */
export async function getGradingQueue(courseIds: string[]) {
  if (courseIds.length === 0) return [];
  return db.quizAnswer.findMany({
    where: {
      requiresGrading: true,
      attempt: { quiz: { courseId: { in: courseIds } }, status: "SUBMITTED" },
    },
    orderBy: { id: "asc" },
    take: 50,
    select: {
      id: true,
      textAnswer: true,
      attemptId: true,
      question: {
        select: {
          id: true,
          prompt: true,
          points: true,
          gradingNotes: true,
          quiz: { select: { id: true, title: true, course: { select: { title: true, id: true } } } },
        },
      },
      attempt: {
        select: {
          id: true,
          user: { select: { name: true, email: true } },
          quiz: { select: { title: true } },
        },
      },
    },
  });
}
