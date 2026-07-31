import { createRequestId } from "@/lib/contracts";
import { getArtwork } from "@/lib/server/artwork";
import { requireActiveUser } from "@/lib/server/formal-session";
import { jsonFailure, jsonSuccess } from "@/lib/server/http";

interface RouteContext {
  params: Promise<{ publicId: string }>;
}

const ROUTE = "GET /api/v1/artworks/[publicId]";

export async function GET(_request: Request, context: RouteContext) {
  const requestId = createRequestId();
  try {
    const user = await requireActiveUser();
    const { publicId } = await context.params;
    return jsonSuccess(await getArtwork(user, publicId), requestId);
  } catch (error) {
    return jsonFailure(error, requestId, ROUTE);
  }
}
