import Link from "next/link";
import { Accordion } from "@/components/Accordion";
import { ClosingActions, CompareTable, Hero, HowItWorks, WhoIsBehind, WhyList } from "@/components/landing/sections";
import { PhotoStrip } from "@/components/ui";
import { applicationsClosed } from "@/lib/applications/deadline";
import { applyBy, closedNote, description, eyebrow, faq, heroPhoto, howItWorks, stripPhotos, whyFellows } from "@/content/landing";
import { recordVisit } from "@/lib/funnel";
import { liteUrl } from "@/lib/lite/config";

// Same sections, in the same order, as the Fellows Lite home page (src/app/lite/page.tsx).
export default async function Home() {
  await recordVisit();
  // Null while Fellows Lite has no address: then nothing on this page links to it.
  const lite = liteUrl();
  const liteLink = (text: string) => (
    <a href={lite!} className="text-link accent landing-inline">
      {text}
    </a>
  );
  // After the deadline the buttons say so. /apply still opens for anyone fixing a "Needs changes".
  const closed = applicationsClosed();
  const applyLabel = closed ? "Applications are closed" : "Apply to FELLOWS FUND™";
  const apply = (
    <Link href="/apply" className={closed ? "button quiet" : "button"}>
      {applyLabel}
    </Link>
  );

  return (
    <main className="container page">
      <Hero
        eyebrow={eyebrow}
        headline={
          <>
            We back teenage hackers like <em>you</em>.
          </>
        }
        description={description}
        actions={apply}
        deadline={closed ? closedNote : applyBy}
        source="fellows"
        photo={heroPhoto}
        callout={
          lite
            ? { eyebrow: "Not ready yet?", body: <>start with {liteLink("FELLOWS LITE™")}. it is open to anyone, with no application, and it leads here.</> }
            : undefined
        }
      />

      <PhotoStrip photos={stripPhotos} />

      <WhyList title="Why Fellows?">
        {whyFellows.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </WhyList>

      <HowItWorks steps={howItWorks} columns={3} />

      <CompareTable first="fund">
        {lite && <p data-testid="compare-note">not ready to apply? {liteLink("start with FELLOWS LITE™")}. it leads here.</p>}
      </CompareTable>

      <WhoIsBehind program="fund" />

      <section className="stack landing-anchor" aria-labelledby="faq-title" id="faq">
        <h2 id="faq-title">Asked and answered:</h2>
        <Accordion entries={faq} firstOpen />
      </section>

      <ClosingActions>
        <Link href="/apply" className="button quiet">
          {applyLabel}
        </Link>
        {lite && (
          <a href={lite} className="button quiet">
            Start with FELLOWS LITE™
          </a>
        )}
      </ClosingActions>
    </main>
  );
}
