import type {
  ArtworkData,
  ArtworkSection,
  V11Section,
} from "@/lib/contracts";
import { prisma } from "@/lib/prisma";
import type { ActiveUser } from "./formal-session";
import { ServiceError } from "./errors";
import { resolveDisplayIdentity, resolveSectionView } from "./permissions";
import { readEventSettings } from "./settings";

const SECTIONS: V11Section[] = ["DAY1", "DAY3"];

function notFound(): never {
  throw new ServiceError("ARTWORK_NOT_FOUND", "作品不存在", 404);
}

export async function getArtwork(
  viewer: ActiveUser,
  publicId: string,
): Promise<ArtworkData> {
  if (!publicId || publicId.length > 64) notFound();

  const address = await prisma.artworkPublicId.findUnique({
    where: { publicId },
    select: {
      eventId: true,
      userId: true,
      revokedAt: true,
      user: { select: { status: true } },
    },
  });
  if (
    !address ||
    address.revokedAt ||
    address.eventId !== viewer.eventId ||
    address.user.status !== "ACTIVE"
  ) {
    notFound();
  }

  const [settings, ownerSubmissions, viewerSubmissions] = await Promise.all([
    readEventSettings(viewer.eventId),
    prisma.submission.findMany({
      where: {
        eventId: viewer.eventId,
        userId: address.userId,
        section: { in: SECTIONS },
      },
      select: { section: true, status: true },
    }),
    viewer.role === "ADMIN"
      ? Promise.resolve([])
      : prisma.submission.findMany({
          where: {
            eventId: viewer.eventId,
            userId: viewer.id,
            section: { in: SECTIONS },
            status: "SUBMITTED",
          },
          select: { section: true },
        }),
  ]);
  if (!settings.available) notFound();
  const ownerStatus = new Map(
    ownerSubmissions.map((submission) => [submission.section, submission.status]),
  );
  const viewerSubmitted = new Set(
    viewerSubmissions.map((submission) => submission.section),
  );
  const views = Object.fromEntries(
    SECTIONS.map((section) => [
      section,
      resolveSectionView({
        viewerRole: viewer.role,
        viewerHasSubmitted:
          viewer.role === "ADMIN" || viewerSubmitted.has(section),
        ownerStatus: "ACTIVE",
        ownerSubmissionStatus: ownerStatus.get(section) ?? null,
        fullProfileVisible: settings.fullProfileVisible,
      }),
    ]),
  ) as Record<V11Section, ArtworkSection["state"]>;

  if (
    !SECTIONS.some(
      (section) =>
        views[section] === "IDENTITY_ONLY" || views[section] === "AVAILABLE",
    )
  ) {
    notFound();
  }

  const identitySource = settings.showName
    ? await prisma.user.findUnique({
        where: { id: address.userId },
        select: { displayName: true },
      })
    : await prisma.eventAnonymousId.findUnique({
        where: {
          eventId_userId: {
            eventId: viewer.eventId,
            userId: address.userId,
          },
        },
        select: { anonymousId: true },
      });
  const identity = settings.showName
    ? resolveDisplayIdentity({
        showName: true,
        displayName:
          identitySource && "displayName" in identitySource
            ? identitySource.displayName
            : null,
      })
    : resolveDisplayIdentity({
        showName: false,
        anonymousId:
          identitySource && "anonymousId" in identitySource
            ? identitySource.anonymousId
            : null,
      });

  const available = SECTIONS.filter((section) => views[section] === "AVAILABLE");
  const details =
    available.length === 0
      ? []
      : await prisma.submission.findMany({
          where: {
            eventId: viewer.eventId,
            userId: address.userId,
            section: { in: available },
            status: "SUBMITTED",
          },
          select: {
            section: true,
            day1Slots: {
              orderBy: { slotKey: "asc" },
              select: {
                slotKey: true,
                cropX: true,
                cropY: true,
                cropScale: true,
                asset: { select: { processingStatus: true } },
              },
            },
            day3Bottles: {
              orderBy: { bottleKey: "asc" },
              select: {
                bottleKey: true,
                labelSnapshot: true,
                level: true,
                isConfirmed: true,
              },
            },
          },
        });
  const detailBySection = new Map(
    details.map((submission) => [submission.section, submission]),
  );

  const sections = Object.fromEntries(
    SECTIONS.map((section) => {
      const state = views[section];
      const detail = detailBySection.get(section);
      const response: ArtworkSection = { state };
      if (state === "AVAILABLE" && detail) {
        if (section === "DAY1") {
          response.day1 = detail.day1Slots.map((slot) => ({
            slotKey: slot.slotKey,
            cropX: slot.cropX,
            cropY: slot.cropY,
            cropScale: slot.cropScale,
            assetStatus: slot.asset?.processingStatus ?? null,
          }));
        } else {
          response.day3 = detail.day3Bottles;
        }
      }
      return [section, response];
    }),
  ) as unknown as Record<V11Section, ArtworkSection>;

  return { publicId, identity, sections };
}
