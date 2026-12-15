import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { startLiteSignIn } from "@/lib/lite/auth";

export async function GET(req: NextRequest) {
  redirect(await startLiteSignIn(req.nextUrl.searchParams.get("next")));
}
