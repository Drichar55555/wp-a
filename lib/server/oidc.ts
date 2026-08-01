import { createRemoteJWKSet, jwtVerify, SignJWT } from "jose";
import { prisma } from "@/lib/prisma";
import type { V11UserRole } from "@/lib/contracts";
import {
  createPkceChallenge,
  getMissingOidcEnvironment,
  randomOidcValue,
  urlsHaveSameOrigin,
} from "@/lib/domain/oidc-security";
import { requiredSessionSecret } from "@/lib/domain/formal-session-token";
import { ServiceError } from "./errors";

export const OIDC_TRANSACTION_COOKIE = "owk_v11_oidc";
export const OIDC_TRANSACTION_MAX_AGE = 10 * 60;
const OIDC_TRANSACTION_ISSUER = "oweek-v1.1";
const OIDC_TRANSACTION_AUDIENCE = "oweek-v1.1-oidc-callback";

export interface OidcConfig {
  issuer: string;
  clientId: string;
  clientSecret?: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  jwksUri: string;
  redirectUri: string;
  scopes: string;
  eventId: string;
  idTokenAlg: string;
}

export interface OidcTransaction {
  state: string;
  nonce: string;
  verifier: string;
  returnTo: string;
  redirectUri: string;
}

export interface ProvisionedOidcUser {
  id: string;
  eventId: string;
  role: V11UserRole;
  status: "ACTIVE" | "ARCHIVED";
  appProfileId: string | null;
}

const REQUIRED_OIDC_ENV = {
  issuer: "OIDC_ISSUER",
  clientId: "OIDC_CLIENT_ID",
  authorizationEndpoint: "OIDC_AUTHORIZATION_ENDPOINT",
  tokenEndpoint: "OIDC_TOKEN_ENDPOINT",
  jwksUri: "OIDC_JWKS_URI",
  redirectUri: "OIDC_REDIRECT_URI",
  scopes: "OIDC_SCOPES",
  eventId: "OIDC_EVENT_ID",
  idTokenAlg: "OIDC_ID_TOKEN_ALG",
} as const;

function isAllowedConfiguredUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" ||
      (process.env.NODE_ENV !== "production" &&
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "::1"].includes(url.hostname))
    );
  } catch {
    return false;
  }
}

export function readOidcConfig(
  env: NodeJS.ProcessEnv = process.env,
): OidcConfig {
  const values: Partial<Record<keyof typeof REQUIRED_OIDC_ENV, string>> = {};
  const missing = getMissingOidcEnvironment(env);
  for (const [key, envName] of Object.entries(REQUIRED_OIDC_ENV) as Array<
    [keyof typeof REQUIRED_OIDC_ENV, string]
  >) {
    const value = env[envName]?.trim();
    if (value) values[key] = value;
  }

  if (missing.length > 0) {
    throw new ServiceError(
      "OIDC_NOT_CONFIGURED",
      "OIDC 尚未配置",
      503,
      { missing },
    );
  }

  const config = values as Omit<OidcConfig, "clientSecret">;
  for (const key of [
    "issuer",
    "authorizationEndpoint",
    "tokenEndpoint",
    "jwksUri",
    "redirectUri",
  ] as const) {
    if (!isAllowedConfiguredUrl(config[key])) {
      throw new ServiceError("OIDC_NOT_CONFIGURED", "OIDC 配置无效", 503, {
        field: REQUIRED_OIDC_ENV[key],
      });
    }
  }
  if (!config.scopes.split(/\s+/).includes("openid")) {
    throw new ServiceError("OIDC_NOT_CONFIGURED", "OIDC scopes 缺少 openid", 503);
  }
  if (!urlsHaveSameOrigin(config.issuer, config.jwksUri)) {
    throw new ServiceError(
      "OIDC_NOT_CONFIGURED",
      "OIDC JWKS 必须与签发者同源",
      503,
      { field: "OIDC_JWKS_URI" },
    );
  }
  if (!/^(?:(?:RS|PS|ES)(?:256|384|512)|EdDSA)$/.test(config.idTokenAlg)) {
    throw new ServiceError(
      "OIDC_NOT_CONFIGURED",
      "OIDC ID Token 算法配置无效",
      503,
      { field: "OIDC_ID_TOKEN_ALG" },
    );
  }

  return {
    ...config,
    clientSecret: env.OIDC_CLIENT_SECRET?.trim() || undefined,
  };
}

export { createPkceChallenge, randomOidcValue };

export function createOidcTransaction(returnTo: string): OidcTransaction {
  return {
    state: randomOidcValue(),
    nonce: randomOidcValue(),
    verifier: randomOidcValue(48),
    returnTo,
    redirectUri: "",
  };
}

