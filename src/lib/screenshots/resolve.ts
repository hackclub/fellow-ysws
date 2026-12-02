import "server-only";
import { processScreenshot } from "./process";
import { deleteScreenshot, putScreenshot, screenshotStoreConfig } from "./store";
import { SCREENSHOT_UNAVAILABLE } from "./upload";

export async function prepareScreenshot(file: File | null): Promise<
  { ok: true; uploaded: string | null } | { ok: false; error: string }
> {
  if (!screenshotStoreConfig()) return { ok: false, error: SCREENSHOT_UNAVAILABLE };
  if (!file) return { ok: true, uploaded: null };
  const result = await processScreenshot(file);
  if (!result.ok) return result;
  try {
    return { ok: true, uploaded: await putScreenshot(result.bytes) };
  } catch (error) {
    console.error("Screenshot upload failed", error);
    return { ok: false, error: SCREENSHOT_UNAVAILABLE };
  }
}

export async function cleanupScreenshot<T extends { ok: boolean }>(
  uploaded: string | null,
  persist: () => Promise<T>,
): Promise<T> {
  let saved = false;
  try {
    const result = await persist();
    saved = result.ok;
    return result;
  } finally {
    if (uploaded && !saved) {
      try {
        await deleteScreenshot(uploaded);
      } catch (error) {
        console.error("Screenshot cleanup failed", error);
      }
    }
  }
}
