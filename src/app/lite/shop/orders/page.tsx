import Link from "next/link";
import { ShopBar } from "@/components/lite/ShopBar";
import { db } from "@/db";
import { addressLines } from "@/lib/lite/address";
import { balanceOf } from "@/lib/lite/balance";
import { formatCoins } from "@/lib/lite/coins";
import { requireLiteParticipant } from "@/lib/lite/guards";
import { myOrder, myOrders, ORDER_LABEL } from "@/lib/lite/shop";

export const metadata = { title: "Your orders — Hack Club Fellows Lite", robots: { index: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** The buyer's own orders. Nobody else's are ever read here. */
export default async function OrdersPage({ searchParams }: Props) {
  const { user, participant } = await requireLiteParticipant("/shop/orders");
  const q = await searchParams;
  const fmt = (d: Date) => d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: participant.timezone });
  const orders = await myOrders(user.id);
  const placed = typeof q.ordered === "string" ? await myOrder(user.id, q.ordered) : null;

  return (
    <main className="shop">
      <ShopBar balance={await balanceOf(db(), user.id)} />
      <div className="shop-body shop-narrow">
        <h1 className="shop-heading">Your orders</h1>
        {placed && (
          <p className="shop-notice good" role="status" data-testid="order-placed">
            ordered: {placed.itemName}{placed.quantity > 1 ? ` × ${placed.quantity}` : ""} for {formatCoins(placed.price)} alt coins. we&apos;ll send it to the address below.
          </p>
        )}
        {orders.length === 0 ? (
          <p className="shop-empty">
            you haven&apos;t ordered anything yet.{" "}
            <Link href="/shop" className="text-link">
              Browse the shop
            </Link>
          </p>
        ) : (
          <ul className="shop-orders" data-testid="shop-orders">
            {orders.map((o) => (
              <li key={o.id} className="shop-order">
                <div className="shop-order-head">
                  <strong>
                    {o.itemName}
                    {o.quantity > 1 && ` × ${o.quantity}`}
                  </strong>
                  <span className={`shop-status ${o.status}`} data-testid="order-status">
                    {ORDER_LABEL[o.status]}
                  </span>
                </div>
                <p className="shop-small">
                  {formatCoins(o.price)} alt coins · ordered {fmt(o.createdAt)}
                  {o.status === "refunded" && " · your alt coins were returned"}
                </p>
                <p className="shop-small">ships to: {addressLines(o.address).join(", ")}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
