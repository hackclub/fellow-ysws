import { redirect } from "next/navigation";
import { liteSignOut } from "@/lib/lite/auth";

export async function POST() {
  await liteSignOut();
  redirect("/");
}
