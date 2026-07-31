import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  createPkceChallenge,
  getMissingOidcEnvironment,
  randomOidcValue,
  safeReturnTo,
} from "../../lib/domain/oidc-security.ts";
import {
  canAuthor,
  resolveDisplayIdentity,
  resolveSectionView,
} from "../../lib/domain/v11-permissions.ts";
import { isValidDay3Submission } from "../../lib/domain/day3-submission.ts";
import {
  createFormalSession,
  verifyFormalSessionToken,
} from "../../lib/domain/formal-session-token.ts";

const openSettings = {
  day1Open: true,
  day3Open: true,
  authoringEnabled: true,
  allowEditing: true,
  showName: true,
  fullProfileVisible: true,
  version: 1,
};

function authoring(overrides = {}) {
  return canAuthor({
    userStatus: "ACTIVE",
    userEventId: "event-a",
    eventId: "event-a",
    section: "DAY1",
    submissionStatus: "DRAFT",
    settings: openSettings,
    ...overrides,
  });
}

test("return_to accepts only same-site relative paths and rejects encoding bypasses", () => {
  assert.equal(safeReturnTo("/gallery?section=day1#top"), "/gallery?section=day1#top");
  for (const unsafe of [
    "https://evil.example/path",
    "//evil.example/path",
    "/\\evil.example/path",
    "%2F%2Fevil.example/path",
    "/%255c%255cevil.example/path",
    "javascript:alert(1)",
    "/bad%0d%0aheader",
    "%E0%A4%A",
  ]) {
    assert.equal(safeReturnTo(unsafe), "/");
  }
});

