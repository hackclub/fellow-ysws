import Link from "next/link";
import { notFound } from "next/navigation";
import { requireLite } from "@/lib/lite/config";
import { publicProject } from "@/lib/lite/public";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  requireLite();
  const project = await publicProject((await params).slug);
  return { title: project ? `${project.name} — Hack Club Fellows Lite` : "Hack Club Fellows Lite" };
}

const date = (d: Date) => d.toLocaleDateString("en-US", { dateStyle: "long" });

/** Anyone can open this. It only ever shows approved ships and the journal entries they paid. */
export default async function PublicProjectPage({ params }: Props) {
  requireLite();
  const project = await publicProject((await params).slug);
  if (!project) notFound();
  return (
    <main className="container page">
      <Link href="/" className="text-link small">
        ← All projects
      </Link>
      <div className="stack-sm">
        <h1>{project.name}</h1>
        <p className="small muted" data-testid="public-owner">
          by {project.ownerFirstName}
        </p>
      </div>
      <p style={{ whiteSpace: "pre-wrap" }}>{project.description}</p>
      {project.ships.map((s) => (
        <section key={s.number} className="stack" aria-labelledby={`ship-${s.number}`} data-testid="public-ship">
          <h2 id={`ship-${s.number}`}>
            Ship #{s.number} <span className="small muted">· {date(s.approvedAt)}</span>
          </h2>
          {s.screenshotUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={s.screenshotUrl} alt={`Screenshot of ship #${s.number}`} style={{ maxWidth: "100%", height: "auto" }} />
          )}
          <p style={{ whiteSpace: "pre-wrap" }}>{s.description}</p>
          <p className="small">
            <a href={s.playableUrl} className="text-link" rel="noopener noreferrer nofollow ugc" target="_blank">
              Try it
            </a>{" "}
            ·{" "}
            <a href={s.codeUrl} className="text-link" rel="noopener noreferrer nofollow ugc" target="_blank">
              Code
            </a>
          </p>
          {s.journal.length > 0 && (
            <div className="stack">
              <h3 className="field-label">Business journal</h3>
              {s.journal.map((j, i) => (
                <div key={`${j.day}-${i}`} className="stack-sm">
                  <p className="small muted" style={{ margin: 0 }}>
                    {j.day} · {j.minutes} min
                  </p>
                  <p className="lite-journal">{j.text}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      ))}
    </main>
  );
}
