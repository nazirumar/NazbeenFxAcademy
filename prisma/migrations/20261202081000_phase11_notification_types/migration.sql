-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'SESSION_REGISTRATION';
ALTER TYPE "NotificationType" ADD VALUE 'SESSION_WAITLISTED';
ALTER TYPE "NotificationType" ADD VALUE 'SESSION_WAITLIST_PROMOTED';
ALTER TYPE "NotificationType" ADD VALUE 'SESSION_REMINDER';
ALTER TYPE "NotificationType" ADD VALUE 'SESSION_RESCHEDULED';
ALTER TYPE "NotificationType" ADD VALUE 'SESSION_POSTPONED';
ALTER TYPE "NotificationType" ADD VALUE 'SESSION_CANCELLED';
ALTER TYPE "NotificationType" ADD VALUE 'SESSION_STARTING';
ALTER TYPE "NotificationType" ADD VALUE 'SESSION_REPLAY';
ALTER TYPE "NotificationType" ADD VALUE 'SESSION_RESOURCE';

