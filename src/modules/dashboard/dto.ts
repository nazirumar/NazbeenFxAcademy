export type CourseEnrollmentDTO = {
  id: string;
  courseId: string;
  status: "ACTIVE" | "PAUSED" | "COMPLETED" | "CANCELLED";
  progress: number;
  enrolledAt: Date;
  completedAt: Date | null;
  lastActivityAt: Date | null;
  lastLessonId: string | null;
  course: {
    id: string;
    slug: string;
    title: string;
    shortDescription: string;
    difficulty: string;
    access: string;
    estimatedDurationHours: number;
    isSample: boolean;
    category: { name: string };
  };
};
