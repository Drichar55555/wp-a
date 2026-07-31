export type V11UserRole = "LEARNER" | "SENIOR" | "ADMIN";
export type V11Section = "DAY1" | "DAY3";
export type V11SubmissionStatus =
  | "NOT_STARTED"
  | "DRAFT"
  | "SUBMITTED"
  | "READ_ONLY";
export type V11SectionView =
  | "LOCKED"
  | "NO_CONTENT"
  | "IDENTITY_ONLY"
  | "AVAILABLE";

export interface SafeIdentity {
  displayTitle: string;
  isAnonymous: boolean;
  anonymousId?: string;
}

export interface HomeSection {
  status: V11SubmissionStatus;
  completion: "EMPTY" | "IN_PROGRESS" | "COMPLETE";
  canEnter: boolean;
  canEdit: boolean;
  action: "START" | "CONTINUE" | "VIEW" | "LOCKED";
}

export interface HomeData {
  identity: SafeIdentity;
  role: V11UserRole;
  sections: Record<V11Section, HomeSection>;
  unlockedSections: V11Section[];
}

export interface Day1SlotInput {
  slotKey: string;
  assetId: string | null;
  cropX: number | null;
  cropY: number | null;
  cropScale: number | null;
}

export interface Day3BottleInput {
  bottleKey: string;
  labelSnapshot: string;
  level: number | null;
  isConfirmed: boolean;
}

export interface SubmissionData {
  section: V11Section;
  status: V11SubmissionStatus;
  version: number;
  savedAt: string | null;
  submittedAt: string | null;
  day1?: Array<Omit<Day1SlotInput, "assetId"> & {
    hasAsset: boolean;
    assetStatus: "UPLOADING" | "PROCESSING" | "READY" | "FAILED" | null;
  }>;
  day3?: Day3BottleInput[];
}

export interface GalleryItem {
  publicId: string;
  identity: SafeIdentity;
  view: V11SectionView;
  section: V11Section;
}

export interface GalleryData {
  items: GalleryItem[];
  nextCursor: string | null;
}

export interface ArtworkDay1Slot {
  slotKey: string;
  cropX: number | null;
  cropY: number | null;
  cropScale: number | null;
  assetStatus: "UPLOADING" | "PROCESSING" | "READY" | "FAILED" | null;
}

export interface ArtworkSection {
  state: V11SectionView;
  day1?: ArtworkDay1Slot[];
  day3?: Day3BottleInput[];
}

export interface ArtworkData {
  publicId: string;
  identity: SafeIdentity;
  sections: Record<V11Section, ArtworkSection>;
}

export interface OidcStatusData {
  configured: boolean;
  authorizationUrl?: string;
}