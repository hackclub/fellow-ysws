import Link from "next/link";
import { notFound } from "next/navigation";
import { SubmitOnce } from "@/components/lite/ShopForms";
import { addressLines } from "@/lib/lite/address";
import { formatCoins } from "@/lib/lite/coins";
import { requireLiteAdmin } from "@/lib/lite/guards";
import { getOrder, ORDER_LABEL } from "@/lib/lite/shop";
import { fulfilOrderAction, refundOrderAction } from "../../actions";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const fmt = (d: Date) => d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
const DONE: Record<string, string> = {
  fulfilled: "marked fulfilled.",
  refunded: "refunded. the alt coins are back in the buyer's balance.",
  refused: "that didn't work. the order may already have been fulfilled or refunded.",
};

export default async function LiteAdminOrderPage({ params, searchParams }: Props) {
  const { id } = await params;
  await requireLiteAdmin(`/admin/orders/${id}`);
  const q = await searchParams;
  const order = await getOrder(id);
  if (!order) notFound();
  const done = typeof q.done === "string" ? DONE[q.done] : undefined;
  return (
    <div className="stack" style={{ gap: 24, maxWidth: 620 }}>
      <p className="small">
        <Link href="/admin/orders" className="text-link">
          All orders
        </Link>
      </p>
      <h1 style={{ fontSize: "2rem" }}>
        {order.itemName}
        {order.quantity > 1 && ` × ${order.quantity}`}
      </h1>
      {done && (
        <p className="notice" role="status">
          {done}
        </p>
      )}
      <dl className="shop-summary">
        <dt>Status</dt>
        <dd data-testid="lite-admin-order-status">{ORDER_LABEL[order.status]}</dd>
        <dt>Buyer</dt>
        <dd>
          <Link href={`/admin/participants/${order.buyerId}`} className="text-link">
            {order.buyerName}
          </Link>
        </dd>
        <dt>Quantity</dt>
        <dd data-testid="lite-admin-order-quantity">{order.quantity}</dd>
        <dt>Paid</dt>
        <dd>{formatCoins(order.price)} alt coins</dd>
        <dt>Ordered</dt>
        <dd>{fmt(order.createdAt)}</dd>
        <dt>Ship to</dt>
        <dd data-testid="lite-admin-order-address">
          {addressLines(order.address).map((line) => (
            <span key={line} className="shop-address-line">
              {line}
            </span>
          ))}
        </dd>
        {order.fulfilledAt && (
          <>
            <dt>Fulfilled</dt>
            <dd>
              {fmt(order.fulfilledAt)} by {order.fulfilledBy}
            </dd>
          </>
        )}
        {order.refundedAt && (
          <>
            <dt>Refunded</dt>
            <dd>
              {fmt(order.refundedAt)} by {order.refundedBy}
            </dd>
          </>
        )}
      </dl>
      {order.status !== "refunded" && (
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
          {order.status === "waiting" && (
            <form action={fulfilOrderAction}>
              <input type="hidden" name="orderId" value={order.id} />
              <SubmitOnce pendingLabel="Saving…">Mark fulfilled</SubmitOnce>
            </form>
          )}
          <form action={refundOrderAction}>
            <input type="hidden" name="orderId" value={order.id} />
            <SubmitOnce className="button quiet" pendingLabel="Refunding…">
              Refund {formatCoins(order.price)} alt coins
            </SubmitOnce>
          </form>
        </div>
      )}
      {order.status === "fulfilled" && (
        <p className="small muted" role="note" data-testid="lite-admin-refund-warning">
          this order has already been sent. refunding returns the alt coins anyway; it doesn&apos;t bring the item back.
        </p>
      )}
    </div>
  );
}
