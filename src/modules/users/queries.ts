import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import type { Prisma } from "@prisma/client";

/**
 * User profile data access (modules/users).
 * All functions run on the server and return minimal DTOs.
 */

export type ProfileDTO = Prisma.ProfileGetPayload<object>;

/** Returns the viewer's profile, or null when none exists yet. */
export const getProfileByUserId = cache(async (userId: string): Promise<ProfileDTO | null> => {
  return db.profile.findUnique({ where: { userId } });
});
