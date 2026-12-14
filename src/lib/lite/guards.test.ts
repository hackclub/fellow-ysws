import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
const session = vi.hoisted(() => ({ user: null as null | { id: string; isAdmin: boolean } }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => session.user }));
vi.mock("@/lib/auth/guards", () => ({ assertAdmin: vi.fn(), requireUserForAction: vi.fn(), ForbiddenError: class extends Error {} }));
const participant = vi.hoisted(() => ({ row: null as null | { userId: string; timezone: string } }));
vi.mock("./participants", () => ({ getParticipant: async () => participant.row }));
const lite = vi.hoisted(() => ({ on: true }));
vi.mock("./config", () => ({
  requireLite: () => {
    if (!lite.on) throw new Error("NOT_FOUND");
  },
}));

const { requireLiteAdmin, requireLiteParticipant, requireLiteUser } = await import("./guards");

beforeEach(() => {
  session.user = null;
  participant.row = null;
  lite.on = true;
});

describe("Lite page guards", () => {
  it("send a signed-out visitor to Lite's own sign-in, returning to the page", async () => {
    await expect(requireLiteUser("/projects/new")).rejects.toThrow("REDIRECT /auth/start?next=%2Fprojects%2Fnew");
    await expect(requireLiteParticipant("/dashboard")).rejects.toThrow("REDIRECT /auth/start?next=%2Fdashboard");
    await expect(requireLiteAdmin("/admin/rate")).rejects.toThrow("REDIRECT /auth/start?next=%2Fadmin%2Frate");
  });

  it("send someone who hasn't joined to the join step", async () => {
    session.user = { id: "u1", isAdmin: false };
    await expect(requireLiteParticipant("/dashboard")).rejects.toThrow("REDIRECT /join?next=%2Fdashboard");
    participant.row = { userId: "u1", timezone: "UTC" };
    expect(await requireLiteParticipant("/dashboard")).toEqual({ user: session.user, participant: participant.row });
  });

  it("give a non-admin not found on admin pages, and let an admin in", async () => {
    session.user = { id: "u1", isAdmin: false };
    await expect(requireLiteAdmin()).rejects.toThrow("NOT_FOUND");
    session.user = { id: "u2", isAdmin: true };
    expect(await requireLiteAdmin()).toBe(session.user);
  });

  it("are not found for everyone while Lite is switched off", async () => {
    lite.on = false;
    session.user = { id: "u2", isAdmin: true };
    await expect(requireLiteUser("/dashboard")).rejects.toThrow("NOT_FOUND");
    await expect(requireLiteAdmin()).rejects.toThrow("NOT_FOUND");
  });
});
