import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createRequestId } from "@/lib/contracts";
import { prisma } from "@/lib/prisma";
import {
  createFormalSession,
  formalSessionCookie,
} from "@/lib/server/formal-session";
import { ServiceError } from "@/lib/server/errors";
import { jsonFailure } from "@/lib/server/http";
import {
  assertOidcCallbackUrl,
  clearOidcTransactionCookie,
  exchangeOidcCode,
  findProvisionedOidcUser,
  OIDC_TRANSACTION_COOKIE,
  readOidcConfig,
  verifyOidcIdToken,
  verifyOidcTransaction,
} from "@/lib/server/oidc";
import { safeReturnTo } from "@/lib/server/security";

const ROUTE = "GET /api/v1/auth/oidc/callback";

export async function GET(request: Request) {
  const requestId = createRequestId();
  try {
    const config = readOidcConfig();
    assertOidcCallbackUrl(request, config);
    const url = new URL(request.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    if (!code || !state || url.searchParams.has("error")) {
      throw new ServiceError(
        "OIDC_TRANSACTION_INVALID",
        "OIDC callback 参数无效",
        400,
      );
    }

    const cookieStore = await cookies();
    const transactionToken = cookieStore.get(OIDC_TRANSACTION_COOKIE)?.value;
    const transaction = transactionToken
      ? await verifyOidcTransaction(transactionToken)
      : null;
    if (
      !transaction ||
      transaction.state !== state ||
      transaction.redirectUri !== config.redirectUri
    ) {
      throw new ServiceError(
        "OIDC_TRANSACTION_INVALID",
        "OIDC 临时会话无效",
        400,
      );
    }

    const idToken = await exchangeOidcCode(config, code, transaction.verifier);
    const identity = await verifyOidcIdToken(config, idToken, transaction.nonce);
    const user = await findProvisionedOidcUser(
      config.eventId,
      identity.issuer,
      identity.subject,
    );
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
      select: { id: true },
    });
    const sessionToken = await createFormalSession({
      userId: user.id,
      eventId: user.eventId,
      role: user.role,
    });

    const destination = new URL(safeReturnTo(transaction.returnTo), request.url);
    const response = NextResponse.redirect(destination, 303);
    response.cookies.set(formalSessionCookie(sessionToken));
    response.cookies.set(clearOidcTransactionCookie());
    response.headers.set("cache-control", "no-store");
    return response;
  } catch (error) {
    const response = jsonFailure(error, requestId, ROUTE);
    response.cookies.set(clearOidcTransactionCookie());
    response.headers.set("cache-control", "no-store");
    return response;
  }
}
