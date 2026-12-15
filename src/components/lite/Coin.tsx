/**
 * A turning coin with a dollar sign on it: the mark for coins beside a balance, and the loading mark
 * when large. Decoration only, so it is hidden from assistive technology; the number beside it says
 * "coins". Drawn in CSS so it costs nothing and works where there is no city. Still under reduced motion.
 */
export function Coin({ size = "small" }: { size?: "small" | "large" }) {
  return (
    <span className={`coin coin-${size}`} aria-hidden="true" data-testid="coin">
      <span className="coin-spin">
        <span className="coin-edge" />
        <span className="coin-face">$</span>
        <span className="coin-face coin-back">$</span>
      </span>
    </span>
  );
}
