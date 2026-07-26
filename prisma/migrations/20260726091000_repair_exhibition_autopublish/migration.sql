-- Undo publication that was inferred solely from exhibition completion.
-- Before the exhibition feature, student profile publication required an avatar.
UPDATE "Person"
SET "published" = FALSE
WHERE "avatarUrl" IS NULL
  AND "exhibitionCompleted" = TRUE;
