import { z } from "zod";

/**
 * Request schemas for the Market Lab and Market Replay routes. Pure and
 * client-safe so the client runners can share the same bounds they submit.
 */

export const predictionSchema = z.object({
  direction: z.enum(["UP", "DOWN"]),
  /** Index the client believes is the last revealed bar — guards stale submits. */
  atIndex: z.number().int().min(0),
  note: z.string().trim().max(2_000).optional().nullable(),
});

export type PredictionInput = z.infer<typeof predictionSchema>;

export const openTradeSchema = z.object({
  direction: z.enum(["LONG", "SHORT"]),
  lots: z.number().min(0.01).max(10),
  stopPips: z.number().positive().max(500),
  targetPips: z.number().positive().max(500),
});

export type OpenTradeInput = z.infer<typeof openTradeSchema>;
