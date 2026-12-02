import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { expect, test } from "vitest";
import { processScreenshot } from "./process";
import { MAX_SCREENSHOT_BYTES, SCREENSHOT_FORMAT_ERROR, SCREENSHOT_SIZE_ERROR } from "./upload";

async function fixture(name: string) {
  return new Uint8Array(await readFile(new URL(`../../../test/fixtures/screenshots/${name}`, import.meta.url)));
}

test.each([
  ["shot.png", 8, 4],
  ["gps.jpg", 8, 4],
  ["animated.gif", 2, 2],
  ["shot.avif", 8, 4],
  ["large.png", 4000, 2000],
] as const)("converts %s into a still WebP without metadata", async (name, width, height) => {
  const input = await fixture(name);
  const metadata = await sharp(input, { animated: true }).metadata();
  if (name === "gps.jpg") {
    // The fixture's little-endian EXIF contains the GPS IFD pointer (tag 0x8825).
    expect(metadata.exif?.includes(Buffer.from("2588040001000000", "hex"))).toBe(true);
  }
  if (name === "animated.gif") expect(metadata.pages).toBe(2);
  const result = await processScreenshot(new File([input], name));
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  const output = await sharp(result.bytes).metadata();
  expect(output).toMatchObject({ format: "webp", width, height, space: "srgb" });
  expect(output.pages ?? 1).toBe(1);
  expect(output.exif).toBeUndefined();
  expect(output.icc).toBeUndefined();
});

test.each(["renamed.png", "rejected.svg", "truncated.png", "too-many-pixels.png"])("rejects %s", async (name) => {
  expect(await processScreenshot(new File([await fixture(name)], name))).toEqual({ ok: false, error: SCREENSHOT_FORMAT_ERROR });
});

test("asks users to export HEIC to PNG or JPEG", async () => {
  expect(await processScreenshot(new File([await fixture("heic-header.bin")], "shot.heic"))).toEqual({
    ok: false, error: "export your HEIC screenshot as PNG or JPEG",
  });
});

test("checks the size before decoding", async () => {
  expect(await processScreenshot(new File([], "empty.png"))).toEqual({ ok: false, error: SCREENSHOT_FORMAT_ERROR });
  expect(await processScreenshot(new File([new Uint8Array(MAX_SCREENSHOT_BYTES + 1)], "big.png"))).toEqual({
    ok: false, error: SCREENSHOT_SIZE_ERROR,
  });
});
