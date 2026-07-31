import { SignJWT, jwtVerify } from "jose";
import type { V11UserRole } from "../contracts/v11.ts";

export const FORMAL_SESSION_MAX_AGE = 60 * 60 * 12;
const SESSION_ISSUER = "oweek-v1.1";
const SESSION_AUDIENCE = "oweek-v1.1-api";

export interface FormalSessionClaims {
  userId: string;
  eventId: string;
  role: V11UserRole;
  expiresAt: number;
}

export function requiredSessionSecret(): Uint8Array {
  const value = process.env.SESSION_SECRET?.trim();
  if (!value) throw new Error("SESSION_SECRET_REQUIRED");
  const encoded = new TextEncoder().encode(value);
  if (encoded.byteLength < 32) throw new Error("SESSION_SECRET_TOO_SHORT");
  return encoded;
}

export async function createFormalSession(
  input: Omit<FormalSessionClaims, "expiresAt">,
): Promise<string> {
  return new SignJWT({
    uid: input.userId,
    eid: input.eventId,
    role: input.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(SESSION_ISSUER)
    .setAudience(SESSION_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + FORMAL_SESSION_MAX_AGE)
    .sign(requiredSessionSecret());
}

export async function verifyFormalSessionToken(
  token: string,
): Promise<FormalSessionClaims | null> {
  const secret = requiredSessionSecret();
  try {
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ["HS256"],
      issuer: SESSION_ISSUER,
      audience: SESSION_AUDIENCE,
    });
    if (
      typeof payload.uid !== "string" ||
      typeof payload.eid !== "string" ||
      !["LEARNER", "SENIOR", "ADMIN"].includes(String(payload.role)) ||
      typeof payload.exp !== "number"
    ) {
      return null;
    }
    return {
      userId: payload.uid,
      eventId: payload.eid,
      role: payload.role as V11UserRole,
      expiresAt: payload.exp,
    };
  } catch {
    return null;
  }
}
