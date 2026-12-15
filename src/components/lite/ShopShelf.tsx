import Link from "next/link";
import { formatCoins } from "@/lib/lite/coins";
import type { ItemView } from "@/lib/lite/shop";

/**
 * The shop's shelves: the items on sale, or why there are none. `anyOnSale` tells an empty shop
 * apart from a search that matched nothing.
 */
export function ShopShelf({ items, balance, query, anyOnSale }: { items: ItemView[]; balance: number; query: string; anyOnSale: boolean }) {
  return (
    <>
      <h1 className="shop-heading">{query ? <>Results for &ldquo;{query}&rdquo;</> : "Spend your coins"}</h1>
      {items.length === 0 ? (
        <p className="shop-empty" data-testid="shop-empty">
          {!anyOnSale ? (
            "the shelves are empty right now. keep shipping: your coins will still be here when they're stocked."
          ) : (
            <>
              nothing matched &ldquo;{query}&rdquo;.{" "}
              <Link href="/shop" className="text-link">
                Clear the search
              </Link>
            </>
          )}
        </p>
      ) : (
        <ul className="shop-grid" data-testid="shop-items">
          {items.map((item) => {
            const soldOut = item.stock !== null && item.stock <= 0;
            const short = item.price - balance;
            return (
              <li key={item.id} className="shop-card">
                <div className="shop-card-picture">
                  {item.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.imageUrl} alt="" loading="lazy" />
                  ) : (
                    <span aria-hidden="true">{item.name.slice(0, 1).toUpperCase()}</span>
                  )}
                </div>
                <h2 className="shop-card-name">{item.name}</h2>
                {item.description && <p className="shop-card-text">{item.description}</p>}
                <p className="shop-price">
                  <strong>{formatCoins(item.price)}</strong> coins
                </p>
                {item.stock !== null && <p className={soldOut ? "shop-stock out" : "shop-stock"}>{soldOut ? "sold out" : `${item.stock} left`}</p>}
                {soldOut ? (
                  <span className="shop-buy off">Sold out</span>
                ) : short > 0 ? (
                  <span className="shop-buy off" data-testid="shop-short">
                    {formatCoins(short)} more coins needed
                  </span>
                ) : (
                  // A plain link on purpose: buying starts with a trip to Hack Club Auth for the address.
                  <a href={`/shop/${item.id}/buy`} className="shop-buy">
                    Buy <span className="visually-hidden">{item.name}</span>
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
