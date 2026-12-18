import Link from "next/link";
import { formatCoins } from "@/lib/lite/coins";
import { requireLiteAdmin } from "@/lib/lite/guards";
import { isOrderStatus, listOrders, ORDER_LABEL } from "@/lib/lite/shop";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const FILTERS = ["waiting", "fulfilled", "refunded"] as const;
const fmt = (d: Date) => d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

export default async function LiteAdminOrdersPage({ searchParams }: Props) {
  await requireLiteAdmin("/admin/orders");
  const q = await searchParams;
  const status = isOrderStatus(q.status) ? q.status : undefined;
  const orders = await listOrders(status);
  return (
    <div className="stack" style={{ gap: 24 }}>
      <h1 style={{ fontSize: "2rem" }}>Shop orders</h1>
      <nav aria-label="Status" style={{ display: "flex", gap: 12, flexWrap: "wrap" }} className="small">
        <Link href="/admin/orders" className="text-link" aria-current={!status ? "page" : undefined}>
          All
        </Link>
        {FILTERS.map((f) => (
          <Link key={f} href={`/admin/orders?status=${f}`} className="text-link" aria-current={status === f ? "page" : undefined}>
            {ORDER_LABEL[f]}
          </Link>
        ))}
      </nav>
      {orders.length === 0 ? (
        <p className="muted">no orders here.</p>
      ) : (
        <div className="table-scroll">
          <table className="table" data-testid="lite-admin-orders">
            <thead>
              <tr>
                <th>Order</th>
                <th>Buyer</th>
                <th>Status</th>
                <th>Ordered</th>
                <th>Alt coins</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td>
                    <Link href={`/admin/orders/${o.id}`} className="text-link">
                      {o.itemName}
                      {o.quantity > 1 && ` × ${o.quantity}`}
                    </Link>
                  </td>
                  <td>{o.buyerName}</td>
                  <td>{ORDER_LABEL[o.status]}</td>
                  <td>{fmt(o.createdAt)}</td>
                  <td>{formatCoins(o.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
