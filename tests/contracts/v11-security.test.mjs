import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function source(path) {
  return readFile(new URL(path, import.meta.url), "utf8");
}

test("formal session cookie is isolated, signed, minimal and database-authoritative", async () => {
  const session = await source("../../lib/server/formal-session.ts");
  const token = await source("../../lib/domain/formal-session-token.ts");
  assert.match(session, /FORMAL_SESSION_COOKIE = "owk_v11_session"/);
  assert.match(session, /httpOnly: true/);
  assert.match(session, /sameSite: "lax"/);
  assert.match(session, /secure: process\.env\.NODE_ENV === "production"/);
  assert.match(token, /SESSION_SECRET_REQUIRED/);
  assert.match(session, /prisma\.user\.findUnique/);
  assert.match(session, /role: user\.role/);
  const signedPayload = token.slice(
    token.indexOf("return new SignJWT"),
    token.indexOf(".setProtectedHeader"),
  );
  assert.doesNotMatch(
    signedPayload,
    /email|displayName|externalSubject|作品内容/,
  );
});

test("OIDC matching uses only configured event, issuer and subject", async () => {
  const oidc = await source("../../lib/server/oidc.ts");
  const matcher = oidc.slice(oidc.indexOf("export async function findProvisionedOidcUser"));
  assert.match(matcher, /eventId_issuer_externalSubject/);
  assert.match(matcher, /externalSubject: subject/);
  assert.doesNotMatch(matcher, /email|displayName|username|person|code/i);
  assert.match(oidc, /createRemoteJWKSet/);
  assert.match(oidc, /issuer: config\.issuer/);
  assert.match(oidc, /audience: config\.clientId/);
  assert.match(oidc, /algorithms: \[config\.idTokenAlg\]/);
  assert.match(oidc, /payload\.azp !== config\.clientId/);
  assert.match(oidc, /payload\.nonce !== nonce/);
});

test("OIDC learner login bridges only an explicitly provisioned app profile", async () => {
  const schema = await source("../../prisma/schema.prisma");
  const migration = await source(
    "../../prisma/migrations/20260801000000_link_oidc_user_to_app_profile/migration.sql",
  );
  const callback = await source("../../app/api/v1/auth/oidc/callback/route.ts");
  const legacyLogout = await source("../../app/api/auth/logout/route.ts");
  const formalLogout = await source("../../app/api/v1/auth/logout/route.ts");

  assert.match(schema, /appProfileId\s+String\?\s+@unique/);
  assert.match(migration, /FOREIGN KEY \("appProfileId"\) REFERENCES "Person"\("id"\)/);
  assert.doesNotMatch(migration, /UPDATE\s+"User"/i);
  assert.match(callback, /user\.role === "LEARNER" && !user\.appProfileId/);
  assert.match(callback, /createStudentSession\(user\.appProfileId\)/);
  assert.match(callback, /response\.cookies\.set\(setStudentCookie\(studentSessionToken\)\)/);
  for (const logout of [legacyLogout, formalLogout]) {
    assert.match(logout, /clearStudentCookie/);
    assert.match(logout, /clearFormalSessionCookie/);
  }
});

