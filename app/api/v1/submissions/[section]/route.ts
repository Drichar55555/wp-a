import { createRequestId } from "@/lib/contracts";
import { requireActiveUser } from "@/lib/server/formal-session";
import { jsonFailure, jsonSuccess } from "@/lib/server/http";
import { getSubmission, parseSection } from "@/lib/server/submission";

interface RouteContext {
  params: Promise<{ section: string }>;
}

const ROUTE = "GET /api/v1/submissions/[section]";

export async function GET(_request: Request, context: RouteContext) {
  const requestId = createRequestId();
  try {
    const user = await requireActiveUser();
    const { section: rawSection } = await context.params;
    const section = parseSection(rawSection);
    return jsonSuccess(await getSubmission(user, section), requestId);
  } catch (error) {
    return jsonFailure(error, requestId, ROUTE);
  }
}
