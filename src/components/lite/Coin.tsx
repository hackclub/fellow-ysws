/**
 * A turning alt coin: a portrait inside a gold ring. The mark for alt coins beside a balance, and the
 * loading mark when large. Decoration only, so it is hidden from assistive technology; the number
 * beside it says "alt coins". The ring and the turn are CSS; the portrait is public/lite/alt-coin.webp.
 * Still under reduced motion.
 */
export function Coin({ size = "small" }: { size?: "small" | "large" }) {
  return (
    <span className={`coin coin-${size}`} aria-hidden="true" data-testid="coin">
      <span className="coin-spin">
        <span className="coin-edge" />
        <span className="coin-face" />
        <span className="coin-face coin-back" />
      </span>
    </span>
  );
}
