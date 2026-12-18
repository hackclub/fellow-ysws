import Link from "next/link";
import { redirect } from "next/navigation";
import { ShopBar } from "@/components/lite/ShopBar";
import { QuantityBuy } from "@/components/lite/ShopForms";
import { db } from "@/db";
import { addressLines } from "@/lib/lite/address";
import { balanceOf } from "@/lib/lite/balance";
import { readCheckout } from "@/lib/lite/checkout";
import { formatCoins } from "@/lib/lite/coins";
import { requireLiteParticipant } from "@/lib/lite/guards";
import { buyable, getShopItem } from "@/lib/lite/shop";
import { confirmPurchaseAction } from "../../actions";

export const metadata = { title: "Confirm your order — Hack Club Fellows Lite", robots: { index: false } };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** The last step before coins are spent: the item, its price, and the address Hack Club Auth just gave us. */
export default async function ConfirmPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { user } = await requireLiteParticipant("/shop");
  const q = await searchParams;
  const checkout = await readCheckout();
  if (!checkout || checkout.userId !== user.id || checkout.itemId !== id) redirect("/shop?checkout=expired");
  const item = await getShopItem(id);
  if (!item || !item.onSale) redirect("/shop?checkout=removed");
  const balance = await balanceOf(db(), user.id);
  const short = item.price - balance;
  const max = buyable(item, balance);

  return (
    <main className="shop">
      <ShopBar balance={balance} />
      <div className="shop-body shop-narrow">
        <h1 className="shop-heading">Confirm your order</h1>
        {q.refused === "price" && (
          <p className="shop-notice" role="alert">
            the price changed while you were here. it is now {formatCoins(item.price)} alt coins. nothing was ordered; confirm again if that&apos;s still fine.
          </p>
        )}
        {q.refused === "stock" && (
          <p className="shop-notice" role="alert" data-testid="confirm-stock">
            there {item.stock === 1 ? "is" : "are"} only {item.stock} left now. nothing was ordered; pick how many again.
          </p>
        )}
        <dl className="shop-summary">
          <dt>Item</dt>
          <dd data-testid="confirm-item">{item.name}</dd>
          <dt>Price</dt>
          <dd data-testid="confirm-price">{formatCoins(item.price)} alt coins</dd>
          <dt>Ships to</dt>
          <dd data-testid="confirm-address">
            {addressLines(checkout.address).map((line) => (
              <span key={line} className="shop-address-line">
                {line}
              </span>
            ))}
          </dd>
        </dl>
        <p className="shop-small">
          this is the address hack club auth holds for you. if it&apos;s wrong, change it on{" "}
          <a href="https://auth.hackclub.com" className="text-link">
            Hack Club Auth
          </a>{" "}
          and start again.
        </p>
        {short > 0 || max < 1 ? (
          <p className="shop-notice" role="alert" data-testid="confirm-short">
            {short > 0 ? `you need ${formatCoins(short)} more alt coins for this. nothing was ordered.` : "this just sold out. nothing was ordered."}
          </p>
        ) : (
          <form action={confirmPurchaseAction}>
            <input type="hidden" name="itemId" value={item.id} />
            <input type="hidden" name="price" value={item.price} />
            <QuantityBuy price={item.price} balance={balance} max={max} />
          </form>
        )}
        <p>
          <Link href="/shop" className="text-link">
            Back to the shop
          </Link>
        </p>
      </div>
    </main>
  );
}
