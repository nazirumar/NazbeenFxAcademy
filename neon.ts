import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  // Branch-scoped services the app depends on.
  preview: {
    realtime: true,
  },
  auth: true,
  aiGateway: true,
  functions: {
    maintenance: {
      name: "Nightly data maintenance",
      source: "./functions/maintenance.ts",
    },
  },
  triggers: {
    "nightly-maintenance": {
      type: "schedule",
      function: "maintenance",
      cron: "15 3 * * *", // 03:15 UTC daily
    },
  },
  buckets: {
    // "private" is the default; use "public_read" for anonymous reads
    uploads: { access: "private" },
  },
  // Branch policy: new branches expire after 7 days; existing branches are
  // left as-is. Services are declared at the top level.
  branch: (branch) => {
    if (!branch.exists) {
      return { ttl: "7d" };
    }
    return {};
  },
});
