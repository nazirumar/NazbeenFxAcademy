-- AlterTable
ALTER TABLE "learning_paths" ADD COLUMN     "published" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "publishedRevision" INTEGER NOT NULL DEFAULT 0;

