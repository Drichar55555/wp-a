import type { ApiErrorDetails, ErrorCode } from "@/lib/contracts";

export class ServiceError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: ApiErrorDetails;

  constructor(
    code: ErrorCode,
    message: string,
    status: number,
    details: ApiErrorDetails = {},
  ) {
    super(message);
    this.name = "ServiceError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function asServiceError(error: unknown): ServiceError {
  if (error instanceof ServiceError) return error;
  return new ServiceError("INTERNAL_ERROR", "服务暂时不可用", 500);
}
