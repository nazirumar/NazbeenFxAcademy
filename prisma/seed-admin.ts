/**
 * Admin demo-data seed — IDEMPOTENT.
 *
 * Populates every user-scoped table for the `admin@example.com` account so the
 * admin dashboard shows real, DB-backed data. Every row uses a deterministic
 * id (or a natural unique key), so re-running the script never duplicates
 * anything and only fills what is missing.
 *
 * Truthfulness rules:
 *  - No real Paystack codes, meeting links, card details or auth artifacts are
 *    invented. Provider-backed values stay null and are labelled as demo data.
 *  - The one trade screenshot is a real generated PNG uploaded to the
 *    configured object storage (or the local `.data/journal-uploads` driver).
 *  - Auth artifacts (Account, Session, VerificationToken, reset/verification
 *    tokens) are intentionally NOT seeded: fake sessions/tokens are not data.
 *
 * Run: npx tsx prisma/seed-admin.ts
 */
import { config as loadEnv } from "dotenv";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { deflateSync } from "node:zlib";
import { Prisma, PrismaClient } from "@prisma/client";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

// Match Next's precedence (.env.local over .env) for the Neon credentials.
loadEnv({ path: ".env.local" });
loadEnv();

const db = new PrismaClient();

const TARGET_EMAIL = "admin@example.com";
const DEMO_STUDENT_EMAIL = "demo.student@nazbeen.example";
const YEAR = new Date().getUTCFullYear();

const now = new Date();
const MINUTE = 60_000;
const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(now.getTime() - n * DAY);
const daysFromNow = (n: number) => new Date(now.getTime() + n * DAY);
const minutesFrom = (base: Date, n: number) => new Date(base.getTime() + n * MINUTE);

/**
 * Deterministic id that still looks like a cuid (25 chars, starts with "c")
 * so any id validation in routes keeps working.
 */
function sid(name: string): string {
  const digest = createHash("sha256").update(`seed-admin:${name}`).digest("hex");
  return `c${digest.slice(0, 24)}`;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function must<T>(value: T | null | undefined, label: string): T {
  if (value === null || value === undefined) throw new Error(`[seed-admin] missing ${label}`);
  return value;
}

const dec = (value: string | number) => new Prisma.Decimal(value);

// ---------------------------------------------------------------------------
// Minimal PNG encoder (no dependencies) — used for one real trade screenshot.
// ---------------------------------------------------------------------------
function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBytes = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])), 0);
  return Buffer.concat([length, typeBytes, data, crc]);
}

