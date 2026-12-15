import Link from "next/link";
import { connection } from "next/server";
import { requireLite } from "@/lib/lite/config";
import { publicProjects } from "@/lib/lite/public";

export const metadata = { title: "Projects — Hack Club Fellows Lite" };

const excerpt = (text: string) => (text.length > 140 ? `${text.slice(0, 137).trimEnd()}…` : text);

/** Every public Fellows Lite project, most recently approved first. Open to anyone, signed in or not. */
export default async function LiteProjects() {
  requireLite();
  // The list changes as ships are approved, so it is read on every request. Without this the build
  // tries to draw the page ahead of time and waits on a database it can't reach.
  await connection();
  const projects = await publicProjects();
  return (
    <main className="container page">
      <h1>Projects</h1>
      {projects.length === 0 ? (
        <p className="muted">nothing has been released yet. the first approved projects will show up here, with what their makers learned along the way.</p>
      ) : (
        <>
          <p className="muted">real projects, released by people in the program.</p>
          <ul className="lite-grid" style={{ listStyle: "none", padding: 0, margin: 0 }} data-testid="lite-directory">
            {projects.map((p) => (
              <li key={p.slug} className="lite-card stack-sm">
                {p.latestScreenshotUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.latestScreenshotUrl} alt="" loading="lazy" />
                )}
                <Link href={`/p/${p.slug}`} className="text-link">
                  {p.name}
                </Link>
                <p className="small" style={{ margin: 0 }}>
                  {excerpt(p.description)}
                </p>
                <p className="small muted" style={{ margin: 0 }}>
                  by {p.ownerFirstName} · {p.ships.length} release{p.ships.length === 1 ? "" : "s"}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
