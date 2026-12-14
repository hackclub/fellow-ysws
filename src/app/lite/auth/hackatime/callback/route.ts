import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { finishLiteHackatime } from "@/lib/lite/auth";
import { requireLite } from "@/lib/lite/config";

export async function GET(req: NextRequest) {
  requireLite();
  redirect(await finishLiteHackatime(req.nextUrl.searchParams));
}
