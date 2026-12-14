import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { startLiteHackatime } from "@/lib/lite/auth";

export async function GET(req: NextRequest) {
  redirect(await startLiteHackatime(req.nextUrl.searchParams.get("next")));
}
