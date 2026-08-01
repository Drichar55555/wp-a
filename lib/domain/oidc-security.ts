import { createHash, randomBytes } from "node:crypto";

const SAFE_RETURN_FALLBACK = "/";
export const REQUIRED_OIDC_ENV_NAMES = [
  "OIDC_ISSUER",
  "OIDC_CLIENT_ID",
  "OIDC_AUTHORIZATION_ENDPOINT",
  "OIDC_TOKEN_ENDPOINT",
  "OIDC_JWKS_URI",
  "OIDC_REDIRECT_URI",
  "OIDC_SCOPES",
  "OIDC_EVENT_ID",
  "OIDC_ID_TOKEN_ALG",
] as const;

export function getMissingOidcEnvironment(
  env: Readonly<Record<string, string | undefined>>,
): string[] {
  return REQUIRED_OIDC_ENV_NAMES.filter((name) => !env[name]?.trim());
}

function isSafeRelativePath(value: string): boolean {
  if (!value.startsWith("/") || value.startsWith("//")) return false;
  if (value.includes("\\") || /[\u0000-\u001f\u007f]/.test(value)) return false;
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(value)) return false;

  try {
    return new URL(value, "https://local.invalid").origin === "https://local.invalid";
  } catch {
    return false;
  }
}

export function safeReturnTo(
  value: string | null | undefined,
  fallback = SAFE_RETURN_FALLBACK,
): string {
  if (!value || !isSafeRelativePath(value)) return fallback;

  let decoded = value;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    let next: string;
    try {
      next = decodeURIComponent(decoded);
    } catch {
      return fallback;
    }
    if (!isSafeRelativePath(next)) return fallback;
    if (next === decoded) break;
    decoded = next;
  }

  return value;
}

export function urlsHaveSameOrigin(left: string, right: string): boolean {
  try {
    return new URL(left).origin === new URL(right).origin;
  } catch {
    return false;
  }
}

export function randomOidcValue(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function createPkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}
