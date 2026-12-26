BEGIN;

-- Preserve the latest cooldown timestamp before removing the obsolete column.
UPDATE "User"
SET "resetPasswordSentAt" = "resetPasswordIssuedAt"
WHERE "resetPasswordIssuedAt" IS NOT NULL
  AND ("resetPasswordSentAt" IS NULL OR "resetPasswordIssuedAt" > "resetPasswordSentAt");

ALTER TABLE "User" DROP COLUMN "resetPasswordIssuedAt";

COMMIT;