export function buildAuthorizationUrl(
  config: OidcConfig,
  transaction: OidcTransaction,
): string {
  const url = new URL(config.authorizationEndpoint);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("scope", config.scopes);
  url.searchParams.set("state", transaction.state);
  url.searchParams.set("nonce", transaction.nonce);
  url.searchParams.set("code_challenge", createPkceChallenge(transaction.verifier));
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

function transactionSecret(): Uint8Array {
  return requiredSessionSecret();
}

export async function signOidcTransaction(
  input: OidcTransaction,
): Promise<string> {
  return new SignJWT({
    state: input.state,
    nonce: input.nonce,
    verifier: input.verifier,
    returnTo: input.returnTo,
    redirectUri: input.redirectUri,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(OIDC_TRANSACTION_ISSUER)
    .setAudience(OIDC_TRANSACTION_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + OIDC_TRANSACTION_MAX_AGE)
    .sign(transactionSecret());
}

export async function verifyOidcTransaction(
  token: string,
): Promise<OidcTransaction | null> {
  const secret = transactionSecret();
  try {
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ["HS256"],
      issuer: OIDC_TRANSACTION_ISSUER,
      audience: OIDC_TRANSACTION_AUDIENCE,
    });
    const values = [
      payload.state,
      payload.nonce,
      payload.verifier,
      payload.returnTo,
      payload.redirectUri,
    ];
    if (!values.every((value) => typeof value === "string")) return null;
    return {
      state: payload.state as string,
      nonce: payload.nonce as string,
      verifier: payload.verifier as string,
      returnTo: payload.returnTo as string,
      redirectUri: payload.redirectUri as string,
    };
  } catch {
    return null;
  }
}

export function oidcTransactionCookie(token: string) {
  return {
    name: OIDC_TRANSACTION_COOKIE,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/api/v1/auth/oidc/callback",
    maxAge: OIDC_TRANSACTION_MAX_AGE,
  };
}

export function clearOidcTransactionCookie() {
  return {
    name: OIDC_TRANSACTION_COOKIE,
    value: "",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/api/v1/auth/oidc/callback",
    maxAge: 0,
  };
}

export function assertOidcCallbackUrl(request: Request, config: OidcConfig): void {
  const actual = new URL(request.url);
  const configured = new URL(config.redirectUri);
  if (actual.origin !== configured.origin || actual.pathname !== configured.pathname) {
    throw new ServiceError(
      "OIDC_TRANSACTION_INVALID",
      "OIDC callback 地址无效",
      400,
    );
  }
}

export async function exchangeOidcCode(
  config: OidcConfig,
  code: string,
  verifier: string,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: config.clientId,
    code,
    redirect_uri: config.redirectUri,
    code_verifier: verifier,
  });
  if (config.clientSecret) body.set("client_secret", config.clientSecret);

  const response = await fetcher(config.tokenEndpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new ServiceError(
      "OIDC_TRANSACTION_INVALID",
      "OIDC token exchange 失败",
      401,
    );
  }
  const value: unknown = await response.json();
  const idToken =
    value && typeof value === "object"
      ? (value as Record<string, unknown>).id_token
      : undefined;
  if (typeof idToken !== "string") {
    throw new ServiceError(
      "OIDC_TRANSACTION_INVALID",
      "OIDC 响应缺少 ID Token",
      401,
    );
  }
  return idToken;
}

export async function verifyOidcIdToken(
  config: OidcConfig,
  idToken: string,
  nonce: string,
): Promise<{ issuer: string; subject: string }> {
  try {
    const jwks = createRemoteJWKSet(new URL(config.jwksUri));
    const { payload } = await jwtVerify(idToken, jwks, {
      issuer: config.issuer,
      audience: config.clientId,
      algorithms: [config.idTokenAlg],
    });
    const requiresAuthorizedParty =
      (Array.isArray(payload.aud) && payload.aud.length > 1) ||
      payload.azp !== undefined;
    if (
      payload.nonce !== nonce ||
      typeof payload.sub !== "string" ||
      payload.sub.length === 0 ||
      (requiresAuthorizedParty && payload.azp !== config.clientId)
    ) {
      throw new Error("invalid claims");
    }
    return { issuer: config.issuer, subject: payload.sub };
  } catch {
    throw new ServiceError(
      "OIDC_TRANSACTION_INVALID",
      "OIDC 身份验证失败",
      401,
    );
  }
}

export async function findProvisionedOidcUser(
  eventId: string,
  issuer: string,
  subject: string,
): Promise<ProvisionedOidcUser> {
  const user = await prisma.user.findUnique({
    where: {
      eventId_issuer_externalSubject: {
        eventId,
        issuer,
        externalSubject: subject,
      },
    },
    select: { id: true, eventId: true, role: true, status: true, appProfileId: true },
  });
  if (!user) {
    throw new ServiceError("ACCOUNT_NOT_PROVISIONED", "账号未预置", 403);
  }
  if (user.status === "ARCHIVED") {
    throw new ServiceError("ACCOUNT_ARCHIVED", "账号已归档", 403);
  }
  return user;
}
