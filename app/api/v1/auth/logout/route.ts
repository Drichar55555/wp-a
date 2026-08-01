import { createRequestId } from "@/lib/contracts";
import { clearStudentCookie } from "@/lib/auth";
import {
  clearFormalSessionCookie,
} from "@/lib/server/formal-session";
import { jsonFailure, jsonSuccess } from "@/lib/server/http";
import { requireSameOrigin } from "@/lib/server/security";

const ROUTE = "POST /api/v1/auth/logout";

export async function POST(request: Request) {
  const requestId = createRequestId();
  try {
    requireSameOrigin(request);
    const response = jsonSuccess({ loggedOut: true }, requestId);
    response.cookies.set(clearFormalSessionCookie());
    response.cookies.set(clearStudentCookie());
    return response;
  } catch (error) {
    return jsonFailure(error, requestId, ROUTE);
  }
}
