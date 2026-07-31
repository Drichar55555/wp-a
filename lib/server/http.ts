import { NextResponse } from "next/server";
import { failure, success } from "@/lib/contracts";
import { asServiceError, ServiceError } from "./errors";

export function jsonSuccess<T>(data: T, requestId: string, status = 200) {
  return NextResponse.json(success(data, requestId), { status });
}

export function jsonFailure(error: unknown, requestId: string, route: string) {
  const serviceError = asServiceError(error);
  if (serviceError.status >= 500) {
    console.error(
      JSON.stringify({
        requestId,
        route,
        status: serviceError.status,
        code: serviceError.code,
      }),
    );
  }

  return NextResponse.json(
    failure(
      serviceError.code,
      serviceError.message,
      requestId,
      serviceError.details,
    ),
    { status: serviceError.status },
  );
}

export async function readObjectBody(
  request: Request,
): Promise<Record<string, unknown>> {
  try {
    const value: unknown = await request.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("not an object");
    }
    return value as Record<string, unknown>;
  } catch {
    throw new ServiceError("INVALID_REQUEST", "请求格式无效", 400);
  }
}
