/**
 * Scheduled maintenance jobs — shared by the server dispatcher
 * (`src/lib/cron.ts`) and the cron-job.org provisioning script
 * (`scripts/setup-cron-jobs.ts`).
 *
 * Pure data module: no `server-only`, no environment access, no imports. The
 * schedules use cron-job.org's REST API shape (`-1` = every value), so the
 * provisioning script can upload them verbatim and the admin health page can
 * display them without guessing.
 *
 * The app never schedules itself: an external scheduler (cron-job.org by
 * default) calls the authenticated endpoints. When no scheduler is configured
 * the jobs simply do not run, and the admin view says so.
 */

export const CRON_TIMEZONE = "Africa/Lagos";

export interface CronSchedule {
  timezone: string;
  expiresAt: number;
  hours: number[];
  mdays: number[];
  minutes: number[];
  months: number[];
  wdays: number[];
}

export type CronJobName =
  | "live-reminders"
  | "subscriptions"
  | "weekly-digest"
  | "retention"
  | "communications";

export interface CronJobDefinition {
  name: CronJobName;
  /** Job title in cron-job.org (also how the setup script finds existing jobs). */
  title: string;
  /** Endpoint path, appended to the public base URL. */
  path: string;
  /** Human-readable cadence shown in the admin health view. */
  cadence: string;
  schedule: CronSchedule;
}

const everyDay = { mdays: [-1], months: [-1] };

export const CRON_JOBS: readonly CronJobDefinition[] = [
  {
    name: "live-reminders",
    title: "Nazbeen Academy - live session reminders",
    path: "/api/cron/live-reminders",
    cadence: "Every 10 minutes",
    schedule: {
      timezone: CRON_TIMEZONE,
      expiresAt: 0,
      hours: [-1],
      minutes: [0, 10, 20, 30, 40, 50],
      ...everyDay,
      wdays: [-1],
    },
  },
  {
    name: "subscriptions",
    title: "Nazbeen Academy - subscription maintenance",
    path: "/api/cron/subscriptions",
    cadence: "Daily at 06:00 (Africa/Lagos)",
    schedule: {
      timezone: CRON_TIMEZONE,
      expiresAt: 0,
      hours: [6],
      minutes: [0],
      ...everyDay,
      wdays: [-1],
    },
  },
  {
    name: "weekly-digest",
    title: "Nazbeen Academy - weekly progress digest",
    path: "/api/cron/weekly-digest",
    cadence: "Mondays at 07:00 (Africa/Lagos)",
    schedule: {
      timezone: CRON_TIMEZONE,
      expiresAt: 0,
      hours: [7],
      minutes: [0],
      ...everyDay,
      wdays: [1],
    },
  },
  {
    name: "retention",
    title: "Nazbeen Academy - data retention sweep",
    path: "/api/cron/retention",
    cadence: "Daily at 03:30 (Africa/Lagos)",
    schedule: {
      timezone: CRON_TIMEZONE,
      expiresAt: 0,
      hours: [3],
      minutes: [30],
      ...everyDay,
      wdays: [-1],
    },
  },
  {
    name: "communications",
    title: "Nazbeen Academy - communications delivery",
    path: "/api/cron/communications",
    cadence: "Every 10 minutes",
    schedule: {
      timezone: CRON_TIMEZONE,
      expiresAt: 0,
      hours: [-1],
      minutes: [0, 10, 20, 30, 40, 50],
      ...everyDay,
      wdays: [-1],
    },
  },
];

export function isCronJobName(value: string): value is CronJobName {
  return CRON_JOBS.some((job) => job.name === value);
}

export function findCronJob(name: string): CronJobDefinition | undefined {
  return CRON_JOBS.find((job) => job.name === name);
}
