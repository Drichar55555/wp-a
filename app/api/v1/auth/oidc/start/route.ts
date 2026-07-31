import { createRequestId } from "@/lib/contracts";
import { jsonFailure, jsonSuccess } from "@/lib/server/http";
import {
  buildAuthorizationUrl,
  createOidcTransaction,
  oidcTransactionCookie,
  readOidcConfig,
  signOidcTransaction,
} from "@/lib/server/oidc";
import { safeReturnTo } from "@/lib/server/security";

const ROUTE = "GET /api/v1/auth/oidc/start";

export async function GET(request: Request) {
  const requestId = createRequestId();
  try {
    const config = readOidcConfig();
    const requestedReturnTo = new URL(request.url).searchParams.get("return_to");
    const transaction = {
      ...createOidcTransaction(safeReturnTo(requestedReturnTo)),
      redirectUri: config.redirectUri,
    };
    const token = await signOidcTransaction(transaction);
    const response = jsonSuccess(
      { authorizationUrl: buildAuthorizationUrl(config, transaction) },
      requestId,
    );
    response.cookies.set(oidcTransactionCookie(token));
    response.headers.set("cache-control", "no-store");
    return response;
  } catch (error) {
    return jsonFailure(error, requestId, ROUTE);
  }
}
