import { PrismaClient } from "@prisma/client";

/**
 * Phase 12 — idempotent seed: the 11-skill Forex education framework, the
 * initial achievement set, and default XP reward rules. Creates ONLY missing
 * rows (matched by slug/eventType); updates nothing that exists. Never
 * creates student progress, XP or achievements. Safe to run repeatedly:
 *   npx tsx prisma/seed-learning.ts
 */

const SKILLS = [
  { slug: "forex-fundamentals", name: "Forex Fundamentals", category: "Forex Fundamentals", description: "Currency pairs, pips, lots, sessions, spreads and how the Forex market works.", displayOrder: 10, criteria: { lessonsRequired: 3, quizzesRequired: 1, passThresholdPercent: 70, repeatEvidenceRequired: false, instructorVerificationRequired: false } },
  { slug: "trading-mechanics", name: "Trading Mechanics", category: "Trading Mechanics", description: "Order types, platform execution, leverage arithmetic and margin mechanics.", displayOrder: 20, criteria: { lessonsRequired: 3, quizzesRequired: 1, passThresholdPercent: 70, repeatEvidenceRequired: false, instructorVerificationRequired: false } },
  { slug: "technical-analysis", name: "Technical Analysis", category: "Technical Analysis", description: "Trend, support and resistance, candlesticks, confluence and chart-reading discipline.", displayOrder: 30, criteria: { lessonsRequired: 4, quizzesRequired: 2, passThresholdPercent: 75, repeatEvidenceRequired: false, instructorVerificationRequired: false } },
  { slug: "market-structure", name: "Market Structure", category: "Market Structure", description: "Higher highs and lows, ranges, breaks of structure and structural bias.", displayOrder: 40, criteria: { lessonsRequired: 3, quizzesRequired: 2, passThresholdPercent: 75, repeatEvidenceRequired: false, instructorVerificationRequired: false } },
  { slug: "liquidity-concepts", name: "Liquidity Concepts", category: "Liquidity Concepts", description: "Liquidity pools, sweeps, stop hunts and where orders realistically rest.", displayOrder: 50, criteria: { lessonsRequired: 3, quizzesRequired: 2, passThresholdPercent: 75, repeatEvidenceRequired: false, instructorVerificationRequired: false } },
  { slug: "smart-money-concepts", name: "Smart Money Concepts", category: "Smart Money Concepts", description: "Institutional footprints: order blocks, fair value gaps, premium and discount arrays.", displayOrder: 60, criteria: { lessonsRequired: 4, quizzesRequired: 2, passThresholdPercent: 75, repeatEvidenceRequired: true, instructorVerificationRequired: false } },
  { slug: "ict-concepts", name: "ICT Concepts", category: "ICT Concepts", description: "Time-based models, kill zones, and the inner-circle-trader framework applied conservatively.", displayOrder: 70, criteria: { lessonsRequired: 4, quizzesRequired: 2, passThresholdPercent: 75, repeatEvidenceRequired: true, instructorVerificationRequired: false } },
  { slug: "crt-concepts", name: "CRT Concepts", category: "CRT Concepts", description: "Candle range theory: CRT highs/lows, range expansion and retracement logic.", displayOrder: 80, criteria: { lessonsRequired: 3, quizzesRequired: 2, passThresholdPercent: 75, repeatEvidenceRequired: true, instructorVerificationRequired: false } },
  { slug: "risk-management", name: "Risk Management", category: "Risk Management", description: "Position sizing, fixed fractional risk, stop placement and drawdown discipline.", displayOrder: 90, criteria: { lessonsRequired: 3, quizzesRequired: 2, passThresholdPercent: 80, repeatEvidenceRequired: false, instructorVerificationRequired: false } },
  { slug: "trading-psychology", name: "Trading Psychology", category: "Trading Psychology", description: "Process focus, tilt control, expectation management and journaling habits.", displayOrder: 100, criteria: { lessonsRequired: 2, quizzesRequired: 1, passThresholdPercent: 70, repeatEvidenceRequired: false, instructorVerificationRequired: false } },
  { slug: "strategy-development", name: "Strategy Development", category: "Strategy Development", description: "Turning concepts into written rules, playbooks and testable processes.", displayOrder: 110, criteria: { lessonsRequired: 3, quizzesRequired: 2, passThresholdPercent: 75, repeatEvidenceRequired: true, instructorVerificationRequired: true } },
] as const;

