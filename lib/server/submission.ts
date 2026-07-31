import type {
  Day1SlotInput,
  Day3BottleInput,
  SubmissionData,
  V11Section,
} from "@/lib/contracts";
import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { isValidDay3Level } from "@/lib/domain/day3-submission";
import type { ActiveUser } from "./formal-session";
import { ServiceError } from "./errors";
import { assertCanAuthor } from "./permissions";
import { normalizeEventSettings } from "./settings";
import { hashPayload } from "./security";

const MAX_ITEMS = 64;

export interface DraftInput {
  version: number;
  day1?: Day1SlotInput[];
  day3?: Day3BottleInput[];
}

export function parseSection(value: string): V11Section {
  const normalized = value.toUpperCase();
  if (normalized === "DAY1" || normalized === "DAY3") return normalized;
  throw new ServiceError("INVALID_REQUEST", "Section 必须是 day1 或 day3", 400);
}

function readVersion(body: Record<string, unknown>): number {
  if (!Number.isInteger(body.version) || Number(body.version) < 0) {
    throw new ServiceError("INVALID_REQUEST", "version 必须是非负整数", 400);
  }
  return Number(body.version);
}

function readOptionalFinite(value: unknown, field: string): number | null {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ServiceError("INVALID_REQUEST", `${field} 必须是有限数字或 null`, 400);
  }
  return value;
}

function readStableKey(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 100) {
    throw new ServiceError("INVALID_REQUEST", `${field} 无效`, 400);
  }
  return value;
}

function ensureUniqueKeys(values: string[]): void {
  if (new Set(values).size !== values.length) {
    throw new ServiceError("INVALID_REQUEST", "条目 key 不能重复", 400);
  }
}

function parseDay1Slots(value: unknown): Day1SlotInput[] {
  if (!Array.isArray(value) || value.length > MAX_ITEMS) {
    throw new ServiceError("INVALID_REQUEST", "slots 格式无效", 400);
  }
  const slots = value.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new ServiceError("INVALID_REQUEST", `slots[${index}] 格式无效`, 400);
    }
    const slot = item as Record<string, unknown>;
    const assetId = slot.assetId;
    if (assetId !== null && (typeof assetId !== "string" || assetId.length === 0)) {
      throw new ServiceError("INVALID_REQUEST", `slots[${index}].assetId 无效`, 400);
    }
    return {
      slotKey: readStableKey(slot.slotKey, `slots[${index}].slotKey`),
      assetId,
      cropX: readOptionalFinite(slot.cropX, `slots[${index}].cropX`),
      cropY: readOptionalFinite(slot.cropY, `slots[${index}].cropY`),
      cropScale: readOptionalFinite(slot.cropScale, `slots[${index}].cropScale`),
    };
  });
  ensureUniqueKeys(slots.map((slot) => slot.slotKey));
  return slots;
}

function parseDay3Bottles(value: unknown): Day3BottleInput[] {
  if (!Array.isArray(value) || value.length > MAX_ITEMS) {
    throw new ServiceError("INVALID_REQUEST", "bottles 格式无效", 400);
  }
  const bottles = value.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new ServiceError("INVALID_REQUEST", `bottles[${index}] 格式无效`, 400);
    }
    const bottle = item as Record<string, unknown>;
    if (
      typeof bottle.labelSnapshot !== "string" ||
      bottle.labelSnapshot.trim().length === 0 ||
      bottle.labelSnapshot.length > 200 ||
      !isValidDay3Level(bottle.level) ||
      typeof bottle.isConfirmed !== "boolean"
    ) {
      throw new ServiceError("INVALID_REQUEST", `bottles[${index}] 字段无效`, 400);
    }
    return {
      bottleKey: readStableKey(bottle.bottleKey, `bottles[${index}].bottleKey`),
      labelSnapshot: bottle.labelSnapshot,
      level: bottle.level,
      isConfirmed: bottle.isConfirmed,
    };
  });
  ensureUniqueKeys(bottles.map((bottle) => bottle.bottleKey));
  return bottles;
}

export function parseDraftBody(
  section: V11Section,
  body: Record<string, unknown>,
): DraftInput {
  if (Object.hasOwn(body, "status")) {
    throw new ServiceError("INVALID_REQUEST", "status 不能由客户端写入", 400);
  }
  const version = readVersion(body);
  return section === "DAY1"
    ? { version, day1: parseDay1Slots(body.slots) }
    : { version, day3: parseDay3Bottles(body.bottles) };
}

