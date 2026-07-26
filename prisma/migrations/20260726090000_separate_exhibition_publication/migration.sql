-- Keep exhibition drafts private until the student explicitly publishes.
ALTER TABLE "Person"
ADD COLUMN "exhibitionStep" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "exhibitionPublishedData" JSONB,
ADD COLUMN "exhibitionPublishedAt" TIMESTAMP(3);