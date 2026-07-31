import { NextRequest, NextResponse } from "next/server";
import { verifyAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createRequestId, failure } from "@/lib/contracts";
import { decideAccountDeletion } from "@/lib/domain/account-lifecycle";

export async function GET() {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const persons = await prisma.person.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      code: true,
      englishName: true,
      chineseName: true,
      grade: true,
      username: true,
      role: true,
      groupName: true,
      day1SubmittedAt: true,
      day3SubmittedAt: true,
      updatedAt: true,
      hidden: true,
      published: true,
      images: {
        orderBy: { sort: "asc" },
        select: {
          id: true,
          url: true,
          hidden: true,
          sort: true,
        },
      },
    },
  });

  return NextResponse.json({ persons });
}

export async function PATCH(request: NextRequest) {
  if (!(await verifyAdminSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body" }, { status: 400 }); }
  if (typeof body.id !== "string") return NextResponse.json({ error: "id required" }, { status: 400 });
  const role = body.role === "SENIOR" || body.role === "ADMIN" ? body.role : "LEARNER";
  const chineseName = typeof body.chineseName === "string" ? body.chineseName.trim().slice(0, 40) : undefined;
  const groupName = typeof body.groupName === "string" ? body.groupName.trim().slice(0, 40) || null : undefined;
  const person = await prisma.person.update({ where: { id: body.id }, data: { role, ...(chineseName !== undefined && { chineseName }), ...(groupName !== undefined && { groupName }) }, select: { id: true, chineseName: true, role: true, groupName: true } });
  return NextResponse.json({ ok: true, person });
}

export async function DELETE() {
  const requestId = createRequestId();

  if (!(await verifyAdminSession())) {
    return NextResponse.json(
      failure("UNAUTHENTICATED", "未登录", requestId),
      { status: 401 },
    );
  }

  const decision = decideAccountDeletion();
  return NextResponse.json(
    failure(
      decision.code,
      "当前账号模型不支持安全归档，已拒绝物理删除",
      requestId,
    ),
    { status: 403 },
  );
}
