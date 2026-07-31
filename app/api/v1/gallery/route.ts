import { createRequestId } from "@/lib/contracts";
import { requireActiveUser } from "@/lib/server/formal-session";
import { getGallery, readGalleryLimit } from "@/lib/server/gallery";
import { jsonFailure, jsonSuccess } from "@/lib/server/http";
import { parseSection } from "@/lib/server/submission";

const ROUTE = "GET /api/v1/gallery";

export async function GET(request: Request) {
  const requestId = createRequestId();
  try {
    const user = await requireActiveUser();
    const params = new URL(request.url).searchParams;
    const section = parseSection(params.get("section") ?? "");
    const limit = readGalleryLimit(params.get("limit"));
    return jsonSuccess(
      await getGallery(user, section, params.get("cursor"), limit),
      requestId,
    );
  } catch (error) {
    return jsonFailure(error, requestId, ROUTE);
  }
}
