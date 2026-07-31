import { createHash } from "node:crypto";
import { safeReturnTo } from "@/lib/domain/oidc-security";
import { ServiceError } from "./errors";

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._~-]{8,128}$/;
export { safeReturnTo };

export function requireSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) {
    throw new ServiceError("ORIGIN_MISMATCH", "请求来源无效", 403);
  }

  let expected: string;
  try {
    expected = new URL(request.url).origin;
  } catch {
    throw new ServiceError("ORIGIN_MISMATCH", "请求来源无效", 403);
  }

  if (origin !== expected) {
    throw new ServiceError("ORIGIN_MISMATCH", "请求来源无效", 403);
  }
}

export function readIdempotencyKey(request: Request): string {
  const key = request.headers.get("idempotency-key")?.trim();
  if (!key || !IDEMPOTENCY_KEY_PATTERN.test(key)) {
    throw new ServiceError(
      "IDEMPOTENCY_KEY_REQUIRED",
      "需要有效的 Idempotency-Key",
      400,
    );
  }
  return key;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, canonicalize(item)]),
    );
  }
  return value;
}

export function hashPayload(value: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(canonicalize(value)))
    .digest("hex");
}

export function rejectIdentityInjection(body: Record<string, unknown>): void {
  for (const field of ["ownerId", "userId", "eventId"]) {
    if (Object.hasOwn(body, field)) {
      throw new ServiceError("INVALID_REQUEST", `不允许字段 ${field}`, 400);
    }
  }
}
