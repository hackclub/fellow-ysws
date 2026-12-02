"use client";

import { Field } from "@/components/ui";
import {
  MAX_SCREENSHOT_BYTES,
  SCREENSHOT_FORMAT_ERROR,
  SCREENSHOT_SIZE_ERROR,
  SCREENSHOT_TYPES,
} from "@/lib/screenshots/upload";

export function screenshotSelectionError(file: File | null): string | undefined {
  if (!file) return undefined;
  if (file.size > MAX_SCREENSHOT_BYTES) return SCREENSHOT_SIZE_ERROR;
  if (/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name)) return "export your HEIC screenshot as PNG or JPEG";
  if (!file.size || (file.type && !SCREENSHOT_TYPES.split(",").includes(file.type))) return SCREENSHOT_FORMAT_ERROR;
}

export function ScreenshotField({
  currentUrl,
  keeping,
  error,
  onChange,
}: {
  currentUrl?: string | null;
  keeping: boolean;
  error?: string;
  onChange: (file: File | null) => void;
}) {
  return (
    <div className="stack-sm">
      {currentUrl && (
        <a href={currentUrl} target="_blank" rel="noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={currentUrl} alt="Current project screenshot" width={240} style={{ height: "auto", maxWidth: "100%" }} />
        </a>
      )}
      <Field
        type="file"
        name="screenshot"
        label="Screenshot of your project"
        hint={keeping ? "Choose a file to replace your current screenshot." : "PNG, JPEG, WebP, AVIF or GIF, up to 8 MB."}
        accept={SCREENSHOT_TYPES}
        required={!keeping}
        error={error}
        onChange={(event) => onChange(event.currentTarget.files?.[0] ?? null)}
      />
    </div>
  );
}
