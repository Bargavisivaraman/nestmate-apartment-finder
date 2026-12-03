import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { draftIcebreaker } from "@/lib/ai";
import { calculateCompatibility, type RoommatePrefs } from "@/lib/compatibility";

const schema = z.object({ matchUserId: z.string().min(1) });

// Friendly phrases for strong non-budget compatibility factors. Budget is
// deliberately excluded so the draft can never surface budget information.
const HIGHLIGHT_PHRASES: Record<string, string> = {
  Cleanliness: "similar cleanliness standards",
  "Sleep schedule": "compatible sleep schedules",
  "Social style": "a matching social style",
  Lifestyle: "aligned lifestyle preferences",
};

function toPrefs(p: {
  budgetMin: number;
  budgetMax: number;
  cleanliness: number;
  sleepSchedule: string;
  social: number;
  smoking: boolean;
  pets: boolean;
  interests: string;
  city: string | null;
}): RoommatePrefs {
  return {
    budgetMin: p.budgetMin,
    budgetMax: p.budgetMax,
    cleanliness: p.cleanliness,
    sleepSchedule: p.sleepSchedule,
    social: p.social,
    smoking: p.smoking,
    pets: p.pets,
    interests: p.interests,
    city: p.city,
  };
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }
  const { matchUserId } = parsed.data;
  if (matchUserId === session.user.id) {
    return NextResponse.json(
      { error: "Pick another user to introduce yourself to." },
      { status: 400 },
    );
  }

  const [mine, match] = await Promise.all([
    prisma.roommateProfile.findUnique({ where: { userId: session.user.id } }),
    prisma.roommateProfile.findUnique({
      where: { userId: matchUserId },
      include: { user: { select: { name: true } } },
    }),
  ]);
  if (!mine) {
    return NextResponse.json(
      { error: "Create your roommate profile first." },
      { status: 404 },
    );
  }
  if (!match) {
    return NextResponse.json(
      { error: "Match profile not found." },
      { status: 404 },
    );
  }

  const compatibility = calculateCompatibility(toPrefs(mine), toPrefs(match));
  const highlights = compatibility.factors
    .filter((f) => f.label !== "Budget" && f.score >= 75)
    .map((f) => HIGHLIGHT_PHRASES[f.label])
    .filter(Boolean);

  const result = await draftIcebreaker({
    senderName: session.user.name ?? "",
    matchName: match.user?.name ?? "",
    sharedInterests: compatibility.sharedInterests,
    highlights,
  });

  // Return only the drafted text — never raw profile data.
  return NextResponse.json({ message: result.message, source: result.source });
}
