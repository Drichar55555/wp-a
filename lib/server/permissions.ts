import {
  canAuthor,
  type AuthoringInput,
} from "@/lib/domain/v11-permissions";
import { ServiceError } from "./errors";

export {
  canAuthor,
  resolveDisplayIdentity,
  resolveSectionView,
  type AuthoringDecision,
  type AuthoringInput,
  type DisplayIdentityInput,
  type PermissionSettings,
  type SectionViewInput,
} from "@/lib/domain/v11-permissions";

export function assertCanAuthor(input: AuthoringInput): void {
  const decision = canAuthor(input);
  if (!decision.allowed) {
    throw new ServiceError(
      decision.code,
      decision.message,
      decision.status,
    );
  }
}
