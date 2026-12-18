import { ShopBar } from "@/components/lite/ShopBar";
import { ShopHero, ShopShelf } from "@/components/lite/ShopShelf";
import Link from "next/link";
import { formatCoins } from "@/lib/lite/coins";
import { db } from "@/db";
import { balanceOf } from "@/lib/lite/balance";
import { requireLiteParticipant } from "@/lib/lite/guards";
import { listShopItems } from "@/lib/lite/shop";

export const metadata = { title: "Shop — Hack Club Fellows Lite" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Why a checkout didn't go ahead, in the buyer's words. Nothing was spent in any of these cases. */
const NOTICES: Record<string, string> = {
  "no-address": "hack club auth has no complete address for you, so nothing was ordered. add your address there, then try again.",
  denied: "you didn't share your address, so nothing was ordered. we need it to send your order.",
  failed: "we couldn't reach hack club auth for your address, so nothing was ordered. try again in a minute.",
  mismatch: "the hack club account you confirmed with isn't the one you're signed in as here. nothing was ordered.",
  expired: "that checkout timed out. nothing was ordered; start again from the item.",
  removed: "that item isn't on sale any more. nothing was ordered.",
  "sold-out": "that item just sold out. nothing was ordered.",
  short: "you don't have enough alt coins for that yet. nothing was ordered.",
};

export default async function ShopPage({ searchParams }: Props) {
  const { user } = await requireLiteParticipant("/shop");
  const q = await searchParams;
  const query = typeof q.q === "string" ? q.q.slice(0, 80) : "";
  const notice = typeof q.checkout === "string" ? NOTICES[q.checkout] : undefined;
  const [items, balance] = [await listShopItems(query), await balanceOf(db(), user.id)];
  const anyOnSale = query ? (await listShopItems()).length > 0 : items.length > 0;

  return (
    <main className="shop">
      <ShopBar balance={balance} query={query} />
      {!query && <ShopHero item={items.find((i) => i.imageUrl) ?? items[0] ?? null} />}
      <div className="shop-body shop-front">
        <div className="shop-main">
          {notice && (
            <p className="shop-notice" role="alert" data-testid="shop-notice">
              {notice}
              {q.checkout === "no-address" && (
                <>
                  {" "}
                  <a href="https://auth.hackclub.com" className="shop-link">
                    Open Hack Club Auth
                  </a>
                </>
              )}
            </p>
          )}
          <ShopShelf items={items} balance={balance} query={query} anyOnSale={anyOnSale} />
          <p className="shop-small">
            only paid alt coins can be spent; pending alt coins count once a ship is approved. orders are sent to the address hack club auth holds for you. this is the
            fellows lite shop, run by hack club. it isn&apos;t affiliated with amazon.
          </p>
        </div>
        <aside className="shop-rail" aria-label="Your alt coins">
          <div className="shop-promo">
            <p className="shop-promo-line">Ship more, spend more</p>
            <p className="shop-promo-big">{formatCoins(balance)} alt coins</p>
            <Link href="/hq" className="shop-promo-button">
              Open your garage
            </Link>
            <p className="shop-promo-small">every approved ship pays for the hours in it.</p>
          </div>
          <Link href="/shop/orders" className="shop-rail-card">
            <span className="shop-rail-art" aria-hidden="true" />
            Track or review an order
          </Link>
        </aside>
      </div>
    </main>
  );
}