const ACHIEVEMENTS = [
  { slug: "first-steps", name: "First Steps", description: "Complete your first lesson.", icon: "Footprints", category: "Getting started", rarityLabel: "Common", xpReward: 10, metric: "lessonsCompleted", threshold: 1 },
  { slug: "knowledge-builder", name: "Knowledge Builder", description: "Complete ten lessons.", icon: "BookOpen", category: "Learning", rarityLabel: "Common", xpReward: 25, metric: "lessonsCompleted", threshold: 10 },
  { slug: "quiz-champion", name: "Quiz Champion", description: "Pass five quizzes.", icon: "ListChecks", category: "Assessment", rarityLabel: "Rare", xpReward: 50, metric: "quizzesPassed", threshold: 5 },
  { slug: "consistent-learner", name: "Consistent Learner", description: "Keep a 7-day learning streak.", icon: "Flame", category: "Consistency", rarityLabel: "Rare", xpReward: 50, metric: "streakDays", threshold: 7 },
  { slug: "course-completer", name: "Course Completer", description: "Finish your first course.", icon: "GraduationCap", category: "Learning", rarityLabel: "Common", xpReward: 50, metric: "coursesCompleted", threshold: 1 },
  { slug: "risk-management-student", name: "Risk Management Student", description: "Complete three risk-management lessons.", icon: "ShieldCheck", category: "Risk first", rarityLabel: "Rare", xpReward: 40, metric: "riskLessonsCompleted", threshold: 3 },
  { slug: "learning-path-explorer", name: "Learning Path Explorer", description: "Enroll in your first structured learning path.", icon: "Route", category: "Roadmaps", rarityLabel: "Common", xpReward: 20, metric: "pathsEnrolled", threshold: 1 },
  { slug: "study-goal-achiever", name: "Study Goal Achiever", description: "Complete three learning goals.", icon: "Target", category: "Consistency", rarityLabel: "Rare", xpReward: 40, metric: "goalsCompleted", threshold: 3 },
] as const;

const db = new PrismaClient();

void (async () => {
  let createdSkills = 0;
  for (const skill of SKILLS) {
    const existing = await db.skill.findUnique({ where: { slug: skill.slug }, select: { id: true } });
    if (existing) continue;
    await db.skill.create({
      data: {
        slug: skill.slug,
        name: skill.name,
        category: skill.category,
        description: skill.description,
        displayOrder: skill.displayOrder,
        masteryCriteria: skill.criteria,
      },
      select: { id: true },
    });
    createdSkills += 1;
  }

  let createdAchievements = 0;
  for (const achievement of ACHIEVEMENTS) {
    const existing = await db.achievement.findUnique({ where: { slug: achievement.slug }, select: { id: true } });
    if (existing) continue;
    await db.achievement.create({
      data: {
        slug: achievement.slug,
        name: achievement.name,
        description: achievement.description,
        icon: achievement.icon,
        category: achievement.category,
        rarityLabel: achievement.rarityLabel,
        xpReward: achievement.xpReward,
        criteria: { metric: achievement.metric, threshold: achievement.threshold },
      },
      select: { id: true },
    });
    createdAchievements += 1;
  }

  let createdRules = 0;
  const RULES = [
    { eventType: "LESSON_COMPLETED" as const, points: 10, description: "Complete a required lesson" },
    { eventType: "QUIZ_PASSED" as const, points: 20, description: "Pass a quiz" },
    { eventType: "MODULE_COMPLETED" as const, points: 30, description: "Complete a course module (all required lessons)" },
    { eventType: "PATH_STAGE_COMPLETED" as const, points: 50, description: "Complete a learning path stage (milestone)" },
    { eventType: "COURSE_COMPLETED" as const, points: 100, description: "Complete a course" },
    { eventType: "GOAL_COMPLETED" as const, points: 25, description: "Complete a learning goal" },
    { eventType: "PATH_COMPLETED" as const, points: 150, description: "Complete a learning path" },
  ];
  for (const rule of RULES) {
    const existing = await db.xPRule.findUnique({ where: { eventType: rule.eventType }, select: { id: true } });
    if (existing) continue;
    await db.xPRule.create({ data: rule, select: { id: true } });
    createdRules += 1;
  }

  console.log(`[seed-learning] skills: ${SKILLS.length} defined, ${createdSkills} created; achievements: ${ACHIEVEMENTS.length} defined, ${createdAchievements} created; XP rules: ${RULES.length} defined, ${createdRules} created (idempotent)`);
  await db.$disconnect();
})();
