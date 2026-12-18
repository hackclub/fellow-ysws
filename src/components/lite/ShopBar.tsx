import Link from "next/link";
import { formatCoins } from "@/lib/lite/coins";
import { Coin } from "./Coin";

/**
 * The shop's own header, laid out like a megastore's from the mid 2010s: a dark belt with the shop's
 * name, the search box and the buyer's coins and orders, and a strip of links under it that holds the
 * way back to the city. The lettering and every picture are our own.
 */
export function ShopBar({ balance, query = "" }: { balance: number; query?: string }) {
  return (
    <div className="shop-bar">
      <div className="shop-belt">
        <Link href="/shop" className="shop-mark" aria-label="amazon, the Fellows Lite shop">
          amazon<span aria-hidden="true">.lite</span>
        </Link>
        <form action="/shop" method="get" role="search" className="shop-search">
          <label className="shop-search-label" htmlFor="shop-q">
            <span aria-hidden="true">Search</span>
            <span className="visually-hidden">Search the shop</span>
          </label>
          <span className="shop-search-all" aria-hidden="true">
            All
          </span>
          <input id="shop-q" name="q" type="search" defaultValue={query} autoComplete="off" />
          <button type="submit" aria-label="Search">
            Go
          </button>
        </form>
        <div className="shop-wallet shop-belt-item">
          <span className="shop-belt-small">Your alt coins</span>
          <span className="shop-belt-big">
            <Coin />
            <strong data-testid="shop-balance">{formatCoins(balance)}</strong>
          </span>
        </div>
        <Link href="/shop/orders" className="shop-orders-link shop-belt-item">
          <span className="shop-belt-small">Your</span>
          <span className="shop-belt-big">Orders</span>
        </Link>
      </div>
      <nav className="shop-strip" aria-label="Shop">
        <Link href="/shop" className="shop-strip-strong">
          All items
        </Link>
        <Link href="/shop/orders">Your Orders</Link>
        <Link href="/hq">Earn more alt coins</Link>
        <Link href="/projects">Projects</Link>
        <Link href="/dashboard" className="shop-back" aria-label="Back to the city">
          <span aria-hidden="true">‹</span> Back to the city
        </Link>
      </nav>
    </div>
  );
}
