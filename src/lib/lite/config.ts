import "server-only";
import { notFound } from "next/navigation";
import { env } from "@/lib/env";

/** Fellows Lite's own address without a trailing slash, or null while Lite is switched off. */
export function liteUrl(): string | null {
  return env().LITE_APP_URL?.replace(/\/$/, "") ?? null;
}

/** For Lite route handlers and pages: a belt to the proxy's braces. Lite off means not found. */
export function requireLite(): string {
  const url = liteUrl();
  if (!url) notFound();
  return url;
}

/** Hosts a Lapse link may be on. */
export function lapseHosts(): string[] {
  return env()
    .LITE_LAPSE_HOSTS.split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}
