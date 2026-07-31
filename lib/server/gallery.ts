import type { GalleryData, GalleryItem, V11Section } from "@/lib/contracts";
import { prisma } from "@/lib/prisma";
import type { ActiveUser } from "./formal-session";
import { ServiceError } from "./errors";
import { resolveDisplayIdentity, resolveSectionView } from "./permissions";
import { readEventSettings } from "./settings";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

function encodeCursor(publicId: string, section: V11Section): string {
  return Buffer.from(JSON.stringify({ publicId, section }), "utf8").toString(
    "base64url",
  );
}

function decodeCursor(value: string | null, section: V11Section): string | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(value, "base64url").toString("utf8"),
    );
    if (
      !parsed ||
      typeof parsed !== "object" ||
      (parsed as Record<string, unknown>).section !== section ||
      typeof (parsed as Record<string, unknown>).publicId !== "string"
    ) {
      throw new Error("invalid cursor");
    }
    return (parsed as { publicId: string }).publicId;
  } catch {
    throw new ServiceError("INVALID_REQUEST", "cursor 无效", 400);
  }
}

export function readGalleryLimit(value: string | null): number {
  if (!value) return DEFAULT_LIMIT;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new ServiceError("INVALID_REQUEST", "limit 无效", 400);
  }
  return Math.min(parsed, MAX_LIMIT);
}

export async function getGallery(
  user: ActiveUser,
  section: V11Section,
  cursorValue: string | null,
  limit: number,
): Promise<GalleryData> {
  const [settings, viewerSubmission] = await Promise.all([
    readEventSettings(user.eventId),
    prisma.submission.findUnique({
      where: {
        eventId_userId_section: {
          eventId: user.eventId,
          userId: user.id,
          section,
        },
      },
      select: { status: true },
    }),
  ]);
  if (!settings.available) {
    throw new ServiceError("FORBIDDEN", "作品展示尚未开放", 403);
  }
  const viewerHasSubmitted = viewerSubmission?.status === "SUBMITTED";
  const gate = resolveSectionView({
    viewerRole: user.role,
    viewerHasSubmitted,
    ownerStatus: "ACTIVE",
    ownerSubmissionStatus: "SUBMITTED",
    fullProfileVisible: settings.fullProfileVisible,
  });
  if (gate === "LOCKED") {
    throw new ServiceError(
      "SECTION_LOCKED_FOR_VIEWER",
      "提交该阶段后才能浏览",
      403,
    );
  }

  const cursorPublicId = decodeCursor(cursorValue, section);
  const identitySelect = settings.showName
    ? ({ displayName: true } as const)
    : ({
        anonymousIds: {
          where: { eventId: user.eventId },
          select: { anonymousId: true },
          take: 1,
        },
      } as const);
  const rows = await prisma.artworkPublicId.findMany({
    where: {
      eventId: user.eventId,
      revokedAt: null,
      ...(cursorPublicId ? { publicId: { gt: cursorPublicId } } : {}),
      user: {
        status: "ACTIVE",
        submissions: {
          some: { eventId: user.eventId, section, status: "SUBMITTED" },
        },
      },
    },
    orderBy: { publicId: "asc" },
    take: limit + 1,
    select: {
      publicId: true,
      user: { select: identitySelect },
    },
  });

  const hasNextPage = rows.length > limit;
  const page = rows.slice(0, limit);
  const items: GalleryItem[] = page.map((row) => {
    const identity = settings.showName
      ? resolveDisplayIdentity({
          showName: true,
          displayName:
            "displayName" in row.user ? row.user.displayName : null,
        })
      : resolveDisplayIdentity({
          showName: false,
          anonymousId:
            "anonymousIds" in row.user
              ? row.user.anonymousIds[0]?.anonymousId
              : null,
        });
    return { publicId: row.publicId, identity, view: gate, section };
  });

  return {
    items,
    nextCursor:
      hasNextPage && page.length > 0
        ? encodeCursor(page[page.length - 1].publicId, section)
        : null,
  };
}
