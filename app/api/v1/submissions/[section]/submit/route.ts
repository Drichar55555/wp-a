import { createRequestId } from "@/lib/contracts";
import { requireActiveUser } from "@/lib/server/formal-session";
import { jsonFailure, jsonSuccess, readObjectBody } from "@/lib/server/http";
import {
  readIdempotencyKey,
  rejectIdentityInjection,
  requireSameOrigin,
} from "@/lib/server/security";
import {
  parseSection,
  parseSubmitBody,
  submitSubmission,
} from "@/lib/server/submission";

interface RouteContext {
  params: Promise<{ section: string }>;
}

const ROUTE = "POST /api/v1/submissions/[section]/submit";

export async function POST(request: Request, context: RouteContext) {
  const requestId = createRequestId();
  try {
    requireSameOrigin(request);
    const idempotencyKey = readIdempotencyKey(request);
    const user = await requireActiveUser();
    const { section: rawSection } = await context.params;
    const section = parseSection(rawSection);
    const body = await readObjectBody(request);
    rejectIdentityInjection(body);
    const { version } = parseSubmitBody(body);
    return jsonSuccess(
      await submitSubmission(
        user,
        section,
        version,
        idempotencyKey,
        requestId,
      ),
      requestId,
    );
  } catch (error) {
    return jsonFailure(error, requestId, ROUTE);
  }
}
