-- Add an explicit, administrator-provisioned bridge from the formal OIDC user
-- to the existing application profile. No email- or username-based auto-binding.
ALTER TABLE "User" ADD COLUMN "appProfileId" TEXT;

CREATE UNIQUE INDEX "User_appProfileId_key" ON "User"("appProfileId");

ALTER TABLE "User"
ADD CONSTRAINT "User_appProfileId_fkey"
FOREIGN KEY ("appProfileId") REFERENCES "Person"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
