import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import type { V11UserRole } from "@/lib/contracts";
import {
  createFormalSession,
  FORMAL_SESSION_MAX_AGE,
  verifyFormalSessionToken,
  type FormalSessionClaims,
} from "@/lib/domain/formal-session-token";
import { ServiceError } from "./errors";

export const FORMAL_SESSION_COOKIE = "owk_v11_session";
export {
  createFormalSession,
  FORMAL_SESSION_MAX_AGE,
  verifyFormalSessionToken,
  type FormalSessionClaims,
};

export interface ActiveUser {
  id: string;
  eventId: string;
  role: V11UserRole;
  status: "ACTIVE";
}

export function formalSessionCookie(token: string) {
  return {
    name: FORMAL_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: FORMAL_SESSION_MAX_AGE,
  };
}

export function clearFormalSessionCookie() {
  return {
    name: FORMAL_SESSION_COOKIE,
    value: "",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
  };
}

export async function requireActiveUser(): Promise<ActiveUser> {
  const cookieStore = await cookies();
  const token = cookieStore.get(FORMAL_SESSION_COOKIE)?.value;
  if (!token) {
    throw new ServiceError("UNAUTHENTICATED", "未登录", 401);
  }

  const claims = await verifyFormalSessionToken(token);
  if (!claims) {
    throw new ServiceError("UNAUTHENTICATED", "登录已失效", 401);
  }

  const user = await prisma.user.findUnique({
    where: { id: claims.userId },
    select: {
      id: true,
      eventId: true,
      role: true,
      status: true,
    },
  });
  if (!user) {
    throw new ServiceError("ACCOUNT_NOT_PROVISIONED", "账号未预置", 401);
  }
  if (user.eventId !== claims.eventId) {
    throw new ServiceError("UNAUTHENTICATED", "登录事件无效", 401);
  }
  if (user.status === "ARCHIVED") {
    throw new ServiceError("ACCOUNT_ARCHIVED", "账号已归档", 403);
  }

  return {
    id: user.id,
    eventId: user.eventId,
    role: user.role,
    status: "ACTIVE",
  };
}

export async function requireAdmin(): Promise<ActiveUser> {
  const user = await requireActiveUser();
  if (user.role !== "ADMIN") {
    throw new ServiceError("FORBIDDEN", "需要管理员权限", 403);
  }
  return user;
}
