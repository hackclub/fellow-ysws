import { cookies } from "next/headers";
import Link from "next/link";
import { disconnectHackatimeAction } from "@/app/lite/actions";
import { DisconnectHackatime } from "@/components/DisconnectHackatime";
import { HackatimeNotice } from "@/components/HackatimeNotice";
import { Checklist } from "@/components/lite/Checklist";
import { CityDashboard } from "@/components/lite/city/CityDashboard";
import { Coin } from "@/components/lite/Coin";
import { PlaceLinks, Tour, TourProvider, TourReplay } from "@/components/lite/Tour";
import { db } from "@/db";
import { readHackatimeToken } from "@/lib/hackatime";
import { checklist } from "@/lib/lite/checklist";
import { CITY_COOKIE } from "@/lib/lite/city/places";
import { formatCoins } from "@/lib/lite/coins";
import { requireLiteParticipant } from "@/lib/lite/guards";
import { syncHackatime } from "@/lib/lite/log";
import { loadOnboardingFacts } from "@/lib/lite/onboarding";
import { loadState } from "@/lib/lite/state";
import { hasGrant } from "@/lib/metrics/grants";

export const metadata = { title: "Dashboard — Hack Club Fellows Lite" };

/**
 * The dashboard. What is rendered here is the plain dashboard: the balance, the tour, the
 * getting-started checklist and a link to every place. On a wide screen with WebGL, CityDashboard
 * draws the city behind it and the same parts become its overlay. Pending coins, the streak and
 * today's multiplier are in HQ. See openspec/changes/lite-city-shop/design.md decision 3 and
 * openspec/changes/lite-onboarding/design.md.
 */
export default async function DashboardPage() {
  const { user, participant } = await requireLiteParticipant("/dashboard");
  const token = await readHackatimeToken(user.id);
  const sync = await syncHackatime(user, token);
  const connected = await hasGrant(user.id);
  const state = await loadState(db(), participant);
  // Once the list is hidden its two extra queries aren't run.
  const list = participant.checklistDismissedAt ? null : checklist(await loadOnboardingFacts(user.id, state, token !== null));
  const cityHint = (await cookies()).get(CITY_COOKIE)?.value === "1";

  return (
    <main className="dash-main">
      <TourProvider where="dashboard" facts={{ hackatimeConnected: token !== null, hasProject: state.projects.length > 0 }} seen={participant.tourSeenAt !== null}>
        <CityDashboard hint={cityHint}>
          <h1 className="dash-title">
            Your <em>city</em>.
          </h1>
          {!sync.ok && sync.reason === "not_connected" && (
            <p className="notice dash-note" role="status" data-testid="lite-connect">
              your coding time is read from hackatime when you visit.{" "}
              <a href="/auth/hackatime/start?next=/dashboard" className="text-link">
                Connect Hackatime
              </a>
              <HackatimeNotice />
            </p>
          )}
          <section className="dash-hud" aria-label="Your balance" data-testid="lite-stats">
            <Coin />
            <p className="dash-balance">
              <span className="visually-hidden">Balance: </span>
              <span className="dash-balance-value" data-testid="lite-balance">
                {formatCoins(state.balance)}
              </span>
              <span className="visually-hidden"> alt coins</span>
            </p>
          </section>
          <Tour />
          {list && !list.complete && <Checklist list={list} />}
          <PlaceLinks />
          <div className="dash-foot">
            <TourReplay />
            {user.isAdmin && (
              <Link href="/admin" className="text-link">
                Review
              </Link>
            )}
            {connected && <DisconnectHackatime action={disconnectHackatimeAction} className="dash-signout" />}
            <form action="/auth/signout" method="post" className="dash-signout">
              <button className="text-link" type="submit">
                Sign out
              </button>
            </form>
          </div>
        </CityDashboard>
      </TourProvider>
    </main>
  );
}
