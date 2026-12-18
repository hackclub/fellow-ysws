import { redirect } from "next/navigation";
import { START_PROJECT } from "@/lib/lite/garage/room";
import { requireLiteParticipant } from "@/lib/lite/guards";

/**
 * Where a project used to be started. That happens at the garage's packing table now, so the old
 * address leads there.
 */
export default async function NewProjectPage() {
  await requireLiteParticipant(START_PROJECT);
  redirect(START_PROJECT);
}
