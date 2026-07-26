import { redirect } from "next/navigation";
import { verifyStudentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizeAnswers } from "@/lib/exhibition";
import ExhibitionDesigner from "../ExhibitionDesigner";

export default async function ExhibitionPage() {
  const session = await verifyStudentSession();
  if (!session) {
    redirect("/?next=/me/exhibition");
  }

  const person = await prisma.person.findUnique({
    where: { id: session.personId },
    select: {
      id: true,
      code: true,
      username: true,
      englishName: true,
      chineseName: true,
      grade: true,
      bio: true,
      avatarUrl: true,
      habitatWords: true,
      selfWords: true,
      exhibitionAnswers: true,
      exhibitionStep: true,
      exhibitionCompleted: true,
      exhibitionPublishedAt: true,
    },
  });

  if (!person) {
    redirect("/?next=/me/exhibition");
  }

  return (
    <ExhibitionDesigner
      person={{
        ...person,
        exhibitionAnswers: normalizeAnswers(person.exhibitionAnswers),
        exhibitionPublishedAt: person.exhibitionPublishedAt?.toISOString() ?? null,
      }}
    />
  );
}
