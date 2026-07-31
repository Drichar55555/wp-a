import { createRequestId } from "@/lib/contracts";
import { requireActiveUser } from "@/lib/server/formal-session";
import { getHome } from "@/lib/server/home";
import { jsonFailure, jsonSuccess } from "@/lib/server/http";

const ROUTE = "GET /api/v1/home";

export async function GET() {
  const requestId = createRequestId();
  try {
    const user = await requireActiveUser();
    return jsonSuccess(await getHome(user), requestId);
  } catch (error) {
    return jsonFailure(error, requestId, ROUTE);
  }
}
