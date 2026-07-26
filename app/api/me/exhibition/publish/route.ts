import { NextResponse } from "next/server";
import { verifyStudentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  isValidExhibitionAnswers,
  isValidWordList,
  normalizeAnswers,
  normalizeWords,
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
      exhibitionCompleted: true,
    },
  });
  if (!person?.exhibitionCompleted) {
    return NextResponse.json({ error: "请先完成展览" }, { status: 400 });
  }
  if (
    !isValidWordList(person.habitatWords) ||
    !isValidWordList(person.selfWords) ||
    person.habitatWords.length === 0 ||
    person.selfWords.length === 0 ||
    !isValidExhibitionAnswers(person.exhibitionAnswers ?? {})
  ) {
    return NextResponse.json({ error: "展览内容无效" }, { status: 400 });
  }

  const publishedAt = new Date();
  await prisma.person.update({
    where: { id: session.personId },
    data: {
      exhibitionPublishedData: {
        version: 1,
        habitatWords: normalizeWords(person.habitatWords),
        selfWords: normalizeWords(person.selfWords),
        answers: normalizeAnswers(person.exhibitionAnswers ?? {}),
      },
      exhibitionPublishedAt: publishedAt,
    },
  });

  return NextResponse.json({ ok: true, publishedAt: publishedAt.toISOString() });
}
