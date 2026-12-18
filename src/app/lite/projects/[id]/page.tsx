import { notFound, redirect } from "next/navigation";
import { requireLiteParticipant } from "@/lib/lite/guards";
import { ownedProject } from "@/lib/lite/projects";

type Props = { params: Promise<{ id: string }> };

/**
 * Where a project used to have its own page. Everything it held is in the garage now, so the old
 * address leads there with this project shown. It only looks: the project the participant chose
 * to work on is not changed. Anyone but the owner gets a not-found page, as before.
 */
export default async function ProjectPage({ params }: Props) {
  const { id } = await params;
  const { user } = await requireLiteParticipant(`/projects/${id}`);
  if (!(await ownedProject(user.id, id))) notFound();
  redirect(`/hq?project=${id}`);
}