test("submission writes use serializable transactions, optimistic locks and durable idempotency", async () => {
  const service = await source("../../lib/server/submission.ts");
  const schema = await source("../../prisma/schema.prisma");
  const migration = await source(
    "../../prisma/migrations/20260731160000_add_submission_idempotency/migration.sql",
  );

  assert.match(service, /TransactionIsolationLevel\.Serializable/);
  assert.match(service, /where: \{ id: submission\.id, version/);
  assert.match(service, /idempotencyRecord\.findUnique/);
  assert.match(service, /existingRecord\.payloadHash !== payloadHash/);
  assert.match(service, /adminAuditLog\.create/);
  assert.match(service, /submission\.templateVersion !== configuredTemplateVersion/);
  assert.match(schema, /model IdempotencyRecord/);
  assert.match(schema, /@@unique\(\[eventId, userId, operation, key\]\)/);
  assert.match(migration, /CREATE TABLE "IdempotencyRecord"/);
  assert.doesNotMatch(
    migration,
    /(?:^|\n)\s*(?:DROP\s+TABLE|TRUNCATE|DELETE\s+FROM|ALTER\s+TABLE\s+\S+\s+DROP\s+COLUMN)\b/i,
  );
});

test("formal artwork exposes no storage keys or permanent asset URLs", async () => {
  const service = await source("../../lib/server/artwork.ts");
  const contract = await source("../../lib/contracts/v11.ts");
  assert.doesNotMatch(service, /storageKey|publicUrl|url:\s*true/);
  assert.doesNotMatch(contract, /storageKey|publicUrl|ownerId|userId|eventId|email|subject/);
});

test("missing formal settings and inaccessible public IDs disclose no identity", async () => {
  const settings = await source("../../lib/server/settings.ts");
  const gallery = await source("../../lib/server/gallery.ts");
  const artwork = await source("../../lib/server/artwork.ts");
  assert.match(settings, /available: false/);
  assert.match(settings, /value\.version <= 0/);
  assert.match(gallery, /if \(!settings\.available\)/);
  assert.match(artwork, /if \(!settings\.available\) notFound\(\)/);
  const accessGate = artwork.indexOf("!SECTIONS.some");
  const identityQuery = artwork.indexOf("const identitySource");
  assert.ok(accessGate > 0 && identityQuery > accessGate);
});

test("legacy NFC Package Profile and Location remain fail closed", async () => {
  for (const path of [
    "../../app/nfc/[code]/page.tsx",
    "../../app/package/[code]/page.tsx",
    "../../app/u/[code]/page.tsx",
    "../../app/loc/[code]/page.tsx",
  ]) {
    const value = await source(path);
    assert.match(value, /decideArtworkVisibility/);
    assert.doesNotMatch(value, /prisma\.(?:person|image|locationCard)/);
  }
});

test(
  "PostgreSQL persists one logical result per idempotency key",
  {
    skip:
      process.env.RUN_V11_DB_TESTS !== "1" ||
      !process.env.TEST_DATABASE_URL,
  },
  async () => {
    const { PrismaNeon } = await import("@prisma/adapter-neon");
    const { PrismaClient } = await import(
      "../../app/generated/prisma/client.ts"
    );
    const databaseUrl = process.env.TEST_DATABASE_URL;
    assert.match(databaseUrl, /^postgres(?:ql)?:\/\//);
    const db = new PrismaClient({
      adapter: new PrismaNeon({ connectionString: databaseUrl }),
    });
    const unique = randomUUID();
    const eventId = `test_event_${unique}`;
    const userId = `test_user_${unique}`;

    try {
      await db.event.create({
        data: { id: eventId, eventKey: `test-${unique}`, name: "v1.1 test event" },
      });
      await db.user.create({
        data: {
          id: userId,
          eventId,
          issuer: "https://issuer.test.invalid",
          externalSubject: unique,
          email: `${unique}@test.invalid`,
          displayName: "Integration Test User",
          displayNameSortKey: unique,
        },
      });
      const key = `key-${unique}`;
      await db.idempotencyRecord.create({
        data: {
          eventId,
          userId,
          operation: "submission.submit.DAY1",
          key,
          payloadHash: "a".repeat(64),
          response: { version: 2, status: "SUBMITTED" },
        },
      });
      await assert.rejects(
        db.idempotencyRecord.create({
          data: {
            eventId,
            userId,
            operation: "submission.submit.DAY1",
            key,
            payloadHash: "b".repeat(64),
            response: { version: 3, status: "SUBMITTED" },
          },
        }),
        (error) => error && typeof error === "object" && error.code === "P2002",
      );
      const stored = await db.idempotencyRecord.findUniqueOrThrow({
        where: {
          eventId_userId_operation_key: {
            eventId,
            userId,
            operation: "submission.submit.DAY1",
            key,
          },
        },
      });
      assert.deepEqual(stored.response, { version: 2, status: "SUBMITTED" });
    } finally {
      await db.idempotencyRecord.deleteMany({ where: { eventId } }).catch(() => undefined);
      await db.user.deleteMany({ where: { id: userId } }).catch(() => undefined);
      await db.event.deleteMany({ where: { id: eventId } }).catch(() => undefined);
      await db.$disconnect();
    }
  },
);