export function parseSubmitBody(body: Record<string, unknown>): { version: number } {
  if (Object.hasOwn(body, "status")) {
    throw new ServiceError("INVALID_REQUEST", "status 不能由客户端写入", 400);
  }
  return { version: readVersion(body) };
}

function templateVersion(section: V11Section): string {
  const envName = section === "DAY1" ? "DAY1_TEMPLATE_VERSION" : "DAY3_TEMPLATE_VERSION";
  const value = process.env[envName]?.trim();
  if (!value) {
    throw new ServiceError(
      "AUTHORING_CLOSED",
      "该阶段模板尚未配置",
      503,
      { missing: envName },
    );
  }
  return value;
}

function serializeSubmission(
  submission: {
    section: V11Section;
    status: "NOT_STARTED" | "DRAFT" | "SUBMITTED";
    version: number;
    updatedAt: Date;
    submittedAt: Date | null;
    day1Slots: Array<{
      slotKey: string;
      cropX: number | null;
      cropY: number | null;
      cropScale: number | null;
      assetId: string | null;
      asset: { processingStatus: "UPLOADING" | "PROCESSING" | "READY" | "FAILED" } | null;
    }>;
    day3Bottles: Day3BottleInput[];
  },
  allowEditing: boolean,
): SubmissionData {
  const status =
    submission.status === "SUBMITTED" && !allowEditing
      ? "READ_ONLY"
      : submission.status;
  return {
    section: submission.section,
    status,
    version: submission.version,
    savedAt: submission.updatedAt.toISOString(),
    submittedAt: submission.submittedAt?.toISOString() ?? null,
    ...(submission.section === "DAY1"
      ? {
          day1: submission.day1Slots.map((slot) => ({
            slotKey: slot.slotKey,
            cropX: slot.cropX,
            cropY: slot.cropY,
            cropScale: slot.cropScale,
            hasAsset: slot.assetId !== null,
            assetStatus: slot.asset?.processingStatus ?? null,
          })),
        }
      : { day3: submission.day3Bottles }),
  };
}

const submissionInclude = {
  day1Slots: {
    orderBy: { slotKey: "asc" as const },
    select: {
      slotKey: true,
      cropX: true,
      cropY: true,
      cropScale: true,
      assetId: true,
      asset: { select: { processingStatus: true } },
    },
  },
  day3Bottles: {
    orderBy: { bottleKey: "asc" as const },
    select: {
      bottleKey: true,
      labelSnapshot: true,
      level: true,
      isConfirmed: true,
    },
  },
} as const;

export async function getSubmission(
  user: ActiveUser,
  section: V11Section,
): Promise<SubmissionData> {
  const [submission, rawSettings] = await Promise.all([
    prisma.submission.findUnique({
      where: {
        eventId_userId_section: {
          eventId: user.eventId,
          userId: user.id,
          section,
        },
      },
      include: submissionInclude,
    }),
    prisma.eventSettings
      .findUnique({ where: { eventId: user.eventId } })
      .catch(() => null),
  ]);
  const settings = normalizeEventSettings(rawSettings);
  if (!submission) {
    return {
      section,
      status: "NOT_STARTED",
      version: 0,
      savedAt: null,
      submittedAt: null,
      ...(section === "DAY1" ? { day1: [] } : { day3: [] }),
    };
  }
  return serializeSubmission(submission, settings.allowEditing);
}

async function loadTransactionContext(
  tx: Prisma.TransactionClient,
  user: ActiveUser,
  section: V11Section,
) {
  const [latestUser, rawSettings, submission] = await Promise.all([
    tx.user.findUnique({
      where: { id: user.id },
      select: { id: true, eventId: true, status: true },
    }),
    tx.eventSettings.findUnique({ where: { eventId: user.eventId } }),
    tx.submission.findUnique({
      where: {
        eventId_userId_section: {
          eventId: user.eventId,
          userId: user.id,
          section,
        },
      },
    }),
  ]);
  if (!latestUser) {
    throw new ServiceError("ACCOUNT_NOT_PROVISIONED", "账号未预置", 401);
  }
  const settings = normalizeEventSettings(rawSettings);
  assertCanAuthor({
    userStatus: latestUser.status,
    userEventId: latestUser.eventId,
    eventId: user.eventId,
    section,
    submissionStatus: submission?.status ?? "NOT_STARTED",
    settings,
  });
  const configuredTemplateVersion = templateVersion(section);
  if (
    submission &&
    submission.templateVersion !== configuredTemplateVersion
  ) {
    throw new ServiceError(
      "AUTHORING_CLOSED",
      "该阶段模板版本已变化",
      409,
    );
  }
  return { latestUser, settings, submission, configuredTemplateVersion };
}

