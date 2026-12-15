import { ShopBar } from "@/components/lite/ShopBar";
import { ShopShelf } from "@/components/lite/ShopShelf";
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
  short: "you don't have enough coins for that yet. nothing was ordered.",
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
      <div className="shop-body">
        {notice && (
          <p className="shop-notice" role="alert" data-testid="shop-notice">
            {notice}
            {q.checkout === "no-address" && (
              <>
                {" "}
                <a href="https://auth.hackclub.com" className="text-link">
                  Open Hack Club Auth
                </a>
              </>
            )}
          </p>
        )}
        <ShopShelf items={items} balance={balance} query={query} anyOnSale={anyOnSale} />
        <p className="shop-small">
          only paid coins can be spent; pending coins count once a ship is approved. orders are sent to the address hack club auth holds for you. this is the
          fellows lite shop, run by hack club. it isn&apos;t affiliated with amazon.
        </p>
      </div>
    </main>
  );
}
