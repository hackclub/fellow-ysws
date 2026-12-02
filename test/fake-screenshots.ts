import { randomUUID } from "node:crypto";
import { vi } from "vitest";

const screenshotStore = vi.hoisted(() => ({
  screenshotStoreConfig: vi.fn(() => ({})),
  putScreenshot: vi.fn<(bytes: Buffer) => Promise<string>>(async () => `screenshots/${randomUUID()}.webp`),
  deleteScreenshot: vi.fn<(key: string) => Promise<void>>(async () => {}),
}));

vi.mock("@/lib/screenshots/store", async (original) => ({
  ...await original<typeof import("@/lib/screenshots/store")>(),
  ...screenshotStore,
}));

export { screenshotStore };