function buildChartPng(): Buffer {
  const width = 480;
  const height = 270;
  const pixels = new Uint8Array(width * height * 3);
  const set = (x: number, y: number, r: number, g: number, b: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const index = (y * width + x) * 3;
    pixels[index] = r;
    pixels[index + 1] = g;
    pixels[index + 2] = b;
  };

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) set(x, y, 15, 23, 42);
  }
  for (let x = 0; x < width; x += 60) {
    for (let y = 0; y < height; y += 1) set(x, y, 30, 41, 59);
  }
  for (let y = 0; y < height; y += 45) {
    for (let x = 0; x < width; x += 1) set(x, y, 30, 41, 59);
  }

  const points: Array<[number, number]> = [
    [20, 220],
    [70, 200],
    [120, 210],
    [170, 170],
    [220, 180],
    [270, 140],
    [320, 150],
    [370, 110],
    [430, 90],
  ];
  for (let i = 0; i < points.length - 1; i += 1) {
    const [x0, y0] = points[i] as [number, number];
    const [x1, y1] = points[i + 1] as [number, number];
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let step = 0; step <= steps; step += 1) {
      const t = steps === 0 ? 0 : step / steps;
      const x = Math.round(x0 + (x1 - x0) * t);
      const y = Math.round(y0 + (y1 - y0) * t);
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) set(x + dx, y + dy, 34, 197, 94);
      }
    }
  }

  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 3 + 1)] = 0; // filter: none
    Buffer.from(pixels.subarray(y * width * 3, (y + 1) * width * 3)).copy(
      raw,
      y * (width * 3 + 1) + 1,
    );
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // truecolour
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Writes the screenshot to the active storage driver without importing server-only code. */
async function storeScreenshot(key: string, bytes: Buffer): Promise<void> {
  const endpoint = process.env.AWS_ENDPOINT_URL_S3;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  const bucket = process.env.STORAGE_BUCKET;

  if (endpoint && accessKeyId && secretAccessKey && bucket) {
    const client = new S3Client({
      endpoint,
      region: process.env.AWS_REGION ?? "us-east-1",
      forcePathStyle: true,
      credentials: { accessKeyId, secretAccessKey },
    });
    await client.send(
      new PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes, ContentType: "image/png" }),
    );
    return;
  }

  const root =
    process.env.JOURNAL_UPLOAD_DIR ?? path.join(process.cwd(), ".data", "journal-uploads");
  const target = path.join(root, key);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes);
}

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  const admin = await db.user.findUnique({ where: { email: TARGET_EMAIL } });
  if (!admin) {
    throw new Error(
      `[seed-admin] ${TARGET_EMAIL} not found. Create it with \`npm run admin:create\` first.`,
    );
  }
  const student = (await db.user.findUnique({ where: { email: DEMO_STUDENT_EMAIL } })) ?? admin;
  const userId = admin.id;
  console.log(`[seed-admin] targeting ${admin.email} (${userId}, role=${admin.role})`);

  // --- Supporting catalogue rows --------------------------------------------
  const course = must(
    await db.course.findUnique({
      where: { slug: "forex-foundations" },
      include: { lessons: true },
    }),
    "forex-foundations course (run prisma/seed-courses.ts)",
  );
  const lesson1 = must(
    course.lessons.find((lesson) => lesson.slug === "what-is-forex"),
    "what-is-forex lesson",
  );
  const lesson2 = must(
    course.lessons.find((lesson) => lesson.slug === "who-trades-forex"),
    "who-trades-forex lesson",
  );
  const quiz = must(
    await db.quiz.findFirst({
      where: { courseId: course.id, title: "Pips knowledge check" },
      include: {
        questions: {
          orderBy: { order: "asc" },
          include: { options: { orderBy: { order: "asc" } } },
        },
      },
    }),
    "Pips knowledge check quiz",
  );
  const pathRow = must(
    await db.learningPath.findUnique({ where: { slug: "forex-beginner-path" } }),
    "forex-beginner-path learning path",
  );
  const beginnerSpace = must(
    await db.communitySpace.findUnique({ where: { slug: "forex-beginners" } }),
    "forex-beginners community space",
  );
  const announcementsSpace = must(
    await db.communitySpace.findUnique({ where: { slug: "academy-announcements" } }),
    "academy-announcements community space",
  );
  const liveCategory = must(
    await db.liveSessionCategory.findUnique({ where: { slug: "market-basics" } }),
    "market-basics live category",
  );
  const liveProvider = must(
    await db.liveSessionProvider.findUnique({ where: { slug: "external-link" } }),
    "external-link live provider",
  );
  const proPlan = must(
    await db.membershipPlan.findUnique({ where: { slug: "pro" } }),
    "pro membership plan (run prisma/seed-plans.ts)",
  );
  const skills = await db.skill.findMany({ orderBy: { displayOrder: "asc" } });
  const achievements = await db.achievement.findMany({ orderBy: { createdAt: "asc" } });
  if (skills.length < 3 || achievements.length < 3) {
    throw new Error(
      "[seed-admin] run prisma/seed-learning.ts first (needs >= 3 skills and achievements)",
    );
  }

  // Give the sample course an owner/instructor so admin "my courses" is real.
  if (!course.createdById) {
    await db.course.update({ where: { id: course.id }, data: { createdById: userId } });
  }
  const courseInstructor = await db.courseInstructor.upsert({
    where: { courseId_userId: { courseId: course.id, userId } },
    update: { role: "LEAD", status: "ACTIVE" },
    create: {
      id: sid("course-instructor"),
      courseId: course.id,
      userId,
      role: "LEAD",
      status: "ACTIVE",
      assignedById: userId,
      responsibilities: "Seeded demo lead instructor assignment.",
    },
  });

  // Give the beginner path a real stage so enrollment progress has a target.
  await db.learningPath.update({
    where: { id: pathRow.id },
    data: {
      published: true,
      publishedRevision: pathRow.published
        ? pathRow.publishedRevision
        : pathRow.publishedRevision + 1,
    },
  });
  const stage = await db.learningPathStage.upsert({
    where: { pathId_order: { pathId: pathRow.id, order: 0 } },
    update: {
      title: "Forex foundations",
      description: "Start with the market and a knowledge check.",
    },
    create: {
      id: sid("path-stage-0"),
      pathId: pathRow.id,
      title: "Forex foundations",
      description: "Start with the market and a knowledge check.",
      order: 0,
    },
  });
  await db.learningPathItem.createMany({
    data: [
      {
        id: sid("path-item-0"),
        stageId: stage.id,
        kind: "COURSE",
        courseId: course.id,
        isRequired: true,
        order: 0,
        estimatedMinutes: 120,
      },
      {
        id: sid("path-item-1"),
        stageId: stage.id,
        kind: "QUIZ",
        quizId: quiz.id,
        title: "Pips knowledge check",
        isRequired: true,
        order: 1,
        estimatedMinutes: 10,
      },
    ],
    skipDuplicates: true,
  });

  // --- Profile, preferences, settings --------------------------------------
  await db.profile.upsert({
    where: { userId },
    update: {
      displayName: admin.name ?? "Academy Admin",
      bio: "Platform administrator account with seeded demo activity.",
      timezone: "Africa/Lagos",
      country: "NG",
      experienceLevel: "ADVANCED",
      communityVisible: true,
      activityVisible: true,
    },
    create: {
      id: sid("profile"),
      userId,
      displayName: admin.name ?? "Academy Admin",
      bio: "Platform administrator account with seeded demo activity.",
      username: "academy-admin",
      timezone: "Africa/Lagos",
      country: "NG",
      experienceLevel: "ADVANCED",
      communityVisible: true,
      activityVisible: true,
    },
  });

  await db.userPreference.upsert({
    where: { userId },
    update: {
      theme: "system",
      timezone: "Africa/Lagos",
      dailyStudyGoalMinutes: 45,
      notifyAnnouncements: true,
      notifyCourseUpdates: true,
      notifyCommunity: true,
    },
    create: {
      userId,
      theme: "system",
      timezone: "Africa/Lagos",
      dailyStudyGoalMinutes: 45,
      notifyLearningReminders: true,
      notifyAnnouncements: true,
      notifyCourseUpdates: true,
      notifyCommunity: true,
      notifyEmail: false,
    },
  });

  await db.communitySettings.upsert({
    where: { id: "default" },
    update: { updatedById: userId },
    create: {
      id: "default",
      postingEnabled: true,
      guidelinesMd: "Be respectful. Share analysis, not signals. No financial advice.",
      updatedById: userId,
    },
  });

  // --- Notifications / activity / study / goals -----------------------------
  await db.notification.createMany({
    data: (
      [
        ["WELCOME", "Welcome to Nazbeen Academy", "/dashboard", true],
        ["COURSE_ENROLLMENT", "You enrolled in Forex Foundations", "/dashboard/courses", true],
        ["LESSON_COMPLETION", "Lesson completed: What is forex?", "/dashboard/courses", false],
        ["ANNOUNCEMENT", "New live class scheduled", "/dashboard/live", false],
        ["PAYMENT_SUCCESS", "Pro membership payment received", "/dashboard/billing", true],
        ["COMMUNITY_REPLY", "New reply in Forex Beginners", "/community", false],
        ["SESSION_REMINDER", "Live class starts in 24 hours", "/dashboard/live", false],
      ] as const
    ).map(([type, title, actionUrl, read], index) => ({
      id: sid(`notification-${type}`),
      userId,
      type,
      title,
      message: `Seeded demo notification: ${title.toLowerCase()}.`,
      actionUrl,
      readAt: read ? minutesFrom(now, -30 - index * 5) : null,
      createdAt: minutesFrom(now, -60 - index * 30),
    })),
    skipDuplicates: true,
  });

  await db.studentActivity.createMany({
    data: (
      [
        ["COURSE_ENROLLED", "Enrolled in Forex Foundations", course.id],
        ["LESSON_STARTED", "Started What is the foreign exchange market?", lesson1.id],
        ["LESSON_COMPLETED", "Completed What is the foreign exchange market?", lesson1.id],
        ["STUDY_SESSION_COMPLETED", "Completed a 45 minute study session", course.id],
        ["PROFILE_UPDATED", "Updated the admin profile", null],
        ["PAYMENT_SUCCESS", "Activated the Pro membership", null],
      ] as const
    ).map(([activityType, description, relatedEntityId], index) => ({
      id: sid(`activity-${index}`),
      userId,
      activityType,
      description: `Seeded demo activity: ${description}`,
      relatedEntityId,
      metadata: { seed: true, source: "seed-admin" },
      createdAt: minutesFrom(now, -90 - index * 45),
    })),
    skipDuplicates: true,
  });

  await db.studySession.createMany({
    data: [
      {
        id: sid("study-session-1"),
        userId,
        startedAt: daysAgo(6),
        endedAt: minutesFrom(daysAgo(6), 30),
        durationSeconds: 1800,
        activityType: "STUDY_SESSION_COMPLETED",
        relatedCourseId: course.id,
      },
      {
        id: sid("study-session-2"),
        userId,
        startedAt: daysAgo(3),
        endedAt: minutesFrom(daysAgo(3), 45),
        durationSeconds: 2700,
        activityType: "STUDY_SESSION_COMPLETED",
        relatedCourseId: course.id,
      },
      {
        id: sid("study-session-3"),
        userId,
        startedAt: daysAgo(1),
        endedAt: minutesFrom(daysAgo(1), 40),
        durationSeconds: 2400,
        activityType: "STUDY_SESSION_COMPLETED",
        relatedCourseId: course.id,
      },
    ],
    skipDuplicates: true,
  });

  await db.learningGoal.createMany({
    data: [
      {
        id: sid("goal-course"),
        userId,
        title: "Complete Forex Foundations",
        description: "Finish the starter course and its knowledge checks.",
        targetMinutesPerDay: 30,
        goalType: "COMPLETE_COURSE_BY_DATE",
        refType: "COURSE",
        refId: course.id,
        targetValue: 100,
        currentValue: 25,
        status: "ACTIVE",
        targetDate: daysFromNow(30),
      },
      {
        id: sid("goal-study-days"),
        userId,
        title: "Study 5 days this week",
        description: "Build a repeatable study habit.",
        goalType: "STUDY_DAYS_PER_WEEK",
        targetValue: 5,
        currentValue: 2,
        status: "ACTIVE",
        targetDate: daysFromNow(7),
      },
      {
        id: sid("goal-journal"),
        userId,
        title: "Log 10 journal trades",
        description: "Practise journaling decisions and risk.",
        goalType: "LESSONS_PER_WEEK",
        refType: "JOURNAL",
        targetValue: 10,
        currentValue: 3,
        status: "ACTIVE",
        targetDate: daysFromNow(14),
      },
    ],
    skipDuplicates: true,
  });

  // --- Course progress, quiz, certificate -----------------------------------
  await db.courseEnrollment.upsert({
    where: { userId_courseId: { userId, courseId: course.id } },
    update: {
      status: "ACTIVE",
      progress: 25,
      lastLessonId: lesson2.id,
      lastActivityAt: now,
    },
    create: {
      id: sid("enrollment-forex"),
      userId,
      courseId: course.id,
      status: "ACTIVE",
      progress: 25,
      enrolledAt: daysAgo(7),
      lastLessonId: lesson2.id,
      lastActivityAt: now,
    },
  });

  await db.lessonProgress.createMany({
    data: [
      {
        id: sid("lesson-progress-1"),
        userId,
        lessonId: lesson1.id,
        status: "COMPLETED",
        startedAt: daysAgo(3),
        completedAt: daysAgo(2),
        playbackSeconds: 600,
      },
      {
        id: sid("lesson-progress-2"),
        userId,
        lessonId: lesson2.id,
        status: "STARTED",
        startedAt: daysAgo(1),
        playbackSeconds: 120,
      },
    ],
    skipDuplicates: true,
  });

  const attempt = await db.quizAttempt.upsert({
    where: { id: sid("quiz-attempt-pips") },
    update: { status: "GRADED", scorePercent: 100, passed: true },
    create: {
      id: sid("quiz-attempt-pips"),
      quizId: quiz.id,
      userId,
      status: "GRADED",
      startedAt: daysAgo(1),
      submittedAt: daysAgo(1),
      scorePercent: 100,
      passed: true,
    },
  });
  for (const question of quiz.questions) {
    const correctOptionIds = question.options
      .filter((option) => option.isCorrect)
      .map((option) => option.id);
    await db.quizAnswer.upsert({
      where: { attemptId_questionId: { attemptId: attempt.id, questionId: question.id } },
      update: { isCorrect: true, pointsAwarded: question.points },
      create: {
        id: sid(`quiz-answer-${question.id}`),
        attemptId: attempt.id,
        questionId: question.id,
        selectedOptionIds: question.type === "NUMERICAL" ? undefined : correctOptionIds,
        numericAnswer: question.type === "NUMERICAL" ? (question.numericAnswer ?? 0) : undefined,
        textAnswer:
          question.type === "SHORT_ANSWER"
            ? "Risking too much per trade compounds drawdown and removes the ability to recover."
            : undefined,
        isCorrect: true,
        pointsAwarded: question.points,
      },
    });
  }

  await db.certificate.upsert({
    where: { userId_courseId: { userId, courseId: course.id } },
    update: { courseTitle: course.title, studentName: admin.name ?? admin.email },
    create: {
      id: sid("certificate-forex"),
      userId,
      courseId: course.id,
      verificationId: "ADM-SEED-FOREX-2026",
      courseTitle: course.title,
      studentName: admin.name ?? admin.email,
      finalScore: 100,
      issuedAt: daysAgo(1),
    },
  });

  // --- Skills, XP, achievements, streak, recommendations --------------------
  await db.studentSkill.createMany({
    data: skills.slice(0, 4).map((skill, index) => ({
      id: sid(`student-skill-${skill.id}`),
      userId,
      skillId: skill.id,
      mastery:
        (["LEARNING", "PRACTISING", "DEVELOPING", "DEMONSTRATED"] as const)[index] ?? "LEARNING",
      evidenceSummary: "Seeded demo evidence: lessons and a passed quiz.",
      instructorVerified: index === 0,
    })),
    skipDuplicates: true,
  });

  await db.skillAssessment.createMany({
    data: [
      {
        id: sid("skill-assessment-1"),
        userId,
        skillId: skills[0]!.id,
        evidenceType: "QUIZ_RESULT",
        sourceType: "QUIZ",
        sourceId: quiz.id,
        result: "PASSED",
        notes: "Seeded demo assessment from the pips knowledge check.",
        examinerId: userId,
      },
      {
        id: sid("skill-assessment-2"),
        userId,
        skillId: skills[1]!.id,
        evidenceType: "LESSON_COMPLETION",
        sourceType: "LESSON",
        sourceId: lesson1.id,
        result: "COMPLETED",
        notes: "Seeded demo lesson-completion evidence.",
      },
    ],
    skipDuplicates: true,
  });

  await db.xPTransaction.createMany({
    data: [
      {
        id: sid("xp-lesson"),
        userId,
        eventType: "LESSON_COMPLETED",
        points: 10,
        reason: "Seeded demo: completed a lesson",
        sourceType: "LESSON",
        sourceId: lesson1.id,
        idempotencyKey: "seed-admin:xp:lesson:what-is-forex",
      },
      {
        id: sid("xp-quiz"),
        userId,
        eventType: "QUIZ_PASSED",
        points: 20,
        reason: "Seeded demo: passed the pips knowledge check",
        sourceType: "QUIZ",
        sourceId: quiz.id,
        idempotencyKey: "seed-admin:xp:quiz:pips",
      },
      {
        id: sid("xp-adjustment"),
        userId,
        eventType: "ADMIN_ADJUSTMENT",
        points: 25,
        reason: "Seeded demo: admin account setup bonus",
        sourceType: "ADMIN",
        sourceId: userId,
        idempotencyKey: "seed-admin:xp:setup-bonus",
        adminAdjustmentById: userId,
      },
    ],
    skipDuplicates: true,
  });

  await db.studentAchievement.createMany({
    data: achievements.slice(0, 3).map((achievement) => ({
      id: sid(`student-achievement-${achievement.id}`),
      userId,
      achievementId: achievement.id,
      earnedAt: daysAgo(2),
      progressSnapshot: { seed: true, source: "seed-admin" },
    })),
    skipDuplicates: true,
  });

  await db.studentStreak.upsert({
    where: { userId },
    update: {
      currentStreak: 3,
      longestStreak: 7,
      lastQualifyingDay: now.toISOString().slice(0, 10),
    },
    create: {
      id: sid("student-streak"),
      userId,
      timezone: "Africa/Lagos",
      currentStreak: 3,
      longestStreak: 7,
      lastQualifyingDay: now.toISOString().slice(0, 10),
    },
  });

  await db.learningRecommendation.createMany({
    data: [
      {
        id: sid("recommendation-1"),
        userId,
        kind: "CONTINUE_PATH",
        reason: "You are 25% through Forex Foundations; the next lesson is queued.",
        refType: "LESSON",
        refId: lesson2.id,
        refTitle: lesson2.title,
        priority: 10,
        status: "OPEN",
      },
      {
        id: sid("recommendation-2"),
        userId,
        kind: "SKILL_PRACTICE",
        reason: "Practise position sizing with the saved calculator preset.",
        refType: "CALCULATOR",
        refId: "position-size",
        refTitle: "Position size calculator",
        priority: 40,
        status: "OPEN",
      },
    ],
    skipDuplicates: true,
  });

  await db.learningPathEnrollment.upsert({
    where: { userId_pathId: { userId, pathId: pathRow.id } },
    update: { status: "ACTIVE" },
    create: {
      id: sid("path-enrollment"),
      userId,
      pathId: pathRow.id,
      via: "SELF",
      status: "ACTIVE",
      enrolledAt: daysAgo(7),
    },
  });

  // --- Trading journal ------------------------------------------------------
  const account = await db.tradingAccount.upsert({
    where: { id: sid("trading-account") },
    update: { name: "Admin Demo Practice Account", archived: false },
    create: {
      id: sid("trading-account"),
      userId,
      name: "Admin Demo Practice Account",
      brokerName: null,
      accountType: "DEMO",
      baseCurrency: "USD",
      initialBalance: 1_000_000n,
      startingDate: daysAgo(120),
      notes: "Seeded demo practice account. No live broker is connected.",
    },
  });

  const strategy = await db.tradingStrategy.upsert({
    where: { id: sid("trading-strategy") },
    update: { name: "London breakout (demo)" },
    create: {
      id: sid("trading-strategy"),
      userId,
      name: "London breakout (demo)",
      description: "Seeded demo strategy: trade the London open break of the Asian range.",
      approach: "Breakout with structure confirmation",
      instruments: ["EUR/USD", "GBP/USD"],
      sessions: ["London"],
      timeframes: ["15m", "1h", "4h"],
      riskRules: "Risk at most 1% per trade. No more than three trades per day.",
      entryCriteria: "Break and retest of the Asian range with a higher-timeframe bias.",
      exitCriteria: "Stop below structure; take profit at the next liquidity pool.",
    },
  });

  const setup = await db.tradingSetup.upsert({
    where: { id: sid("trading-setup") },
    update: { name: "Asian range sweep", strategyId: strategy.id },
    create: {
      id: sid("trading-setup"),
      userId,
      strategyId: strategy.id,
      name: "Asian range sweep",
      description: "Sweep of the Asian range high/low followed by a displacement back inside.",
    },
  });

  await db.journalTrade.createMany({
    data: [
      {
        id: sid("trade-1"),
        userId,
        accountId: account.id,
        symbol: "EUR/USD",
        instrumentCategory: "FX_MAJOR",
        direction: "BUY",
        status: "CLOSED",
        strategyId: strategy.id,
        setupId: setup.id,
        tags: ["london", "breakout", "demo"],
        entryPrice: dec("1.0850"),
        exitPrice: dec("1.0883"),
        stopLossPrice: dec("1.0830"),
        takeProfitPrice: dec("1.0900"),
        lotSize: dec("0.1"),
        contractSize: dec("100000"),
        pipSize: dec("0.0001"),
        positionUnits: 10_000n,
        accountCurrency: "USD",
        plannedRiskMinor: 2_000n,
        plannedRiskPercent: dec("0.2"),
        grossPnlMinor: 3_300n,
        commissionMinor: 0n,
        swapMinor: 0n,
        feesMinor: 0n,
        netPnlMinor: 3_300n,
        pnlMethod: "MANUAL_ENTRY",
        conversionRate: dec("1"),
        rMultiple: dec("1.65"),
        openAt: daysAgo(4),
        closeAt: daysAgo(4),
        entryTimeframe: "15m",
        higherTimeframe: "4h",
        session: "London",
        entryReasoning: "Asian range swept and price displaced back above the range high.",
        exitReasoning: "Target hit at the next liquidity pool.",
        managementNotes: "Moved stop to break-even after 1R.",
        emotionsBefore: "Calm",
        emotionsDuring: "Patient",
        emotionsAfter: "Satisfied with the process",
        disciplineRating: 5,
        lessonsLearned: "Waiting for the retest improved the entry.",
      },
      {
        id: sid("trade-2"),
        userId,
        accountId: account.id,
        symbol: "GBP/USD",
        instrumentCategory: "FX_MAJOR",
        direction: "SELL",
        status: "CLOSED",
        strategyId: strategy.id,
        setupId: setup.id,
        tags: ["london", "failed-breakout", "demo"],
        entryPrice: dec("1.2650"),
        exitPrice: dec("1.2680"),
        stopLossPrice: dec("1.2680"),
        takeProfitPrice: dec("1.2590"),
        lotSize: dec("0.1"),
        contractSize: dec("100000"),
        pipSize: dec("0.0001"),
        positionUnits: 10_000n,
        accountCurrency: "USD",
        plannedRiskMinor: 3_000n,
        plannedRiskPercent: dec("0.3"),
        grossPnlMinor: -3_000n,
        commissionMinor: 0n,
        swapMinor: 0n,
        feesMinor: 0n,
        netPnlMinor: -3_000n,
        pnlMethod: "MANUAL_ENTRY",
        conversionRate: dec("1"),
        rMultiple: dec("-1"),
        openAt: daysAgo(2),
        closeAt: daysAgo(2),
        entryTimeframe: "15m",
        higherTimeframe: "1h",
        session: "London",
        entryReasoning: "Faded the range high after a wick.",
        exitReasoning: "Stop loss hit as price accepted above the range.",
        managementNotes: "Should have waited for a displacement candle.",
        emotionsBefore: "Eager",
        emotionsDuring: "Anxious",
        emotionsAfter: "Frustrated",
        disciplineRating: 2,
        lessonsLearned: "Do not fade a range without bearish displacement.",
      },
      {
        id: sid("trade-3"),
        userId,
        accountId: account.id,
        symbol: "USD/JPY",
        instrumentCategory: "JPY_QUOTE",
        direction: "BUY",
        status: "OPEN",
        strategyId: strategy.id,
        setupId: setup.id,
        tags: ["open", "demo"],
        entryPrice: dec("149.50"),
        stopLossPrice: dec("149.20"),
        takeProfitPrice: dec("150.10"),
        lotSize: dec("0.1"),
        contractSize: dec("100000"),
        pipSize: dec("0.01"),
        positionUnits: 10_000n,
        accountCurrency: "USD",
        plannedRiskMinor: 2_000n,
        plannedRiskPercent: dec("0.2"),
        pnlMethod: "MANUAL_ENTRY",
        conversionRate: dec("1"),
        openAt: daysAgo(1),
        entryTimeframe: "1h",
        higherTimeframe: "4h",
        session: "London",
        entryReasoning: "Higher-timeframe bullish structure with a retest of support.",
        emotionsBefore: "Neutral",
        emotionsDuring: "Patient",
        disciplineRating: 4,
        lessonsLearned: "Let the setup come to the level.",
      },
    ],
    skipDuplicates: true,
  });

  await db.tradingMistake.createMany({
    data: [
      { id: sid("mistake-1"), userId, label: "Moved stop loss" },
      { id: sid("mistake-2"), userId, label: "FOMO entry" },
    ],
    skipDuplicates: true,
  });

  await db.tradeMistakeLog.createMany({
    data: [
      {
        id: sid("trade-mistake-log-1"),
        tradeId: sid("trade-2"),
        userId,
        label: "Moved stop loss",
      },
    ],
    skipDuplicates: true,
  });

  await db.tradingRule.createMany({
    data: [
      {
        id: sid("rule-risk"),
        userId,
        ruleType: "MAX_RISK_PER_TRADE",
        value: "1%",
      },
      { id: sid("rule-trades"), userId, ruleType: "MAX_TRADES_PER_DAY", value: "3" },
      {
        id: sid("rule-sessions"),
        userId,
        ruleType: "PREFERRED_SESSIONS",
        value: "London, New York",
      },
      {
        id: sid("rule-rr"),
        userId,
        ruleType: "MIN_RISK_REWARD",
        value: "1:2",
      },
    ],
    skipDuplicates: true,
  });

  await db.tradeReview.createMany({
    data: [
      {
        id: sid("trade-review-weekly"),
        userId,
        accountId: account.id,
        periodType: "WEEKLY",
        periodStart: daysAgo(7),
        periodEnd: now,
        tradesReviewed: 2,
        bestDecisions: "Waited for the London retest on EUR/USD and let the winner run to target.",
        poorDecisions: "Faded GBP/USD without confirmation and moved the stop.",
        repeatedMistakes: "Acting before displacement confirms the setup.",
        lessonsLearned: "Confirmation-first entries produce better R multiples.",
        strategyObservations: "The breakout works best after a clear Asian range sweep.",
        improvementGoals: "Take only confirmed entries next week.",
      },
    ],
    skipDuplicates: true,
  });

  await db.savedCalculatorPreset.createMany({
    data: [
      {
        id: sid("calculator-preset"),
        userId,
        name: "EUR/USD 1% risk",
        calculatorType: "position-size",
        settings: {
          accountBalance: 10_000,
          riskPercent: 1,
          stopPips: 20,
          pipValue: 1,
          currency: "USD",
        },
      },
    ],
    skipDuplicates: true,
  });

  // Real screenshot bytes: object storage when configured, else local disk.
  const screenshotKey = `${YEAR}/${sid("trade-screenshot-eurusd")}.png`;
  let screenshotStored = false;
  try {
    await storeScreenshot(screenshotKey, buildChartPng());
    screenshotStored = true;
  } catch (error) {
    console.warn(
      `[seed-admin] screenshot upload skipped: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (screenshotStored) {
    await db.tradeScreenshot.upsert({
      where: { storageKey: screenshotKey },
      update: { originalName: "admin-demo-eurusd-chart.png" },
      create: {
        id: sid("trade-screenshot-eurusd"),
        tradeId: sid("trade-1"),
        userId,
        kind: "CHART",
        storageKey: screenshotKey,
        mimeType: "image/png",
        sizeBytes: buildChartPng().byteLength,
        originalName: "admin-demo-eurusd-chart.png",
      },
    });
  }

  await db.journalPreferences.upsert({
    where: { userId },
    update: {
      timezone: "Africa/Lagos",
      defaultAccountId: account.id,
      defaultRiskPercent: dec("1"),
      defaultSession: "London",
      defaultEntryTimeframe: "15m",
    },
    create: {
      userId,
      timezone: "Africa/Lagos",
      defaultAccountId: account.id,
      defaultRiskPercent: dec("1"),
      defaultSession: "London",
      defaultEntryTimeframe: "15m",
    },
  });

  // --- AI journal -----------------------------------------------------------
  const conversation = await db.aIJournalConversation.upsert({
    where: { id: sid("ai-journal-conversation") },
    update: { title: "Review my London breakout trades" },
    create: {
      id: sid("ai-journal-conversation"),
      userId,
      title: "Review my London breakout trades",
    },
  });
  const aiMessages = [
    {
      id: sid("ai-journal-message-1"),
      conversationId: conversation.id,
      userId,
      role: "USER" as const,
      content: "Review my last two London trades. I want to understand why the second one lost.",
      provider: "seed",
      model: "seed-demo",
      inputTokens: 42,
      outputTokens: 0,
      latencyMs: 0,
      createdAt: daysAgo(1),
    },
    {
      id: sid("ai-journal-message-2"),
      conversationId: conversation.id,
      userId,
      role: "ASSISTANT" as const,
      content:
        "The first trade followed a swept Asian range and a displacement back inside; the second faded a range high without confirmation. The repeatable fix is a confirmation checklist before entry.",
      provider: "seed",
      model: "seed-demo",
      inputTokens: 0,
      outputTokens: 64,
      latencyMs: 0,
      createdAt: daysAgo(1),
    },
  ];
  await db.aIJournalMessage.createMany({ data: aiMessages, skipDuplicates: true });

  await db.aIJournalInsight.createMany({
    data: [
      {
        id: sid("ai-journal-insight"),
        userId,
        kind: "risk",
        title: "Unconfirmed range fades cost the most",
        description:
          "The losing trade faded a range high before displacement. Waiting for confirmation would have avoided a 1R loss.",
        evidence: { tradeIds: [sid("trade-1"), sid("trade-2")], seed: true },
        narrative: "Seeded demo insight based on the two closed journal trades.",
        provider: "seed",
        model: "seed-demo",
        periodStart: daysAgo(7),
        periodEnd: now,
        evidenceStrength: "PRELIMINARY",
        status: "NEW",
      },
    ],
    skipDuplicates: true,
  });

  await db.aIJournalReview.createMany({
    data: [
      {
        id: sid("ai-journal-review"),
        userId,
        periodType: "WEEKLY",
        periodStart: daysAgo(7),
        periodEnd: now,
        journalData: { trades: 2, wins: 1, losses: 1, seed: true },
        aiSections: {
          summary: "Two London trades: one confirmed breakout win, one unconfirmed fade loss.",
          strengths: ["Waited for the EUR/USD retest", "Kept risk under 0.5%"],
          improvements: ["Use a confirmation checklist", "Never move a stop"],
        },
        provider: "seed",
        model: "seed-demo",
        inputTokens: 120,
        outputTokens: 180,
      },
    ],
    skipDuplicates: true,
  });

  await db.aIJournalGoal.createMany({
    data: [
      {
        id: sid("ai-journal-goal"),
        userId,
        title: "Take only confirmed entries",
        description: "Build a confirmation-first habit for the London session.",
        evidence: { seed: true, source: "seed-admin" },
        startDate: daysAgo(1),
        targetDate: daysFromNow(30),
        objective: "Complete 10 confirmed London entries.",
        completionCriteria: "Ten journal trades tagged 'confirmed' with discipline >= 4.",
        status: "ACTIVE",
        progressNotes: "Seeded demo goal for the admin dashboard.",
      },
    ],
    skipDuplicates: true,
  });

  await db.aIJournalFeedback.upsert({
    where: { userId_messageId: { userId, messageId: aiMessages[1]!.id } },
    update: { rating: "UP" },
    create: {
      id: sid("ai-journal-feedback"),
      messageId: aiMessages[1]!.id,
      userId,
      rating: "UP",
      comment: "Seeded demo feedback: the review matched my journal.",
    },
  });

  await db.aIUsageRecord.createMany({
    data: [
      {
        id: sid("ai-usage-1"),
        userId,
        provider: "seed",
        model: "seed-demo",
        inputTokens: 42,
        outputTokens: 64,
        status: "ok",
        kind: "journal_chat",
        createdAt: daysAgo(1),
      },
    ],
    skipDuplicates: true,
  });

  // --- AI tutor -------------------------------------------------------------
  await db.tutorPreference.upsert({
    where: { userId },
    update: { level: "BEGINNER", answerStyle: "CONCISE", language: "EN" },
    create: {
      userId,
      level: "BEGINNER",
      answerStyle: "CONCISE",
      language: "EN",
    },
  });

  const tutorConversation = await db.tutorConversation.upsert({
    where: { id: sid("tutor-conversation") },
    update: { title: "How do pips and lot sizes work?" },
    create: {
      id: sid("tutor-conversation"),
      userId,
      title: "How do pips and lot sizes work?",
      mode: "DETAILED",
      level: "BEGINNER",
      language: "EN",
      courseId: course.id,
      lessonId: lesson1.id,
    },
  });
  const tutorMessages = [
    {
      id: sid("tutor-message-1"),
      conversationId: tutorConversation.id,
      userId,
      role: "USER" as const,
      kind: "CHAT" as const,
      content: "Can you explain pips and lot sizes with a simple example?",
      provider: "seed",
      model: "seed-demo",
      inputTokens: 18,
      outputTokens: 0,
      latencyMs: 0,
      createdAt: daysAgo(2),
    },
    {
      id: sid("tutor-message-2"),
      conversationId: tutorConversation.id,
      userId,
      role: "ASSISTANT" as const,
      kind: "CHAT" as const,
      content:
        "A pip is the fourth decimal place for most pairs. A standard lot (100,000 units) makes one pip worth about $10 on EUR/USD; a mini lot is $1 and a micro lot is $0.10.",
      provider: "seed",
      model: "seed-demo",
      inputTokens: 0,
      outputTokens: 42,
      latencyMs: 0,
      citations: [{ title: "What is a pip?", lessonId: lesson1.id }],
      createdAt: daysAgo(2),
    },
  ];
  await db.tutorMessage.createMany({ data: tutorMessages, skipDuplicates: true });

  await db.tutorFeedback.upsert({
    where: { userId_messageId: { userId, messageId: tutorMessages[1]!.id } },
    update: { rating: "UP" },
    create: {
      id: sid("tutor-feedback"),
      messageId: tutorMessages[1]!.id,
      userId,
      rating: "UP",
      comment: "Seeded demo feedback: the lot-size example was clear.",
    },
  });

  const flashcards = [
    {
      id: sid("tutor-flashcard-1"),
      userId,
      question: "How much is one pip worth on a standard lot of EUR/USD?",
      answer: "About $10.",
      example: "100,000 units × 0.0001 = $10 per pip.",
      topicSlug: "forex-fundamentals",
      difficulty: "BEGINNER" as const,
      sourceType: "TOPIC" as const,
      sourceRef: { lessonId: lesson1.id },
    },
    {
      id: sid("tutor-flashcard-2"),
      userId,
      question: "What is the difference between a mini and a micro lot?",
      answer: "A mini lot is 10,000 units; a micro lot is 1,000 units.",
      example: "Mini pip value is about $1; micro pip value is about $0.10.",
      topicSlug: "forex-fundamentals",
      difficulty: "BEGINNER" as const,
      sourceType: "MANUAL" as const,
    },
  ];
  await db.tutorFlashcard.createMany({ data: flashcards, skipDuplicates: true });

  await db.flashcardProgress.createMany({
    data: flashcards.map((card, index) => ({
      id: sid(`flashcard-progress-${index}`),
      cardId: card.id,
      userId,
      box: index + 1,
      dueAt: daysFromNow(index + 1),
      lastReviewedAt: daysAgo(1),
      reviewCount: index + 1,
      correctCount: index + 1,
      status: "REVIEWING" as const,
    })),
    skipDuplicates: true,
  });

  const practiceQuiz = await db.tutorPracticeQuiz.upsert({
    where: { id: sid("tutor-practice-quiz") },
    update: { title: "Pips and lots practice" },
    create: {
      id: sid("tutor-practice-quiz"),
      userId,
      title: "Pips and lots practice",
      topicSlug: "forex-fundamentals",
      courseId: course.id,
      lessonId: lesson1.id,
      difficulty: "BEGINNER",
      status: "READY",
    },
  });
  await db.tutorPracticeQuestion.createMany({
    data: [
      {
        id: sid("tutor-practice-question-1"),
        quizId: practiceQuiz.id,
        ordinal: 0,
        type: "SINGLE_CHOICE",
        prompt: "On a micro lot of EUR/USD, one pip is worth about:",
        options: ["$0.10", "$1.00", "$10.00", "$100.00"],
        correctAnswer: { index: 0, value: "$0.10" },
        explanation: "A micro lot is 1,000 units, so a 0.0001 move is about $0.10.",
        points: 1,
      },
      {
        id: sid("tutor-practice-question-2"),
        quizId: practiceQuiz.id,
        ordinal: 1,
        type: "TRUE_FALSE",
        prompt: "A standard lot is 100,000 units of the base currency.",
        options: ["True", "False"],
        correctAnswer: { index: 0, value: "True" },
        explanation: "One standard lot is 100,000 units of the base currency.",
        points: 1,
      },
    ],
    skipDuplicates: true,
  });
  await db.tutorPracticeAttempt.createMany({
    data: [
      {
        id: sid("tutor-practice-attempt"),
        quizId: practiceQuiz.id,
        userId,
        answers: [
          { questionId: sid("tutor-practice-question-1"), selected: 0 },
          { questionId: sid("tutor-practice-question-2"), selected: 0 },
        ],
        scorePercent: 100,
        perQuestion: [
          { questionId: sid("tutor-practice-question-1"), correct: true },
          { questionId: sid("tutor-practice-question-2"), correct: true },
        ],
        createdAt: daysAgo(1),
      },
    ],
    skipDuplicates: true,
  });

  await db.tutorRecommendation.createMany({
    data: [
      {
        id: sid("tutor-recommendation"),
        userId,
        kind: "REVIEW_TOPIC",
        title: "Review pip value by lot size",
        description: "Spend ten minutes on pip value before sizing another position.",
        evidence: { seed: true, source: "seed-admin" },
        targetRef: { courseId: course.id, lessonId: lesson1.id },
        status: "OPEN",
      },
    ],
    skipDuplicates: true,
  });

  await db.tutorTopic.upsert({
    where: { slug: "admin-seed-reading-a-quote" },
    update: { title: "Reading a forex quote" },
    create: {
      id: sid("tutor-topic"),
      slug: "admin-seed-reading-a-quote",
      title: "Reading a forex quote",
      category: "FOREX_FOUNDATIONS",
      description: "Base currency, quote currency, bid and ask in a live quote.",
      difficulty: "BEGINNER",
      objectives: ["Identify base and quote currencies", "Explain bid vs ask"],
      relatedTopicSlugs: [],
      lessonLinks: [{ courseId: course.id, lessonId: lesson1.id }],
      contentMd:
        "EUR/USD = 1.0850 means one euro buys 1.0850 US dollars. The first currency is the base.",
    },
  });

  // --- Community ------------------------------------------------------------
  const thread1 = await db.discussionThread.upsert({
    where: { id: sid("thread-position-sizing") },
    update: { replyCount: 1, lastPostAt: daysAgo(1) },
    create: {
      id: sid("thread-position-sizing"),
      spaceId: beginnerSpace.id,
      authorId: userId,
      title: "How do you size a position when the stop is in pips?",
      type: "QUESTION",
      bodyMd:
        "I use a 1% risk rule and a fixed pip stop. Do you size from the account balance or from the planned risk first?",
      bodyHtml:
        "<p>I use a 1% risk rule and a fixed pip stop. Do you size from the account balance or from the planned risk first?</p>",
      bodyPlain:
        "I use a 1% risk rule and a fixed pip stop. Do you size from the account balance or from the planned risk first?",
      tags: ["risk", "position-sizing", "demo"],
      replyCount: 1,
      lastPostAt: daysAgo(1),
      createdAt: daysAgo(3),
    },
  });

  await db.discussionThread.upsert({
    where: { id: sid("thread-announcement") },
    update: { pinned: true },
    create: {
      id: sid("thread-announcement"),
      spaceId: announcementsSpace.id,
      authorId: userId,
      title: "Welcome to the admin demo workspace",
      type: "ANNOUNCEMENT",
      bodyMd:
        "This thread is seeded demo content for the admin account. Real announcements replace it.",
      bodyHtml:
        "<p>This thread is seeded demo content for the admin account. Real announcements replace it.</p>",
      bodyPlain:
        "This thread is seeded demo content for the admin account. Real announcements replace it.",
      tags: ["announcement", "demo"],
      pinned: true,
      createdAt: daysAgo(7),
    },
  });

  const post1 = await db.discussionPost.upsert({
    where: { id: sid("post-position-sizing") },
    update: {},
    create: {
      id: sid("post-position-sizing"),
      threadId: thread1.id,
      authorId: userId,
      depth: 0,
      bodyMd:
        "Size from the planned risk first, then convert that risk into lots using the stop distance.",
      bodyHtml:
        "<p>Size from the planned risk first, then convert that risk into lots using the stop distance.</p>",
      bodyPlain:
        "Size from the planned risk first, then convert that risk into lots using the stop distance.",
      createdAt: daysAgo(1),
    },
  });

  await db.discussionReaction.createMany({
    data: [
      {
        id: sid("reaction-thread"),
        userId,
        targetType: "THREAD",
        targetId: thread1.id,
        threadId: thread1.id,
        reaction: "HELPFUL",
      },
      {
        id: sid("reaction-post"),
        userId,
        targetType: "POST",
        targetId: post1.id,
        postId: post1.id,
        reaction: "INSIGHTFUL",
      },
    ],
    skipDuplicates: true,
  });

  await db.discussionBookmark.createMany({
    data: [
      {
        id: sid("bookmark-announcement"),
        userId,
        threadId: sid("thread-announcement"),
      },
    ],
    skipDuplicates: true,
  });

  await db.spaceFollow.createMany({
    data: [
      { id: sid("space-follow-beginners"), userId, spaceId: beginnerSpace.id },
      { id: sid("space-follow-announcements"), userId, spaceId: announcementsSpace.id },
    ],
    skipDuplicates: true,
  });

  await db.discussionFollow.createMany({
    data: [{ id: sid("discussion-follow"), userId, threadId: thread1.id }],
    skipDuplicates: true,
  });

  await db.discussionMention.createMany({
    data: [
      {
        id: sid("discussion-mention"),
        postId: post1.id,
        mentionedUserId: student.id,
        createdById: userId,
      },
    ],
    skipDuplicates: true,
  });

  await db.communityReport.createMany({
    data: [
      {
        id: sid("community-report"),
        reporterId: userId,
        targetType: "THREAD",
        targetId: thread1.id,
        threadId: thread1.id,
        reason: "OTHER",
        details: "Seeded demo report used to populate the admin moderation queue.",
        status: "DISMISSED",
        reviewedById: userId,
        reviewedAt: daysAgo(1),
        resolutionNote: "Demo report: no action needed.",
      },
    ],
    skipDuplicates: true,
  });

  await db.moderationAction.createMany({
    data: [
      {
        id: sid("moderation-action"),
        moderatorId: userId,
        action: "PIN_THREAD",
        targetType: "THREAD",
        threadId: sid("thread-announcement"),
        reason: "Seeded demo moderation action.",
        metadata: { seed: true },
      },
    ],
    skipDuplicates: true,
  });

  if (student.id !== userId) {
    await db.communityBlock.upsert({
      where: { blockerId_blockedId: { blockerId: userId, blockedId: student.id } },
      update: {},
      create: {
        id: sid("community-block-demo-student"),
        blockerId: userId,
        blockedId: student.id,
      },
    });
  }

  // --- Live sessions --------------------------------------------------------
  const upcomingSession = await db.liveSession.upsert({
    where: { slug: "admin-seed-market-basics-live" },
    update: { status: "SCHEDULED" },
    create: {
      id: sid("live-session-upcoming"),
      slug: "admin-seed-market-basics-live",
      title: "Demo live class: reading market structure",
      summary: "A seeded demo live class for the admin dashboard.",
      descriptionMd:
        "Walk through higher highs, higher lows and a simple structure checklist. Seeded demo content.",
      descriptionHtml:
        "<p>Walk through higher highs, higher lows and a simple structure checklist. Seeded demo content.</p>",
      descriptionPlain:
        "Walk through higher highs, higher lows and a simple structure checklist. Seeded demo content.",
      type: "LIVE_CLASS",
      categoryId: liveCategory.id,
      status: "SCHEDULED",
      startsAt: daysFromNow(5),
      endsAt: minutesFrom(daysFromNow(5), 60),
      timezone: "Africa/Lagos",
      capacity: 50,
      registrationCount: 1,
      waitlistEnabled: false,
      registrationDeadline: daysFromNow(4),
      visibility: "MEMBERS",
      featured: false,
      providerId: liveProvider.id,
      meetingUrl: null,
      meetingInstructions:
        "Seeded demo session. The real meeting link is added from Admin → Live before it starts.",
      courseId: course.id,
      lessonId: lesson1.id,
      createdById: userId,
    },
  });

  const pastSession = await db.liveSession.upsert({
    where: { slug: "admin-seed-market-basics-replay" },
    update: { status: "COMPLETED" },
    create: {
      id: sid("live-session-past"),
      slug: "admin-seed-market-basics-replay",
      title: "Demo live class replay: pips and lot sizes",
      summary: "A completed seeded demo live class with attendance recorded.",
      descriptionMd: "A short demo class covering pip value by lot size. Seeded demo content.",
      descriptionHtml:
        "<p>A short demo class covering pip value by lot size. Seeded demo content.</p>",
      descriptionPlain: "A short demo class covering pip value by lot size. Seeded demo content.",
      type: "LIVE_CLASS",
      categoryId: liveCategory.id,
      status: "COMPLETED",
      startsAt: daysAgo(10),
      endsAt: minutesFrom(daysAgo(10), 60),
      timezone: "Africa/Lagos",
      capacity: 50,
      registrationCount: 1,
      visibility: "MEMBERS",
      providerId: liveProvider.id,
      meetingUrl: null,
      courseId: course.id,
      lessonId: lesson1.id,
      createdById: userId,
    },
  });

  await db.liveSessionInstructor.upsert({
    where: { sessionId_userId: { sessionId: upcomingSession.id, userId } },
    update: { role: "LEAD" },
    create: {
      id: sid("live-instructor-upcoming"),
      sessionId: upcomingSession.id,
      userId,
      role: "LEAD",
    },
  });

  const registration = await db.liveSessionRegistration.upsert({
    where: { sessionId_userId: { sessionId: upcomingSession.id, userId } },
    update: { status: "REGISTERED" },
    create: {
      id: sid("live-registration-upcoming"),
      sessionId: upcomingSession.id,
      userId,
      status: "REGISTERED",
      registeredAt: daysAgo(1),
    },
  });

  await db.liveSessionAttendance.upsert({
    where: { sessionId_userId: { sessionId: pastSession.id, userId } },
    update: { status: "ATTENDED" },
    create: {
      id: sid("live-attendance-past"),
      sessionId: pastSession.id,
      userId,
      status: "ATTENDED",
      method: "MANUAL_ADMIN",
      joinAt: daysAgo(10),
      leaveAt: minutesFrom(daysAgo(10), 58),
      durationMinutes: 58,
      recordedById: userId,
    },
  });

  await db.liveSessionResource.createMany({
    data: [
      {
        id: sid("live-resource-1"),
        sessionId: upcomingSession.id,
        title: "Market structure checklist (external reference)",
        kind: "EXTERNAL_LINK",
        externalUrl: "https://www.investopedia.com/articles/forex/11/why-trade-forex.asp",
        uploadedById: userId,
      },
    ],
    skipDuplicates: true,
  });

  await db.liveSessionRecording.upsert({
    where: { sessionId: pastSession.id },
    update: { status: "NOT_AVAILABLE" },
    create: {
      id: sid("live-recording-past"),
      sessionId: pastSession.id,
      title: "Replay not recorded for this demo session",
      description: "Seeded demo metadata: no replay file exists.",
      status: "NOT_AVAILABLE",
      accessLevel: "SESSION_ACCESS",
      publishedById: userId,
    },
  });

  await db.liveSessionReminder.upsert({
    where: {
      sessionId_userId_kind: {
        sessionId: upcomingSession.id,
        userId,
        kind: "REMINDER_24H",
      },
    },
    update: { status: "PENDING" },
    create: {
      id: sid("live-reminder-24h"),
      sessionId: upcomingSession.id,
      registrationId: registration.id,
      userId,
      kind: "REMINDER_24H",
      scheduledFor: minutesFrom(upcomingSession.startsAt, -24 * 60),
      status: "PENDING",
    },
  });

  await db.liveSessionFeedback.upsert({
    where: { sessionId_userId: { sessionId: pastSession.id, userId } },
    update: { overall: 5 },
    create: {
      id: sid("live-feedback-past"),
      sessionId: pastSession.id,
      userId,
      overall: 5,
      clarity: 5,
      instructorRating: 5,
      suggestion: "Seeded demo feedback: more worked examples next time.",
    },
  });

  await db.liveSessionAuditLog.createMany({
    data: [
      {
        id: sid("live-audit-log"),
        sessionId: upcomingSession.id,
        actorId: userId,
        actorEmail: admin.email,
        action: "session.published",
        targetType: "LIVE_SESSION",
        targetId: upcomingSession.id,
        metadata: { seed: true },
      },
    ],
    skipDuplicates: true,
  });

  // --- Billing & entitlements ----------------------------------------------
  const subscription = await db.subscription.upsert({
    where: { id: sid("subscription-pro") },
    update: { status: "ACTIVE" },
    create: {
      id: sid("subscription-pro"),
      userId,
      planId: proPlan.id,
      status: "ACTIVE",
      interval: "MONTHLY",
      amountMinor: 1_500_000,
      currency: "NGN",
      provider: "PAYSTACK",
      startedAt: daysAgo(10),
      currentPeriodStart: daysAgo(10),
      currentPeriodEnd: daysFromNow(20),
      nextBillingDate: daysFromNow(20),
      paidThrough: daysFromNow(20),
    },
  });

  const paymentSuccess = await db.payment.upsert({
    where: { reference: "ADMIN-SEED-PAYMENT-001" },
    update: { status: "SUCCESS" },
    create: {
      id: sid("payment-success"),
      userId,
      planId: proPlan.id,
      subscriptionId: subscription.id,
      provider: "PAYSTACK",
      reference: "ADMIN-SEED-PAYMENT-001",
      providerTransactionId: null,
      status: "SUCCESS",
      amountMinor: 1_500_000,
      currency: "NGN",
      amountPaidMinor: 1_500_000,
      channel: "card",
      gatewayResponse: "Seeded demo payment — no provider transaction exists.",
      paidAt: daysAgo(10),
      verifiedAt: daysAgo(10),
      metadata: { seed: true, source: "seed-admin" },
    },
  });

  const paymentRefunded = await db.payment.upsert({
    where: { reference: "ADMIN-SEED-PAYMENT-002" },
    update: { status: "REFUNDED" },
    create: {
      id: sid("payment-refunded"),
      userId,
      planId: proPlan.id,
      provider: "PAYSTACK",
      reference: "ADMIN-SEED-PAYMENT-002",
      status: "REFUNDED",
      amountMinor: 1_500_000,
      currency: "NGN",
      amountPaidMinor: 1_500_000,
      refundedMinor: 1_500_000,
      channel: "card",
      gatewayResponse: "Seeded demo payment — no provider transaction exists.",
      paidAt: daysAgo(60),
      verifiedAt: daysAgo(60),
      metadata: { seed: true, source: "seed-admin" },
    },
  });

  await db.refund.upsert({
    where: { id: sid("refund-demo") },
    update: { status: "PROCESSED" },
    create: {
      id: sid("refund-demo"),
      paymentId: paymentRefunded.id,
      providerRefundId: null,
      amountMinor: 1_500_000,
      currency: "NGN",
      status: "PROCESSED",
      reason: "Seeded demo refund history for the admin account.",
      requestedById: userId,
      processedAt: daysAgo(59),
    },
  });

  await db.entitlement.createMany({
    data: [
      {
        id: sid("entitlement-premium"),
        userId,
        feature: "COURSE_PREMIUM_ACCESS",
        source: "SUBSCRIPTION",
        status: "ACTIVE",
        startsAt: daysAgo(10),
        expiresAt: daysFromNow(20),
        subscriptionId: subscription.id,
        paymentId: paymentSuccess.id,
      },
      {
        id: sid("entitlement-journal"),
        userId,
        feature: "JOURNAL_ANALYTICS",
        source: "SUBSCRIPTION",
        status: "ACTIVE",
        startsAt: daysAgo(10),
        expiresAt: daysFromNow(20),
        subscriptionId: subscription.id,
      },
    ],
    skipDuplicates: true,
  });

  await db.webhookEvent.createMany({
    data: [
      {
        id: sid("webhook-event"),
        provider: "PAYSTACK",
        eventType: "charge.success",
        reference: "ADMIN-SEED-PAYMENT-001",
        payloadHash: sha256("seed-admin:charge.success:ADMIN-SEED-PAYMENT-001"),
        signatureValid: true,
        status: "PROCESSED",
        attempts: 1,
        payload: { seed: true, reference: "ADMIN-SEED-PAYMENT-001" },
        processedAt: daysAgo(10),
      },
    ],
    skipDuplicates: true,
  });

  // --- Instructor & mentorship ---------------------------------------------
  await db.instructorProfile.upsert({
    where: { userId },
    update: {
      headline: "Academy administrator and demo instructor",
      biography: "Seeded demo instructor profile for the admin account.",
      expertise: ["Forex fundamentals", "Risk management"],
      teachingSubjects: ["Forex Foundations"],
      qualifications: ["Seeded demo profile"],
      certifications: [],
      visibility: "LINK_ONLY",
      status: "PUBLISHED",
      verified: true,
      verifiedAt: daysAgo(30),
      verifiedById: userId,
      verificationNote: "Seeded demo verification. Remove before a real launch if needed.",
    },
    create: {
      id: sid("instructor-profile"),
      userId,
      slug: "admin-demo-instructor",
      headline: "Academy administrator and demo instructor",
      biography: "Seeded demo instructor profile for the admin account.",
      expertise: ["Forex fundamentals", "Risk management"],
      teachingSubjects: ["Forex Foundations"],
      qualifications: ["Seeded demo profile"],
      certifications: [],
      links: { website: null },
      contactPreference: "NONE",
      visibility: "LINK_ONLY",
      status: "PUBLISHED",
      verified: true,
      verifiedAt: daysAgo(30),
      verifiedById: userId,
      verificationNote: "Seeded demo verification. Remove before a real launch if needed.",
    },
  });

  await db.instructorApplication.upsert({
    where: { id: sid("instructor-application") },
    update: { status: "APPROVED" },
    create: {
      id: sid("instructor-application"),
      userId,
      fullName: admin.name ?? "Academy Admin",
      displayName: admin.name ?? "Academy Admin",
      biography: "Seeded demo instructor application for the admin account.",
      forexExperience: "Two years of demo trading and platform administration.",
      expertise: "Forex fundamentals, risk management",
      qualifications: "Seeded demo qualification record",
      teachingYears: 1,
      availability: "Weekday evenings (Africa/Lagos)",
      status: "APPROVED",
      submittedAt: daysAgo(40),
      decidedById: userId,
      decidedAt: daysAgo(35),
      decisionReason: "Seeded demo approval for the admin account.",
    },
  });

  await db.instructorAvailability.createMany({
    data: [1, 2, 3, 4, 5].map((weekday) => ({
      id: sid(`instructor-availability-${weekday}`),
      userId,
      weekday,
      startTime: "18:00",
      endTime: "21:00",
      slotMinutes: 30,
      bufferMinutes: 10,
      minNoticeHours: 24,
      maxWindowDays: 30,
      timezone: "Africa/Lagos",
      isActive: true,
    })),
    skipDuplicates: true,
  });

  await db.instructorAvailabilityException.createMany({
    data: [
      {
        id: sid("instructor-availability-exception"),
        userId,
        date: "2026-12-25",
        kind: "UNAVAILABLE",
      },
    ],
    skipDuplicates: true,
  });

  const program = await db.mentorshipProgram.upsert({
    where: { slug: "admin-demo-mentorship" },
    update: { status: "ACTIVE" },
    create: {
      id: sid("mentorship-program"),
      slug: "admin-demo-mentorship",
      title: "Admin demo mentorship (seeded)",
      description: "A seeded demo mentorship program for the admin dashboard.",
      objectives: "Build a repeatable journaling and risk process over four weeks.",
      type: "STRUCTURED_LEARNING",
      durationWeeks: 4,
      maxParticipants: 10,
      startsAt: daysAgo(14),
      endsAt: daysFromNow(14),
      scheduleNote: "Weekly 45 minute check-in, weekday evenings.",
      eligibilityNote: "Seeded demo program. Not open for real applications.",
      status: "ACTIVE",
      isPublic: false,
    },
  });

  await db.mentorshipProgramMentor.upsert({
    where: { programId_mentorId: { programId: program.id, mentorId: userId } },
    update: { isLead: true },
    create: {
      id: sid("mentorship-mentor"),
      programId: program.id,
      mentorId: userId,
      isLead: true,
    },
  });

  const mentorshipApplication = await db.mentorshipApplication.upsert({
    where: { id: sid("mentorship-application") },
    update: { status: "ACCEPTED" },
    create: {
      id: sid("mentorship-application"),
      programId: program.id,
      userId: student.id,
      motivation: "Seeded demo application: build a consistent risk process.",
      experience: "Completed Forex Foundations and started journaling.",
      status: "ACCEPTED",
      decidedById: userId,
      decidedAt: daysAgo(13),
      reviewNote: "Seeded demo acceptance.",
    },
  });

  await db.mentorshipEnrollment.upsert({
    where: { id: sid("mentorship-enrollment") },
    update: { status: "ACTIVE" },
    create: {
      id: sid("mentorship-enrollment"),
      programId: program.id,
      userId: student.id,
      mentorId: userId,
      applicationId: mentorshipApplication.id,
      status: "ACTIVE",
      enrolledAt: daysAgo(13),
    },
  });

  await db.mentorshipNote.upsert({
    where: { id: sid("mentorship-note") },
    update: {},
    create: {
      id: sid("mentorship-note"),
      programId: program.id,
      studentId: student.id,
      authorId: userId,
      visibility: "STUDENT_VISIBLE",
      title: "Week 1 check-in notes",
      body: "Seeded demo note: focus on one setup, log every trade and keep risk at or below 1%.",
    },
  });

  await db.mentorshipAssignment.upsert({
    where: { id: sid("mentorship-assignment") },
    update: { status: "ASSIGNED" },
    create: {
      id: sid("mentorship-assignment"),
      programId: program.id,
      mentorId: userId,
      studentId: student.id,
      title: "Journal three London trades",
      instructions:
        "Log entry, stop, target and reasoning for three London-session trades. Seeded demo assignment.",
      refType: "COURSE",
      refId: course.id,
      refTitle: course.title,
      dueDate: daysFromNow(7),
      status: "ASSIGNED",
    },
  });

  await db.instructorAppointment.upsert({
    where: { id: sid("instructor-appointment") },
    update: { status: "CONFIRMED" },
    create: {
      id: sid("instructor-appointment"),
      mentorId: userId,
      studentId: student.id,
      programId: program.id,
      startsAt: daysFromNow(3),
      endsAt: minutesFrom(daysFromNow(3), 45),
      timezone: "Africa/Lagos",
      topic: "Seeded demo mentorship check-in",
      studentNote: "Review the last three journal trades.",
      mentorNote: "Bring the confirmation checklist.",
      status: "CONFIRMED",
      decidedAt: daysAgo(1),
    },
  });

  await db.instructorFeedback.createMany({
    data: [
      {
        id: sid("instructor-feedback"),
        authorId: student.id,
        instructorId: userId,
        experienceType: "PROGRAM",
        programId: program.id,
        clarity: 5,
        helpfulness: 5,
        organization: 4,
        responsiveness: 5,
        comment: "Seeded demo feedback: clear structure and useful journal review.",
        status: "APPROVED",
        decidedById: userId,
        moderationNote: "Seeded demo approval.",
      },
    ],
    skipDuplicates: true,
  });

  const compensationAgreement = await db.instructorCompensationAgreement.upsert({
    where: { id: sid("compensation-agreement") },
    update: { status: "ACTIVE" },
    create: {
      id: sid("compensation-agreement"),
      instructorId: userId,
      type: "REVENUE_SHARE",
      programId: program.id,
      percentage: 10,
      currency: "NGN",
      effectiveFrom: daysAgo(30),
      status: "ACTIVE",
      approvedById: userId,
      approvedAt: daysAgo(30),
      notes: "Seeded demo revenue-share agreement. No real payouts exist.",
    },
  });

  await db.instructorCompensationRecord.upsert({
    where: {
      agreementId_sourceType_sourceId: {
        agreementId: compensationAgreement.id,
        sourceType: "ADJUSTMENT",
        sourceId: "seed-admin:compensation:001",
      },
    },
    update: { amountMinor: 25_000 },
    create: {
      id: sid("compensation-record"),
      agreementId: compensationAgreement.id,
      sourceType: "ADJUSTMENT",
      sourceId: "seed-admin:compensation:001",
      amountMinor: 25_000,
      currency: "NGN",
      note: "Seeded demo compensation adjustment (NGN 250).",
      computedById: userId,
      computedAt: daysAgo(5),
    },
  });

  await db.instructorLessonAssignment.upsert({
    where: {
      courseInstructorId_lessonId: {
        courseInstructorId: courseInstructor.id,
        lessonId: lesson1.id,
      },
    },
    update: {},
    create: {
      id: sid("instructor-lesson-assignment"),
      courseInstructorId: courseInstructor.id,
      lessonId: lesson1.id,
    },
  });

  // --- Admin operations -----------------------------------------------------
  await db.platformSetting.upsert({
    where: { key: "seed.admin.demo" },
    update: { value: "true", updatedById: userId },
    create: {
      key: "seed.admin.demo",
      value: "true",
      valueType: "boolean",
      description: "Marks that the admin demo seed has run.",
      updatedById: userId,
    },
  });

  await db.featureFlag.upsert({
    where: { key: "seed.admin.demo" },
    update: { enabled: false, updatedById: userId },
    create: {
      key: "seed.admin.demo",
      description: "Seeded demo feature flag. Disabled by default.",
      enabled: false,
      roles: ["ADMIN"],
      createdById: userId,
      updatedById: userId,
    },
  });

  const knowledgeSource = await db.knowledgeSource.upsert({
    where: { id: sid("knowledge-source") },
    update: { status: "READY", approval: "APPROVED" },
    create: {
      id: sid("knowledge-source"),
      title: "Seeded admin note: reading a forex quote",
      sourceType: "NOTE",
      accessLevel: "PUBLIC",
      status: "READY",
      approval: "APPROVED",
      courseId: course.id,
      lessonId: lesson1.id,
      extractedText:
        "EUR/USD = 1.0850 means one euro buys 1.0850 US dollars. The base currency is first, the quote currency second.",
      textHash: sha256("seed-admin:knowledge-source"),
      chunkCount: 1,
      createdById: userId,
      approvedById: userId,
    },
  });

  await db.knowledgeChunk.upsert({
    where: { sourceId_ordinal: { sourceId: knowledgeSource.id, ordinal: 0 } },
    update: {},
    create: {
      id: sid("knowledge-chunk-1"),
      sourceId: knowledgeSource.id,
      ordinal: 0,
      sectionTitle: "Reading a quote",
      content:
        "EUR/USD = 1.0850 means one euro buys 1.0850 US dollars. The base currency is first, the quote currency second.",
      contentHash: sha256("seed-admin:knowledge-chunk-1"),
    },
  });

  await db.knowledgeProcessingJob.createMany({
    data: [
      {
        id: sid("knowledge-job"),
        sourceId: knowledgeSource.id,
        status: "READY",
        detail: "Seeded demo note indexed into one chunk.",
        startedAt: daysAgo(2),
        finishedAt: daysAgo(2),
      },
    ],
    skipDuplicates: true,
  });

  await db.contentRevision.upsert({
    where: { courseId_revision: { courseId: course.id, revision: 1 } },
    update: {},
    create: {
      id: sid("content-revision-1"),
      courseId: course.id,
      revision: 1,
      snapshot: { seed: true, title: course.title, note: "Seeded demo revision snapshot." },
      publishedById: userId,
      publishedAt: daysAgo(30),
    },
  });

  await db.contentReview.createMany({
    data: [
      {
        id: sid("content-review"),
        courseId: course.id,
        reviewerId: userId,
        status: "APPROVED",
        comments: "Seeded demo content review approval.",
        decidedAt: daysAgo(20),
      },
    ],
    skipDuplicates: true,
  });

  await db.exportJob.createMany({
    data: [
      {
        id: sid("export-job"),
        kind: "users",
        format: "csv",
        status: "COMPLETED",
        filters: { role: "ALL", seed: true },
        rowCount: 3,
        content: "email,role\nadmin@example.com,ADMIN\n",
        requestedById: userId,
        completedAt: daysAgo(1),
      },
    ],
    skipDuplicates: true,
  });

  await db.adminApprovalRequest.createMany({
    data: [
      {
        id: sid("approval-request"),
        kind: "user.role_change",
        targetId: student.id,
        targetLabel: student.email,
        payload: { from: student.role, to: "MEMBER", seed: true },
        reason: "Seeded demo approval request for the admin dashboard.",
        status: "APPROVED",
        requesterId: userId,
        approverId: userId,
        decisionNote: "Seeded demo approval. No role was changed.",
        decidedAt: daysAgo(1),
      },
    ],
    skipDuplicates: true,
  });

  await db.auditLog.createMany({
    data: [
      {
        id: sid("audit-log"),
        actorId: userId,
        actorEmail: admin.email,
        action: "seed.admin_data",
        targetType: "USER",
        targetId: userId,
        targetEmail: admin.email,
        metadata: { seed: true, script: "prisma/seed-admin.ts" },
        outcome: "SUCCESS",
        reason: "Populated admin demo data.",
      },
    ],
    skipDuplicates: true,
  });

  await db.securityEvent.createMany({
    data: [
      {
        id: sid("security-event"),
        kind: "seed.demo",
        severity: "INFO",
        userId,
        userEmail: admin.email,
        subject: "Admin demo seed run",
        detail: "This event is seeded demo data, reviewed by the admin account.",
        reviewed: true,
        reviewedById: userId,
        reviewedAt: daysAgo(1),
        notes: "Seeded demo security event.",
      },
    ],
    skipDuplicates: true,
  });

  console.log(
    `[seed-admin] done — populated demo data for ${admin.email}; screenshot=${
      screenshotStored ? "stored" : "skipped"
    }`,
  );
  console.log(
    `[seed-admin] excluded auth artifacts on purpose: Account, Session, VerificationToken, PasswordResetToken, EmailVerificationToken`,
  );
}

main()
  .catch((error) => {
    console.error("[seed-admin] failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
