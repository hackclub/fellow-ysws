import Link from "next/link";
import { formatCoins } from "@/lib/lite/coins";
import type { ItemView } from "@/lib/lite/shop";

/** The wide banner at the top of the shop's front page: the first thing on sale, and what it costs. */
export function ShopHero({ item }: { item: ItemView | null }) {
  return (
    <section className="shop-hero" aria-label="Featured" data-testid="shop-hero">
      <div className="shop-hero-picture" aria-hidden="true">
        {item?.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.imageUrl} alt="" />
        ) : (
          <span>{(item?.name ?? "alt coins").slice(0, 1).toUpperCase()}</span>
        )}
      </div>
      <div className="shop-hero-words">
        <p className="shop-hero-line">
          Spend what
          <br />
          you shipped
        </p>
        {item ? (
          <p className="shop-hero-item">
            <span>{item.name}</span> <strong>{formatCoins(item.price)}</strong>
            <small> alt coins</small>
          </p>
        ) : (
          <p className="shop-hero-item">
            <span>every approved ship pays alt coins</span>
          </p>
        )}
      </div>
      <p className="shop-hero-dots" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </p>
    </section>
  );
}

/**
 * The shop's shelf: the items on sale in a row, or why there are none. `anyOnSale` tells an empty shop
 * apart from a search that matched nothing.
 */
export function ShopShelf({ items, balance, query, anyOnSale }: { items: ItemView[]; balance: number; query: string; anyOnSale: boolean }) {
  return (
    <section className="shop-shelf">
      <div className="shop-shelf-head">
        <h1 className="shop-heading">{query ? <>Results for &ldquo;{query}&rdquo;</> : "Spend your alt coins"}</h1>
        {query ? (
          <Link href="/shop" className="shop-more">
            See everything
          </Link>
        ) : (
          <Link href="/shop/orders" className="shop-more">
            See your orders
          </Link>
        )}
      </div>
      {items.length === 0 ? (
        <p className="shop-empty" data-testid="shop-empty">
          {!anyOnSale ? (
            "the shelves are empty right now. keep shipping: your alt coins will still be here when they're stocked."
          ) : (
            <>
              nothing matched &ldquo;{query}&rdquo;.{" "}
              <Link href="/shop" className="shop-link">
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
                  <strong>{formatCoins(item.price)}</strong> alt coins
                </p>
                {item.stock !== null && <p className={soldOut ? "shop-stock out" : "shop-stock"}>{soldOut ? "sold out" : `${item.stock} left`}</p>}
                {soldOut ? (
                  <span className="shop-buy off">Sold out</span>
                ) : short > 0 ? (
                  <span className="shop-buy off" data-testid="shop-short">
                    {formatCoins(short)} more alt coins needed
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
    </section>
  );
}
