import Link from "next/link";
import { Accordion } from "@/components/Accordion";
import { Panel } from "@/components/ui";
import { flowEnd, flowPaths, flowStart, liteFaq, SIGNUP_FLOOR, signupLine, slackPill, type FlowStep } from "@/content/lite-landing";
import { getCurrentUser } from "@/lib/auth/session";
import { requireLite } from "@/lib/lite/config";
import { publicProjects } from "@/lib/lite/public";
import { countSignups } from "@/lib/lite/signups";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function Step({ step }: { step: FlowStep }) {
  return (
    <li>
      <Panel className="card lite-step">
        <span className="card-eyebrow">Step {step.n}</span>
        <span className="card-title">{step.title}</span>
        <p className="small">{step.body}</p>
      </Panel>
    </li>
  );
}

const excerpt = (text: string) => (text.length > 140 ? `${text.slice(0, 137).trimEnd()}…` : text);

// The page runs in the order a newcomer asks: what is this, how does it work, who's doing it, what about…
export default async function LiteHome({ searchParams }: Props) {
  requireLite();
  const [q, user, projects, signups] = await Promise.all([searchParams, getCurrentUser(), publicProjects(), countSignups()]);
  const start = user ? (
    <Link href="/dashboard" className="button">
      Go to your dashboard
    </Link>
  ) : (
    <a href="/auth/start?next=/dashboard" className="button">
      Start a project
    </a>
  );

  return (
    <main className="container page">
      {q.signin === "failed" && (
        <p className="notice" role="alert">
          sign-in didn&apos;t work. try again.
        </p>
      )}

      <section className="stack lite-hero" aria-labelledby="hero">
        <h1 id="hero">
          the realest thing you can do is start a <em>business</em>
        </h1>
        <div>
          <a href={slackPill.href} className="lite-pill" data-testid="slack-pill">
            <span>{slackPill.before}</span>
            <span className="lite-faces" aria-hidden="true">
              {slackPill.faces.map((src) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={src} src={src} alt="" width={36} height={36} decoding="async" />
              ))}
              <span className="lite-faces-count">{slackPill.count}</span>
            </span>
            <span className="visually-hidden">{slackPill.count}</span>
            <span>{slackPill.after}</span>
          </a>
        </div>
        {/* Counted when the page is rendered: it changes on a reload, never while you watch. */}
        {signups >= SIGNUP_FLOOR && (
          <p className="lite-signups" data-testid="signup-line">
            {signupLine.before} <strong>{signups.toLocaleString("en-US")}</strong> {signupLine.after}
          </p>
        )}
        <p className="lede">a free program for teenagers. no application.</p>
        <div className="lite-actions">
          {start}
          <a href="#how" className="text-link">
            How it works
          </a>
        </div>
      </section>

      <section className="stack" aria-labelledby="what" id="about" style={{ scrollMarginTop: 24 }}>
        <h2 id="what">What is Fellows Lite?</h2>
        <Panel className="stack lite-about">
          <p>
            Fellows Lite is a program where you build a project of your own and learn to think like the person running it. you
            don&apos;t need a company or a big idea, and you don&apos;t apply. you sign in and start.
          </p>
          <p>
            you earn coins for two kinds of work: <strong>the time you spend coding</strong>, and{" "}
            <strong>the time you spend on the business side</strong>, like talking to the people you&apos;re building for. show up
            every day and each hour is worth more. you&apos;re paid when you put a working version online.
          </p>
        </Panel>
      </section>

      <section className="stack" aria-labelledby="how-title" id="how" style={{ scrollMarginTop: 24 }}>
        <h2 id="how-title">How Fellows Lite works</h2>
        <p className="muted">two kinds of work count. do either one on any day, or both.</p>
        <div className="lite-flow">
          <ol className="lite-flow-col">
            {flowStart.map((s) => (
              <Step key={s.n} step={s} />
            ))}
          </ol>
          <div className="lite-flow-split">
            {flowPaths.map((path) => (
              <div key={path.label} className="stack-sm">
                <p className="lite-flow-label">
                  {path.label} <span className="small muted">· {path.blurb}</span>
                </p>
                <ol className="lite-flow-col">
                  {path.steps.map((s) => (
                    <Step key={s.n + s.title} step={s} />
                  ))}
                </ol>
              </div>
            ))}
          </div>
          <ol className="lite-flow-col">
            {flowEnd.map((s) => (
              <Step key={s.n} step={s} />
            ))}
          </ol>
        </div>
        <div style={{ justifySelf: "center" }}>{start}</div>
      </section>

      <section className="stack" aria-labelledby="projects" id="projects" style={{ scrollMarginTop: 24 }}>
        <h2 id="projects">Projects</h2>
        {projects.length === 0 ? (
          <p className="muted">nothing has shipped yet. the first approved projects will show up here, with what their makers learned along the way.</p>
        ) : (
          <>
            <p className="muted">real projects, shipped by people in the program.</p>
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
                    by {p.ownerFirstName} · {p.ships.length} ship{p.ships.length === 1 ? "" : "s"}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="stack" aria-labelledby="faq-title" id="faq" style={{ scrollMarginTop: 24 }}>
        <h2 id="faq-title">FAQ</h2>
        <Accordion entries={liteFaq} />
      </section>
    </main>
  );
}
