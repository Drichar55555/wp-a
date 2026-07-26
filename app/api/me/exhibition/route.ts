import { NextRequest, NextResponse } from "next/server";
import { verifyStudentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  isValidExhibitionAnswers,
  isValidExhibitionStep,
  isValidWordList,
  normalizeAnswers,
  normalizeWords,
} from "@/lib/exhibition";

const ALLOWED_FIELDS = new Set([
  "habitatWords",
  "selfWords",
  "exhibitionAnswers",
  "step",
]);

export async function GET() {
  const session = await verifyStudentSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const exhibition = await prisma.person.findUnique({
    where: { id: session.personId },
    select: {
      habitatWords: true,
      selfWords: true,
      exhibitionAnswers: true,
      exhibitionStep: true,
      exhibitionCompleted: true,
      exhibitionPublishedAt: true,
    },
  });

  return NextResponse.json({ exhibition });
}

export async function PATCH(request: NextRequest) {
  const session = await verifyStudentSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Invalid request body");
    }
    body = parsed;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (Object.keys(body).some((key) => !ALLOWED_FIELDS.has(key))) {
    return NextResponse.json(
      { error: "Exhibition request contains unsupported fields" },
      { status: 400 }
    );
  }

  const { habitatWords, selfWords, exhibitionAnswers, step } = body;
  if (habitatWords !== undefined && !isValidWordList(habitatWords)) {
    return NextResponse.json({ error: "Invalid habitatWords" }, { status: 400 });
  }
  if (selfWords !== undefined && !isValidWordList(selfWords)) {
    return NextResponse.json({ error: "Invalid selfWords" }, { status: 400 });
  }
  if (
    exhibitionAnswers !== undefined &&
    !isValidExhibitionAnswers(exhibitionAnswers)
  ) {
    return NextResponse.json(
      { error: "Invalid exhibitionAnswers" },
      { status: 400 }
    );
  }
  if (step !== undefined && !isValidExhibitionStep(step)) {
    return NextResponse.json({ error: "Invalid exhibition step" }, { status: 400 });
  }

  const exhibition = await prisma.person.update({
    where: { id: session.personId },
    select: {
      habitatWords: true,
      selfWords: true,
      exhibitionAnswers: true,
      exhibitionStep: true,
      exhibitionCompleted: true,
      exhibitionPublishedAt: true,
    },
    data: {
      ...(habitatWords !== undefined && {
        habitatWords: normalizeWords(habitatWords),
      }),
      ...(selfWords !== undefined && { selfWords: normalizeWords(selfWords) }),
      ...(exhibitionAnswers !== undefined && {
        exhibitionAnswers: normalizeAnswers(exhibitionAnswers),
      }),
      ...(step !== undefined && { exhibitionStep: step }),
    },
  });

  return NextResponse.json({ ok: true, exhibition });
}
