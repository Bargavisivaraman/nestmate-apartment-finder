import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// POST /api/ai/icebreaker drafts a first message to a roommate match. These
// tests force the deterministic local generator (no OPENAI_API_KEY) so the
// route must work with no key and never leak raw profile data.

const authMock = vi.fn();
vi.mock("@/lib/auth", () => ({
  auth: (...args: unknown[]) => authMock(...args),
}));

const findUnique = vi.fn();
vi.mock("@/lib/prisma", () => ({
  prisma: {
    roommateProfile: {
      findUnique: (...args: unknown[]) => findUnique(...args),
    },
  },
}));

// Reload the route (and @/lib/ai) with the API key blanked so the OpenAI
// client is never constructed and the local fallback path runs.
async function loadRoute() {
  vi.resetModules();
  vi.stubEnv("OPENAI_API_KEY", "");
  return await import("@/app/api/ai/icebreaker/route");
}

afterEach(() => vi.unstubAllEnvs());

function postRequest(body: unknown): Request {
  return new Request("http://test.local/api/ai/icebreaker", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const myProfile = {
  id: "p1",
  userId: "u1",
  budgetMin: 800,
  budgetMax: 2000,
  cleanliness: 4,
  sleepSchedule: "EARLY_BIRD",
  social: 3,
  smoking: false,
  pets: false,
  interests: "cooking, hiking, movies",
  city: "Austin",
  bio: null,
  gender: null,
};

const matchProfile = {
  ...myProfile,
  id: "p2",
  userId: "u2",
  interests: "hiking, movies, yoga",
  user: { name: "Jordan Lee" },
};

beforeEach(() => {
  authMock
    .mockReset()
    .mockResolvedValue({ user: { id: "u1", name: "Bargavi", email: "u1@test.dev", role: "USER" } });
  findUnique
    .mockReset()
    .mockImplementation(async ({ where }: { where: { userId: string } }) => {
      if (where.userId === "u1") return myProfile;
      if (where.userId === "u2") return matchProfile;
      return null;
    });
});

describe("POST /api/ai/icebreaker", () => {
  it("returns 401 without a session", async () => {
    authMock.mockResolvedValue(null);
    const { POST } = await loadRoute();
    const res = await POST(postRequest({ matchUserId: "u2" }));
    expect(res.status).toBe(401);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid body", async () => {
    const { POST } = await loadRoute();
    const res = await POST(postRequest({}));
    expect(res.status).toBe(400);
  });

  it("returns 404 when the match profile is missing", async () => {
    const { POST } = await loadRoute();
    const res = await POST(postRequest({ matchUserId: "u-missing" }));
    expect(res.status).toBe(404);
  });

  it("returns 404 when the caller has no roommate profile yet", async () => {
    findUnique.mockImplementation(
      async ({ where }: { where: { userId: string } }) =>
        where.userId === "u2" ? matchProfile : null,
    );
    const { POST } = await loadRoute();
    const res = await POST(postRequest({ matchUserId: "u2" }));
    expect(res.status).toBe(404);
  });

  it("returns a non-empty local draft and no raw profile data", async () => {
    const { POST } = await loadRoute();
    const res = await POST(postRequest({ matchUserId: "u2" }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.source).toBe("local");
    expect(typeof data.message).toBe("string");
    expect(data.message.length).toBeGreaterThan(0);
    // Only the drafted text and its source — never profile fields.
    expect(Object.keys(data).sort()).toEqual(["message", "source"]);
    // Never reveal budget numbers.
    expect(data.message).not.toMatch(/\$|800|2000/);
  });

  it("mentions a shared interest when one exists", async () => {
    const { POST } = await loadRoute();
    const res = await POST(postRequest({ matchUserId: "u2" }));
    const data = await res.json();
    // Shared interests between the two profiles are hiking and movies.
    expect(data.message.toLowerCase()).toMatch(/hiking|movies/);
  });

  it("rejects drafting an intro to yourself", async () => {
    const { POST } = await loadRoute();
    const res = await POST(postRequest({ matchUserId: "u1" }));
    expect(res.status).toBe(400);
  });
});
