import { NextResponse } from "next/server";
import { verifyStudentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  isValidExhibitionAnswers,
  isValidWordList,
  MAX_EXHIBITION_STEP,
} from "@/lib/exhibition";

export async function POST() {
  const session = await verifyStudentSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const person = await prisma.person.findUnique({
    where: { id: session.personId },
    select: {
      habitatWords: true,
      selfWords: true,
      exhibitionAnswers: true,
    },
  });
  if (
    !person ||
    !isValidWordList(person.habitatWords) ||
    !isValidWordList(person.selfWords) ||
    person.habitatWords.length === 0 ||
    person.selfWords.length === 0 ||
    !isValidExhibitionAnswers(person.exhibitionAnswers ?? {})
  ) {
    return NextResponse.json(
      { error: "请先完成展览内容" },
      { status: 400 }
    );
  }

  const exhibition = await prisma.person.update({
    where: { id: session.personId },
    select: {
      exhibitionStep: true,
      exhibitionCompleted: true,
      exhibitionPublishedAt: true,
    },
    data: {
      exhibitionStep: MAX_EXHIBITION_STEP,
      exhibitionCompleted: true,
    },
  });

  return NextResponse.json({ ok: true, exhibition });
}
