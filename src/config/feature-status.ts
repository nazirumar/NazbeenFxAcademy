/**
 * Feature readiness vocabulary shared by the admin overview and its badge.
 * Pure module — safe to import from client and server components.
 *
 * "Needs configuration" is deliberately distinct from "In development": the
 * code ships and works, but an operator has not supplied the credentials the
 * integration requires. Collapsing the two would misreport a finished feature
 * as unbuilt (or an unbuilt one as merely unconfigured).
 */
export const FEATURE_STATUS_LABELS = {
  live: "Live",
  "needs-configuration": "Needs configuration",
  "in-development": "In development",
} as const;

export type FeatureStatus = keyof typeof FEATURE_STATUS_LABELS;
