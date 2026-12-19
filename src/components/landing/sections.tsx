// The sections both home pages are built from. Fellows Fund and Fellows Lite use the same pieces
// in the same order with different words (src/content/landing.tsx, lite-landing.tsx, compare.ts).
import type { ReactNode } from "react";
import { Panel } from "@/components/ui";
import { compareRows, coveredBy, hackClubDid, HACK_CLUB_LINE, PROGRAM_NAME, SLACK_URL, slackPill, type Program } from "@/content/compare";

export type LandingPhoto = { src: string | null; alt: string; label: string };
export type LandingStep = { eyebrow?: string; title: string; body: string };

/** "join (three faces)(100k+) teenagers who build, on slack", as one link to the Hack Club Slack. */
export function SlackPill({ source }: { source: string }) {
  return (
    <div>
      <a href={`${SLACK_URL}?utm_source=${source}`} className="landing-pill" data-testid="slack-pill">
        {/* The spaces are for screen readers: the pill is a flex row, so they take up no room. */}
        <span>{slackPill.before}</span>{" "}
        <span className="landing-faces" aria-hidden="true">
          {slackPill.faces.map((src) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt="" width={36} height={36} decoding="async" />
          ))}
          <span className="landing-faces-count">{slackPill.count}</span>
        </span>
        <span className="visually-hidden">{slackPill.count}</span>{" "}
        <span>{slackPill.after}</span>
      </a>
    </div>
  );
}

/** A photo, or a grey tile of the same shape with a label until the photo exists. */
function HeroPhoto({ photo }: { photo: LandingPhoto }) {
  if (photo.src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="landing-photo" src={photo.src} alt={photo.alt} data-testid="hero-photo" decoding="async" />;
  }
  return (
    <div className="landing-photo placeholder" data-testid="hero-photo">
      {photo.label}
    </div>
  );
}

export function Hero({
  eyebrow,
  headline,
  description,
  actions,
  deadline,
  source,
  photo,
  callout,
}: {
  eyebrow: string;
  headline: ReactNode;
  description: string;
  /** The primary button. "Join the Slack" and the pill are added after it. */
  actions: ReactNode;
  /** A line under the buttons, above the pill: when applications close. Left out when there is no deadline. */
  deadline?: string;
  /** Names this site in the Slack links, for Hack Club's own counting. */
  source: string;
  photo: LandingPhoto;
  /** The card about the other program. Left out when there is nothing to link to. */
  callout?: { eyebrow: string; body: ReactNode; note?: string };
}) {
  return (
    <section className="landing-hero" aria-labelledby="hero-title">
      <div className="landing-hero-text">
        <p className="landing-eyebrow">{eyebrow}</p>
        <h1 id="hero-title">{headline}</h1>
        <p className="lede">{description}</p>
        <div className="landing-actions">
          {actions}
          <a href={`${SLACK_URL}?utm_source=${source}`} className="button quiet">
            Join the Slack
          </a>
        </div>
        {deadline && (
          <p className="landing-eyebrow" data-testid="hero-deadline">
            {deadline}
          </p>
        )}
        <SlackPill source={source} />
      </div>
      <div className="landing-hero-side">
        <HeroPhoto photo={photo} />
        {callout && (
          <aside className="landing-callout" data-testid="hero-callout">
            <p className="landing-eyebrow">{callout.eyebrow}</p>
            <p>{callout.body}</p>
            {callout.note && <p className="small muted">{callout.note}</p>}
          </aside>
        )}
      </div>
    </section>
  );
}

export function WhyList({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="stack" aria-labelledby="why" id="why-section">
      <h2 id="why">{title}</h2>
      <ul className="bullets landing-bullets">{children}</ul>
    </section>
  );
}

export function HowItWorks({ steps, columns }: { steps: LandingStep[]; columns: 2 | 3 }) {
  return (
    <section className="stack landing-anchor" aria-labelledby="how-title" id="how">
      <h2 id="how-title">How it works:</h2>
      <ol className={columns === 2 ? "cards two" : "cards"}>
        {steps.map((step) => (
          <li key={step.title}>
            <Panel className="card">
              {step.eyebrow && <span className="card-eyebrow">{step.eyebrow}</span>}
              <span className={step.eyebrow ? "card-title" : "card-eyebrow landing-step-title"}>{step.title}</span>
              <p>{step.body}</p>
            </Panel>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The two programs side by side, with the page's own program in the first column. */
export function CompareTable({ first, children }: { first: Program; children?: ReactNode }) {
  const second: Program = first === "fund" ? "lite" : "fund";
  const title = first === "fund" ? "Fund or Lite?" : "Lite or Fund?";
  return (
    <section className="stack landing-anchor" aria-labelledby="compare-title" id="compare">
      <h2 id="compare-title">{title}</h2>
      <table className="landing-compare">
        <thead>
          <tr>
            <td />
            <th scope="col">{PROGRAM_NAME[first]}</th>
            <th scope="col">{PROGRAM_NAME[second]}</th>
          </tr>
        </thead>
        <tbody>
          {compareRows.map((row) => (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              <td data-program={PROGRAM_NAME[first]}>{row[first]}</td>
              <td data-program={PROGRAM_NAME[second]} className="other">
                {row[second]}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {children}
    </section>
  );
}

export function WhoIsBehind({ program }: { program: Program }) {
  return (
    <section className="stack" aria-labelledby="behind-title" id="behind">
      <h2 id="behind-title">Who is behind this?</h2>
      <p>
        {PROGRAM_NAME[program]} is run by {HACK_CLUB_LINE}. Hack Club builds community and gives grants so teenagers can make
        things.
      </p>
      <ul className="cards landing-did">
        {hackClubDid.map((d) => (
          <li key={d.href}>
            <a href={d.href} className="panel card landing-did-link">
              {d.text}
            </a>
          </li>
        ))}
      </ul>
      <p className="landing-eyebrow" data-testid="covered-by">
        As covered by{" "}
        {coveredBy.map((c, i) => (
          <span key={c.href}>
            {i > 0 && (i === coveredBy.length - 1 ? " and " : ", ")}
            <a href={c.href}>{c.name}</a>
          </span>
        ))}
      </p>
    </section>
  );
}

export function ClosingActions({ children }: { children: ReactNode }) {
  return (
    <section className="stack" aria-labelledby="ready-title" id="ready">
      <h2 id="ready-title">Ready?</h2>
      <div className="landing-actions">{children}</div>
    </section>
  );
}
