import Link from "next/link";
import { redirect } from "next/navigation";
import { verifyStudentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import MeEditForm from "./MeEditForm";
import FavoritesList from "./FavoritesList";
import LogoutButton from "./LogoutButton";

interface PageImage {
  id: string;
  url: string;
  sort: number;
}

interface PagePerson {
  id: string;
  code: string;
  englishName: string | null;
  chineseName: string | null;
  grade: string | null;
  bio: string | null;
  avatarUrl: string | null;
  images: PageImage[];
}

export default async function MePage() {
  const session = await verifyStudentSession();
  if (!session) {
    redirect("/?next=/me");
  }

  const person = await prisma.person.findUnique({
    where: { id: session.personId },
    include: {
      images: {
        where: { hidden: false },
        orderBy: { sort: "asc" },
      },
    },
  });

  if (!person) {
    redirect("/?next=/me");
  }

  const personData: PagePerson = {
    id: person.id,
    code: person.code,
    englishName: person.englishName,
    chineseName: person.chineseName,
    grade: person.grade,
    bio: person.bio,
    avatarUrl: person.avatarUrl,
    images: person.images.map((image) => ({
      id: image.id,
      url: image.url,
      sort: image.sort,
    })),
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-stone-50 to-stone-100 px-4 py-8">
      <div className="mx-auto max-w-md">
        <MeEditForm person={personData} />
        <Link
          href="/me/exhibition"
          className="mt-6 flex items-center justify-between rounded-2xl bg-[#ff5311] px-5 py-4 font-semibold text-white shadow-sm transition-transform hover:-translate-y-0.5"
        >
          <span>
            <span className="block text-base">设计我的展览</span>
            <span className="mt-0.5 block text-xs font-normal text-white/80">
              {person.exhibitionCompleted ? "继续预览、编辑或发布" : "创建你的第一场 MSA 展览"}
            </span>
          </span>
          <span aria-hidden="true" className="text-xl">→</span>
        </Link>
        <div className="mt-6">
          <FavoritesList />
        </div>
        <LogoutButton />
      </div>
    </div>
  );
}
