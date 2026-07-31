import type {
  HomeData,
  HomeSection,
  V11Section,
} from "@/lib/contracts";
import { prisma } from "@/lib/prisma";
import type { ActiveUser } from "./formal-session";
import { canAuthor, resolveDisplayIdentity } from "./permissions";
import { readEventSettings } from "./settings";

const SECTIONS: V11Section[] = ["DAY1", "DAY3"];

export async function getHome(user: ActiveUser): Promise<HomeData> {
  const settings = await readEventSettings(user.eventId);
  const [submissions, identitySource] = await Promise.all([
    prisma.submission.findMany({
      where: { eventId: user.eventId, userId: user.id },
      select: { section: true, status: true },
    }),
    settings.showName
      ? prisma.user.findUnique({
          where: { id: user.id },
          select: { displayName: true },
        })
      : prisma.eventAnonymousId.findUnique({
          where: {
            eventId_userId: { eventId: user.eventId, userId: user.id },
          },
          select: { anonymousId: true },
        }),
  ]);
  const bySection = new Map(
    submissions.map((submission) => [submission.section, submission.status]),
  );

  const sectionData = Object.fromEntries(
    SECTIONS.map((section) => {
      const persistedStatus = bySection.get(section) ?? "NOT_STARTED";
      const authoring = canAuthor({
        userStatus: user.status,
        userEventId: user.eventId,
        eventId: user.eventId,
        section,
        submissionStatus: persistedStatus,
        settings,
      });
      const isReadOnly =
        persistedStatus === "SUBMITTED" && !settings.allowEditing;
      const status = isReadOnly ? "READ_ONLY" : persistedStatus;
      const canEnter = authoring.allowed || persistedStatus !== "NOT_STARTED";
      const value: HomeSection = {
        status,
        completion:
          persistedStatus === "NOT_STARTED"
            ? "EMPTY"
            : persistedStatus === "DRAFT"
              ? "IN_PROGRESS"
              : "COMPLETE",
        canEnter,
        canEdit: authoring.allowed,
        action: !canEnter
          ? "LOCKED"
          : persistedStatus === "NOT_STARTED"
            ? "START"
            : authoring.allowed
              ? "CONTINUE"
              : "VIEW",
      };
      return [section, value];
    }),
  ) as unknown as Record<V11Section, HomeSection>;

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

  return {
    identity,
    role: user.role,
    sections: sectionData,
    unlockedSections: SECTIONS.filter(
      (section) => sectionData[section].canEnter,
    ),
  };
}