test("PKCE S256 and random OIDC transaction values are standards compatible", () => {
  const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  assert.equal(
    createPkceChallenge(verifier),
    "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  );
  const values = new Set(Array.from({ length: 64 }, () => randomOidcValue()));
  assert.equal(values.size, 64);
  for (const value of values) assert.match(value, /^[A-Za-z0-9_-]{43}$/);
});

test("missing OIDC configuration is detected without defaults", () => {
  const missing = getMissingOidcEnvironment({});
  assert.ok(missing.includes("OIDC_ISSUER"));
  assert.ok(missing.includes("OIDC_CLIENT_ID"));
  assert.ok(missing.includes("OIDC_EVENT_ID"));
  assert.ok(missing.includes("OIDC_ID_TOKEN_ALG"));
  assert.equal(missing.length, 9);
});

test("formal session tokens are signed, minimal, expiring and fail closed", async () => {
  const originalSecret = process.env.SESSION_SECRET;
  try {
    delete process.env.SESSION_SECRET;
    await assert.rejects(
      createFormalSession({ userId: "user-a", eventId: "event-a", role: "LEARNER" }),
      /SESSION_SECRET_REQUIRED/,
    );

    process.env.SESSION_SECRET = "test-only-secret-not-for-deployment";
    const token = await createFormalSession({
      userId: "user-a",
      eventId: "event-a",
      role: "SENIOR",
    });
    const claims = await verifyFormalSessionToken(token);
    assert.equal(claims?.userId, "user-a");
    assert.equal(claims?.eventId, "event-a");
    assert.equal(claims?.role, "SENIOR");
    assert.ok((claims?.expiresAt ?? 0) > Date.now() / 1000);
    const tokenParts = token.split(".");
    tokenParts[1] = `${tokenParts[1][0] === "a" ? "b" : "a"}${tokenParts[1].slice(1)}`;
    assert.equal(await verifyFormalSessionToken(tokenParts.join(".")), null);

    process.env.SESSION_SECRET = "short";
    await assert.rejects(
      createFormalSession({ userId: "user-a", eventId: "event-a", role: "LEARNER" }),
      /SESSION_SECRET_TOO_SHORT/,
    );
    process.env.SESSION_SECRET = "test-only-secret-not-for-deployment";

    const payload = JSON.parse(
      Buffer.from(token.split(".")[1], "base64url").toString("utf8"),
    );
    assert.deepEqual(
      Object.keys(payload).sort(),
      ["aud", "eid", "exp", "iat", "iss", "role", "uid"],
    );
  } finally {
    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;
  }
});

test("central authoring decisions fail closed for settings, day and editing", () => {
  assert.deepEqual(
    authoring({ settings: { ...openSettings, available: false } }).code,
    "AUTHORING_CLOSED",
  );
  assert.deepEqual(
    authoring({ settings: { ...openSettings, authoringEnabled: false } }).code,
    "AUTHORING_CLOSED",
  );
  assert.deepEqual(
    authoring({ settings: { ...openSettings, day1Open: false } }).code,
    "DAY_CLOSED",
  );
  assert.deepEqual(
    authoring({
      submissionStatus: "SUBMITTED",
      settings: { ...openSettings, allowEditing: false },
    }).code,
    "EDITING_DISABLED",
  );
  assert.equal(authoring().allowed, true);
});

test("section visibility applies viewer gate, admin bypass and profile minimization", () => {
  const base = {
    viewerRole: "LEARNER",
    viewerHasSubmitted: false,
    ownerStatus: "ACTIVE",
    ownerSubmissionStatus: "SUBMITTED",
    fullProfileVisible: true,
  };
  assert.equal(resolveSectionView(base), "LOCKED");
  assert.equal(
    resolveSectionView({ ...base, viewerRole: "ADMIN" }),
    "AVAILABLE",
  );
  assert.equal(
    resolveSectionView({
      ...base,
      viewerHasSubmitted: true,
      fullProfileVisible: false,
    }),
    "IDENTITY_ONLY",
  );
  assert.equal(
    resolveSectionView({
      ...base,
      viewerHasSubmitted: true,
      ownerSubmissionStatus: "DRAFT",
    }),
    "NO_CONTENT",
  );
  assert.equal("groupId" in base, false);
});

test("anonymous identity serialization never copies a supplied real name", () => {
  const identity = resolveDisplayIdentity({
    showName: false,
    displayName: "Sensitive Real Name",
    anonymousId: null,
  });
  assert.deepEqual(identity, { displayTitle: "匿名作品", isAnonymous: true });
  assert.equal(JSON.stringify(identity).includes("Sensitive Real Name"), false);
});

test("Day 3 distinguishes null from explicit zero and requires confirmation", () => {
  assert.equal(
    isValidDay3Submission({ isConfirmed: true, bottle: { level: 0 } }),
    true,
  );
  assert.equal(
    isValidDay3Submission({ isConfirmed: true, bottle: { level: null } }),
    false,
  );
  assert.equal(
    isValidDay3Submission({ isConfirmed: false, bottle: { level: 2 } }),
    false,
  );
});

test("formal routes centralize permissions and reject identity injection", async () => {
  const gallery = await readFile(
    new URL("../../lib/server/gallery.ts", import.meta.url),
    "utf8",
  );
  const artwork = await readFile(
    new URL("../../lib/server/artwork.ts", import.meta.url),
    "utf8",
  );
  const draftRoute = await readFile(
    new URL(
      "../../app/api/v1/submissions/[section]/draft/route.ts",
      import.meta.url,
    ),
    "utf8",
  );
  const submitRoute = await readFile(
    new URL(
      "../../app/api/v1/submissions/[section]/submit/route.ts",
      import.meta.url,
    ),
    "utf8",
  );

  assert.match(gallery, /resolveSectionView/);
  assert.match(artwork, /resolveSectionView/);
  assert.match(draftRoute, /rejectIdentityInjection/);
  assert.match(submitRoute, /rejectIdentityInjection/);
  assert.match(draftRoute, /requireSameOrigin/);
  assert.match(submitRoute, /requireSameOrigin/);
});

test("identity-only paths do not query submission children or assets", async () => {
  const artwork = await readFile(
    new URL("../../lib/server/artwork.ts", import.meta.url),
    "utf8",
  );
  assert.match(artwork, /available\.length === 0\s*\? \[\]/);
  assert.match(artwork, /views\[section\] === "AVAILABLE"/);
  assert.doesNotMatch(artwork, /storageKey|publicUrl|legacyPersonId/);
});
