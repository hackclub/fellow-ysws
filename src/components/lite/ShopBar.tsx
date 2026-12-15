import Link from "next/link";
import { formatCoins } from "@/lib/lite/coins";
import { Coin } from "./Coin";

/** The shop's own header: the way back to the city, its name, a search box, and the buyer's coins. */
export function ShopBar({ balance, query = "" }: { balance: number; query?: string }) {
  return (
    <div className="shop-bar">
      <Link href="/dashboard" className="shop-back" aria-label="Back to the city">
        <span aria-hidden="true">←</span> city
      </Link>
      <Link href="/shop" className="shop-mark" aria-label="amazon, the Fellows Lite shop">
        amazon<span aria-hidden="true">.lite</span>
      </Link>
      <form action="/shop" method="get" role="search" className="shop-search">
        <label className="visually-hidden" htmlFor="shop-q">
          Search the shop
        </label>
        <input id="shop-q" name="q" type="search" defaultValue={query} placeholder="search the shop" autoComplete="off" />
        <button type="submit">Search</button>
      </form>
      <div className="shop-wallet">
        <Coin />
        <p>
          <span className="shop-wallet-label">your coins</span>
          <strong data-testid="shop-balance">{formatCoins(balance)}</strong>
        </p>
      </div>
      <Link href="/shop/orders" className="shop-orders-link">
        Orders
      </Link>
    </div>
  );
}
