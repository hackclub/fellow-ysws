import "server-only";
import sharp from "sharp";
import { MAX_SCREENSHOT_BYTES, SCREENSHOT_FORMAT_ERROR, SCREENSHOT_SIZE_ERROR } from "./upload";

function imageFormat(bytes: Buffer) {
  if (bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) return "png";
  if (bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"))) return "jpeg";
  const header = bytes.toString("latin1", 0, 12);
  if (header.startsWith("GIF87a") || header.startsWith("GIF89a")) return "gif";
  if (header.startsWith("RIFF") && header.endsWith("WEBP")) return "webp";
  if (/^ftypavi[fs]$/.test(header.slice(4))) return "heif";
  if (/^ftyp(?:hei[cx]|hev[cx]|heif)$/.test(header.slice(4))) return "heic";
  return null;
}

export async function processScreenshot(file: File): Promise<
  { ok: true; bytes: Buffer } | { ok: false; error: string }
> {
  if (file.size > MAX_SCREENSHOT_BYTES) return { ok: false, error: SCREENSHOT_SIZE_ERROR };
  if (file.size === 0) return { ok: false, error: SCREENSHOT_FORMAT_ERROR };

  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    const format = imageFormat(bytes);
    if (format === "heic") return { ok: false, error: "export your HEIC screenshot as PNG or JPEG" };
    if (!format) return { ok: false, error: SCREENSHOT_FORMAT_ERROR };

    const image = sharp(bytes, { limitInputPixels: 50_000_000, animated: false, failOn: "error" });
    const metadata = await image.metadata();
    if (metadata.format !== format || (format === "heif" && metadata.compression !== "av1")) {
      return { ok: false, error: SCREENSHOT_FORMAT_ERROR };
    }
    return {
      ok: true,
      bytes: await image.rotate().resize(4000, 4000, {
        fit: "inside",
        withoutEnlargement: true,
      }).toColourspace("srgb").webp({ quality: 85 }).toBuffer(),
    };
  } catch {
    return { ok: false, error: SCREENSHOT_FORMAT_ERROR };
  }
}
