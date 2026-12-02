export const SCREENSHOT_TYPES = "image/png,image/jpeg,image/webp,image/avif,image/gif";
export const MAX_SCREENSHOT_BYTES = 8 * 1024 * 1024;
export const SCREENSHOT_FORMAT_ERROR = "upload a png, jpeg, webp, avif or gif screenshot";
export const SCREENSHOT_SIZE_ERROR = "keep your screenshot under 8 MB";
export const SCREENSHOT_REQUIRED = "add a screenshot of your project";
export const SCREENSHOT_UNAVAILABLE = "screenshot uploads aren't available right now, try again later";

/**
 * The uploaded screenshot, or null when none was chosen. An empty file input arrives as a 0-byte file
 * (named "" or, through server actions, "undefined"), which means "keep the current one".
 */
export function screenshotFromForm(form: FormData): File | null {
  const value = form.get("screenshot");
  return value instanceof File && value.size > 0 ? value : null;
}
