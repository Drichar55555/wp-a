import { createRequestId } from "@/lib/contracts";
import { requireActiveUser } from "@/lib/server/formal-session";
import { jsonFailure, jsonSuccess, readObjectBody } from "@/lib/server/http";
import {
  rejectIdentityInjection,
  requireSameOrigin,
} from "@/lib/server/security";
import {
  parseDraftBody,
  parseSection,
  saveDraft,
} from "@/lib/server/submission";

interface RouteContext {
  params: Promise<{ section: string }>;
}

const ROUTE = "PUT /api/v1/submissions/[section]/draft";

export async function PUT(request: Request, context: RouteContext) {
  const requestId = createRequestId();
  try {
    requireSameOrigin(request);
    const user = await requireActiveUser();
    const { section: rawSection } = await context.params;
    const section = parseSection(rawSection);
    const body = await readObjectBody(request);
    rejectIdentityInjection(body);
    const input = parseDraftBody(section, body);
    return jsonSuccess(await saveDraft(user, section, input), requestId);
  } catch (error) {
    return jsonFailure(error, requestId, ROUTE);
  }
}
