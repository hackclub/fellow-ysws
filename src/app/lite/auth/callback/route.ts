import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { finishLiteSignIn } from "@/lib/lite/auth";
import { requireLite } from "@/lib/lite/config";

export async function GET(req: NextRequest) {
  requireLite();
  let to = "/?signin=failed";
  try {
    to = await finishLiteSignIn(req.nextUrl.searchParams);
  } catch (e) {
    console.error("Fellows Lite sign-in failed", e instanceof Error ? e.message : e);
  }
  redirect(to);
}