function assertVersion(actual: number, expected: number): void {
  if (actual !== expected) {
    throw new ServiceError("VERSION_CONFLICT", "内容版本已变化", 409, {
      currentVersion: actual,
    });
  }
}

async function verifyOwnedAssets(
  tx: Prisma.TransactionClient,
  user: ActiveUser,
  slots: Day1SlotInput[],
): Promise<void> {
  const assetIds = [...new Set(slots.flatMap((slot) => (slot.assetId ? [slot.assetId] : [])))];
  if (assetIds.length === 0) return;
  const count = await tx.asset.count({
    where: {
      id: { in: assetIds },
      eventId: user.eventId,
      ownerUserId: user.id,
    },
  });
  if (count !== assetIds.length) {
    throw new ServiceError("FORBIDDEN", "Asset 不属于当前账号或事件", 403);
  }
}

export async function saveDraft(
  user: ActiveUser,
  section: V11Section,
  input: DraftInput,
): Promise<SubmissionData> {
  try {
    return await prisma.$transaction(
      async (tx) => {
      const { submission, settings, configuredTemplateVersion } =
        await loadTransactionContext(tx, user, section);
      assertVersion(submission?.version ?? 0, input.version);
      if (section === "DAY1") await verifyOwnedAssets(tx, user, input.day1 ?? []);

      const saved = submission
        ? await tx.submission.update({
            where: { id: submission.id, version: input.version },
            data: {
              status: "DRAFT",
              submittedAt: null,
              version: { increment: 1 },
            },
          })
        : await tx.submission.create({
            data: {
              eventId: user.eventId,
              userId: user.id,
              section,
              status: "DRAFT",
              templateVersion: configuredTemplateVersion,
            },
          });

      if (section === "DAY1") {
        await tx.day1Slot.deleteMany({ where: { submissionId: saved.id } });
        const slots = input.day1 ?? [];
        if (slots.length > 0) {
          await tx.day1Slot.createMany({
            data: slots.map((slot) => ({
              submissionId: saved.id,
              eventId: user.eventId,
              slotKey: slot.slotKey,
              assetId: slot.assetId,
              cropX: slot.cropX,
              cropY: slot.cropY,
              cropScale: slot.cropScale,
            })),
          });
        }
      } else {
        await tx.day3Bottle.deleteMany({ where: { submissionId: saved.id } });
        const bottles = input.day3 ?? [];
        if (bottles.length > 0) {
          await tx.day3Bottle.createMany({
            data: bottles.map((bottle) => ({
              submissionId: saved.id,
              ...bottle,
            })),
          });
        }
      }

      const result = await tx.submission.findUniqueOrThrow({
        where: { id: saved.id },
        include: submissionInclude,
      });
      return serializeSubmission(result, settings.allowEditing);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      ["P2002", "P2025", "P2034"].includes(
        String((error as { code?: unknown }).code),
      )
    ) {
      throw new ServiceError("VERSION_CONFLICT", "并发写入冲突", 409);
    }
    throw error;
  }
}

function assertCompleteForSubmit(submission: {
  section: V11Section;
  day1Slots: Array<{
    assetId: string | null;
    asset: {
      ownerUserId: string;
      eventId: string;
      processingStatus: "UPLOADING" | "PROCESSING" | "READY" | "FAILED";
      scanStatus: "PENDING" | "PROCESSING" | "PASSED" | "FAILED";
    } | null;
  }>;
  day3Bottles: Day3BottleInput[];
}, user: ActiveUser): void {
  if (submission.section === "DAY1") {
    const assets = submission.day1Slots.flatMap((slot) => (slot.asset ? [slot.asset] : []));
    if (assets.length === 0) {
      throw new ServiceError("SUBMISSION_INCOMPLETE", "Day 1 内容为空", 400);
    }
    if (
      assets.some(
        (asset) => asset.ownerUserId !== user.id || asset.eventId !== user.eventId,
      )
    ) {
      throw new ServiceError("FORBIDDEN", "Asset 不属于当前账号或事件", 403);
    }
    if (
      assets.some(
        (asset) =>
          asset.processingStatus !== "READY" || asset.scanStatus !== "PASSED",
      )
    ) {
      throw new ServiceError(
        "ASSET_PROCESSING_FAILED",
        "Asset 尚未安全处理完成",
        409,
      );
    }
    return;
  }

  const bottles = submission.day3Bottles;
  if (
    bottles.length === 0 ||
    bottles.some((bottle) => !bottle.isConfirmed) ||
    !bottles.some((bottle) => bottle.level !== null)
  ) {
    throw new ServiceError("SUBMISSION_INCOMPLETE", "Day 3 内容未确认或为空", 400);
  }
}

interface SubmitResult extends SubmissionData {
  idempotentReplay: boolean;
}

function isRetryableTransactionError(error: unknown): boolean {
  return (
    !!error &&
    typeof error === "object" &&
    ["P2002", "P2034"].includes(String((error as { code?: unknown }).code))
  );
}

export async function submitSubmission(
  user: ActiveUser,
  section: V11Section,
  version: number,
  idempotencyKey: string,
  requestId: string,
): Promise<SubmitResult> {
  const operation = `submission.submit.${section}`;
  const payloadHash = hashPayload({ section, version });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const existingRecord = await tx.idempotencyRecord.findUnique({
            where: {
              eventId_userId_operation_key: {
                eventId: user.eventId,
                userId: user.id,
                operation,
                key: idempotencyKey,
              },
            },
          });
          if (existingRecord) {
            if (existingRecord.payloadHash !== payloadHash) {
              throw new ServiceError(
                "IDEMPOTENCY_CONFLICT",
                "Idempotency-Key 已用于不同请求",
                409,
              );
            }
            return {
              ...(existingRecord.response as unknown as SubmissionData),
              idempotentReplay: true,
            };
          }

          const { submission, settings } = await loadTransactionContext(tx, user, section);
          if (!submission) {
            throw new ServiceError("SUBMISSION_INCOMPLETE", "尚无可提交的草稿", 400);
          }
          assertVersion(submission.version, version);

          const complete = await tx.submission.findUniqueOrThrow({
            where: { id: submission.id },
            include: {
              day1Slots: {
                select: {
                  assetId: true,
                  asset: {
                    select: {
                      ownerUserId: true,
                      eventId: true,
                      processingStatus: true,
                      scanStatus: true,
                    },
                  },
                },
              },
              day3Bottles: {
                select: {
                  bottleKey: true,
                  labelSnapshot: true,
                  level: true,
                  isConfirmed: true,
                },
              },
            },
          });
          assertCompleteForSubmit(complete, user);

          await tx.submission.update({
            where: { id: submission.id, version },
            data: {
              status: "SUBMITTED",
              submittedAt: new Date(),
              version: { increment: 1 },
            },
          });
          const updated = await tx.submission.findUniqueOrThrow({
            where: { id: submission.id },
            include: submissionInclude,
          });
          const response = serializeSubmission(updated, settings.allowEditing);

          await tx.adminAuditLog.create({
            data: {
              eventId: user.eventId,
              actorUserId: user.id,
              action: "SUBMISSION_SUBMITTED",
              targetType: "Submission",
              targetId: submission.id,
              requestId,
              summary: `${section} submission status changed to SUBMITTED`,
            },
          });
          await tx.idempotencyRecord.create({
            data: {
              eventId: user.eventId,
              userId: user.id,
              operation,
              key: idempotencyKey,
              payloadHash,
              response: response as unknown as Prisma.InputJsonValue,
            },
          });
          return { ...response, idempotentReplay: false };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (error instanceof ServiceError) throw error;
      if (attempt === 0 && isRetryableTransactionError(error)) continue;
      if (isRetryableTransactionError(error)) {
        throw new ServiceError("VERSION_CONFLICT", "并发写入冲突", 409);
      }
      throw error;
    }
  }
  throw new ServiceError("VERSION_CONFLICT", "并发写入冲突", 409);
}
