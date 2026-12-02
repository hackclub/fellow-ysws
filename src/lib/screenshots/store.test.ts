import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { resetEnvCache } from "@/lib/env";
import { putScreenshot, screenshotStoreConfig, screenshotUrl } from "./store";

const send = vi.hoisted(() => vi.fn());
vi.mock("@aws-sdk/client-s3", async (importOriginal) => ({
  ...await importOriginal<typeof import("@aws-sdk/client-s3")>(),
  S3Client: class {
    send = send;
    destroy() {}
  },
}));

const config = {
  R2_ACCOUNT_ID: "account",
  R2_ACCESS_KEY_ID: "access",
  R2_SECRET_ACCESS_KEY: "secret",
  R2_BUCKET: "bucket",
  R2_PUBLIC_URL: "https://screenshots.example///",
};

beforeEach(() => {
  for (const [key, value] of Object.entries(config)) vi.stubEnv(key, value);
  vi.stubEnv("R2_ENDPOINT", undefined);
  resetEnvCache();
  send.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvCache();
});

test.each(Object.keys(config))("requires %s without an endpoint override", (key) => {
  vi.stubEnv(key, undefined);
  expect(screenshotStoreConfig()).toBeNull();
});

test("builds public URLs independently of upload credentials", () => {
  vi.stubEnv("R2_ACCESS_KEY_ID", undefined);
  expect(screenshotUrl("screenshots/image.webp")).toBe("https://screenshots.example/screenshots/image.webp");
  expect(screenshotUrl()).toBeNull();
});

test("writes public WebP objects to unique UUID keys", async () => {
  const bytes = Buffer.from("fixture content");
  const first = await putScreenshot(bytes);
  const second = await putScreenshot(bytes);
  expect(first).toMatch(/^screenshots\/[a-f0-9-]{36}\.webp$/);
  expect(second).toMatch(/^screenshots\/[a-f0-9-]{36}\.webp$/);
  expect(second).not.toBe(first);
  expect(send.mock.calls[0][0].input).toMatchObject({
    Bucket: "bucket", Key: first, Body: bytes, ContentType: "image/webp",
    CacheControl: "public, max-age=31536000, immutable",
  });
});
