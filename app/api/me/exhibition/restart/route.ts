import { NextResponse } from "next/server";
import { verifyStudentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST() {
  const session = await verifyStudentSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await prisma.person.update({
    where: { id: session.personId },
    data: {
      exhibitionStep: 0,
      exhibitionCompleted: false,
    },
  });

  return NextResponse.json({ ok: true });
}
