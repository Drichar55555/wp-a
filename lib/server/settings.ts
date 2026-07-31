import { prisma } from "@/lib/prisma";

export interface FormalEventSettings {
  available: boolean;
  day1Open: boolean;
  day3Open: boolean;
  authoringEnabled: boolean;
  allowEditing: boolean;
  showName: boolean;
  fullProfileVisible: boolean;
  version: number;
}

export const FAIL_CLOSED_EVENT_SETTINGS: Readonly<FormalEventSettings> = {
  available: false,
  day1Open: false,
  day3Open: false,
  authoringEnabled: false,
  allowEditing: false,
  showName: false,
  fullProfileVisible: false,
  version: 0,
};

export function normalizeEventSettings(
  value: Omit<FormalEventSettings, "available"> | null | undefined,
): FormalEventSettings {
  if (!value || !Number.isInteger(value.version) || value.version <= 0) {
    return { ...FAIL_CLOSED_EVENT_SETTINGS };
  }
  return {
    available: true,
    day1Open: value.day1Open === true,
    day3Open: value.day3Open === true,
    authoringEnabled: value.authoringEnabled === true,
    allowEditing: value.allowEditing === true,
    showName: value.showName === true,
    fullProfileVisible: value.fullProfileVisible === true,
    version: value.version,
  };
}

export async function readEventSettings(
  eventId: string,
): Promise<FormalEventSettings> {
  try {
    const settings = await prisma.eventSettings.findUnique({
      where: { eventId },
      select: {
        day1Open: true,
        day3Open: true,
        authoringEnabled: true,
        allowEditing: true,
        showName: true,
        fullProfileVisible: true,
        version: true,
      },
    });
    return normalizeEventSettings(settings);
  } catch {
    return { ...FAIL_CLOSED_EVENT_SETTINGS };
  }
}
