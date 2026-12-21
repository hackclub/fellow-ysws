import Link from "next/link";
import { Accordion } from "@/components/Accordion";
import { CompareTable, Hero, HowItWorks, WhoIsBehind, WhyList } from "@/components/landing/sections";
import { LITE_SIGN_IN } from "@/components/lite/LiteShell";
import { PhotoStrip } from "@/components/ui";
import { ACCEPTANCE_RATE } from "@/content/compare";
import { description, eyebrow, heroPhoto, howItWorks, liteFaq, stripPhotos, whyLite } from "@/content/lite-landing";
import { getCurrentUser } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { recordVisit } from "@/lib/funnel";
import { requireLite } from "@/lib/lite/config";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// Same sections, in the same order, as the Fellows Fund home page (src/app/page.tsx).
export default async function LiteHome({ searchParams }: Props) {
  requireLite();
  await recordVisit("lite");
  const [q, user] = await Promise.all([searchParams, getCurrentUser()]);
  const fund = env().APP_URL.replace(/\/$/, "");
  const fundLink = (text: string, path = "") => (
    <a href={`${fund}${path}`} className="text-link accent landing-inline">
      {text}
    </a>
  );
  const start = user ? (
    <Link href="/dashboard" className="button">
      Go to your dashboard
    </Link>
  ) : (
    <a href={LITE_SIGN_IN} className="button">
      Join FELLOWS LITE™
    </a>
  );

  return (
    <main className="container page">
      {q.signin === "failed" && (
        <p className="notice" role="alert">
          sign-in didn&apos;t work. try again.
        </p>
      )}

      <Hero
        eyebrow={eyebrow}
        headline={
          <>
            We back every teenage hacker. Including <em>you</em>.
          </>
        }
        description={description}
        actions={start}
        source="fellows-lite"
        photo={heroPhoto}
        callout={{
          eyebrow: "Where it leads",
          body: <>FELLOWS LITE™ leads to {fundLink("FELLOWS FUND™")}: funding, a mentor, and a trip to pitch real investors in san francisco.</>,
       
        }}
      />

      <PhotoStrip photos={stripPhotos} />

      <WhyList title="Why Fellows Lite?">
        {whyLite.map((line) => (
          <li key={line}>{line}</li>
        ))}
        <li>
          it leads to {fundLink("FELLOWS FUND™")}, which accepts {ACCEPTANCE_RATE} of applicants.
        </li>
      </WhyList>

      <HowItWorks steps={howItWorks} columns={2} />

      <CompareTable first="lite">
        <p data-testid="compare-note">
          FELLOWS LITE™ is the way into FELLOWS FUND™. build here first, then {fundLink("apply to the fund", "/apply")} with a project
          that is already real.
        </p>
      </CompareTable>

      <WhoIsBehind program="lite" />

      <section className="stack landing-anchor" aria-labelledby="faq-title" id="faq">
        <h2 id="faq-title">Asked and answered:</h2>
        <Accordion entries={liteFaq} firstOpen />
      </section>
    </main>
  );
}
