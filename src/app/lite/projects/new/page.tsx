import Link from "next/link";
import { ProjectForm } from "@/components/lite/ProjectForm";
import { projectsStateFor } from "@/lib/hackatime-projects";
import { requireLiteParticipant } from "@/lib/lite/guards";

export const metadata = { title: "New project — Hack Club Fellows Lite" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function NewProjectPage({ searchParams }: Props) {
  const { user } = await requireLiteParticipant("/projects/new");
  const q = await searchParams;
  const projects = await projectsStateFor(user.id, typeof q.hackatime === "string" ? q.hackatime : undefined, { all: true });
  return (
    <main className="container page narrow">
      <Link href="/dashboard" className="text-link small">
        ← Dashboard
      </Link>
      <h1>
        Start a <em>project</em>.
      </h1>
      {projects.status === "not_connected" && (
        <div className="stack" data-testid="lite-connect">
          <p>
            {projects.denied
              ? "hackatime wasn't connected. we need it to see which project you're building in."
              : projects.failed
                ? "connecting hackatime didn't work. try again."
                : "first, connect hackatime so you can pick the project you're building in."}
          </p>
          <div>
            <a href="/auth/hackatime/start?next=/projects/new" className="button">
              Connect Hackatime
            </a>
          </div>
        </div>
      )}
      {projects.status === "error" && (
        <div className="stack">
          <p className="notice" role="alert">
            {projects.message}
          </p>
          <div>
            <a href="/auth/hackatime/start?next=/projects/new" className="button">
              Reconnect Hackatime
            </a>
          </div>
        </div>
      )}
      {projects.status === "ok" &&
        (projects.projects.length === 0 ? (
          <p className="notice" role="status">
            you don&apos;t have a hackatime project with any time on it yet. code for a few minutes with hackatime running, then come back.
          </p>
        ) : (
          <ProjectForm mode="create" hackatimeProjects={projects.projects} />
        ))}
    </main>
  );
}
