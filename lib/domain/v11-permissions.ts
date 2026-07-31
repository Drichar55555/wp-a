import type {
  SafeIdentity,
  V11Section,
  V11SectionView,
  V11SubmissionStatus,
  V11UserRole,
} from "../contracts/v11.ts";

export interface PermissionSettings {
  available?: boolean;
  day1Open: boolean;
  day3Open: boolean;
  authoringEnabled: boolean;
  allowEditing: boolean;
  showName: boolean;
  fullProfileVisible: boolean;
  version: number;
}

export interface AuthoringInput {
  userStatus: "ACTIVE" | "ARCHIVED";
  userEventId: string;
  eventId: string;
  section: V11Section;
  submissionStatus: Exclude<V11SubmissionStatus, "READ_ONLY">;
  settings: PermissionSettings;
}

export type AuthoringDecision =
  | { allowed: true }
  | {
      allowed: false;
      code:
        | "ACCOUNT_ARCHIVED"
        | "FORBIDDEN"
        | "AUTHORING_CLOSED"
        | "DAY_CLOSED"
        | "EDITING_DISABLED";
      status: number;
      message: string;
    };

export function canAuthor(input: AuthoringInput): AuthoringDecision {
  if (input.userStatus !== "ACTIVE") {
    return {
      allowed: false,
      code: "ACCOUNT_ARCHIVED",
      status: 403,
      message: "账号已归档",
    };
  }
  if (input.userEventId !== input.eventId) {
    return {
      allowed: false,
      code: "FORBIDDEN",
      status: 403,
      message: "事件不匹配",
    };
  }
  if (input.settings.available === false || !input.settings.authoringEnabled) {
    return {
      allowed: false,
      code: "AUTHORING_CLOSED",
      status: 403,
      message: "当前处于只读阶段",
    };
  }
  const dayOpen =
    input.section === "DAY1"
      ? input.settings.day1Open
      : input.settings.day3Open;
  if (!dayOpen) {
    return {
      allowed: false,
      code: "DAY_CLOSED",
      status: 403,
      message: "该阶段尚未开放",
    };
  }
  if (
    input.submissionStatus === "SUBMITTED" &&
    !input.settings.allowEditing
  ) {
    return {
      allowed: false,
      code: "EDITING_DISABLED",
      status: 409,
      message: "已提交内容当前不可编辑",
    };
  }
  return { allowed: true };
}

export interface SectionViewInput {
  viewerRole: V11UserRole;
  viewerHasSubmitted: boolean;
  ownerStatus: "ACTIVE" | "ARCHIVED";
  ownerSubmissionStatus: Exclude<V11SubmissionStatus, "READ_ONLY"> | null;
  fullProfileVisible: boolean;
}

export function resolveSectionView(input: SectionViewInput): V11SectionView {
  if (input.ownerStatus !== "ACTIVE") return "NO_CONTENT";
  if (input.viewerRole !== "ADMIN" && !input.viewerHasSubmitted) {
    return "LOCKED";
  }
  if (input.ownerSubmissionStatus !== "SUBMITTED") return "NO_CONTENT";
  if (!input.fullProfileVisible) return "IDENTITY_ONLY";
  return "AVAILABLE";
}

export interface DisplayIdentityInput {
  showName: boolean;
  displayName?: string | null;
  anonymousId?: string | null;
}

export function resolveDisplayIdentity(
  input: DisplayIdentityInput,
): SafeIdentity {
  if (input.showName) {
    return {
      displayTitle: input.displayName?.trim() || "作品",
      isAnonymous: false,
    };
  }

  const anonymousId = input.anonymousId?.trim();
  return anonymousId
    ? {
        displayTitle: `匿名 ${anonymousId}`,
        isAnonymous: true,
        anonymousId,
      }
    : { displayTitle: "匿名作品", isAnonymous: true };
}
