import Link from "next/link";
import { ItemForm, SubmitOnce } from "@/components/lite/ShopForms";
import { formatCoins } from "@/lib/lite/coins";
import { requireLiteAdmin } from "@/lib/lite/guards";
import { listAllItems } from "@/lib/lite/shop";
import { setItemOnSaleAction } from "../actions";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const SAVED: Record<string, string> = {
  added: "item added. it's on sale now.",
  edited: "item saved.",
  removed: "item removed from sale. its past orders are unchanged.",
  restored: "item is back on sale.",
  refused: "that didn't work. the item may not exist any more.",
};

export default async function LiteAdminShopPage({ searchParams }: Props) {
  await requireLiteAdmin("/admin/shop");
  const q = await searchParams;
  const items = await listAllItems();
  const saved = typeof q.saved === "string" ? SAVED[q.saved] : undefined;
  return (
    <div className="stack" style={{ gap: 24 }}>
      <h1 style={{ fontSize: "2rem" }}>Shop items</h1>
      {saved && (
        <p className="notice" role="status">
          {saved}
        </p>
      )}
      {items.length === 0 ? (
        <p className="muted">nothing has been added yet. participants see empty shelves.</p>
      ) : (
        <div className="table-scroll">
          <table className="table" data-testid="lite-admin-items">
            <thead>
              <tr>
                <th>Item</th>
                <th>Price</th>
                <th>Left</th>
                <th>On sale</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <Link href={`/admin/shop/${item.id}`} className="text-link">
                      {item.name}
                    </Link>
                  </td>
                  <td>{formatCoins(item.price)}</td>
                  <td>{item.stock ?? "unlimited"}</td>
                  <td>{item.onSale ? "yes" : "no"}</td>
                  <td>
                    <form action={setItemOnSaleAction}>
                      <input type="hidden" name="itemId" value={item.id} />
                      <input type="hidden" name="onSale" value={item.onSale ? "0" : "1"} />
                      <SubmitOnce className="text-link" pendingLabel="Saving…">
                        {item.onSale ? `Remove ${item.name} from sale` : `Put ${item.name} back on sale`}
                      </SubmitOnce>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <section className="stack" aria-labelledby="add-item" style={{ maxWidth: 560 }}>
        <h2 id="add-item">Add an item</h2>
        <p className="small muted">a new item goes on sale straight away. prices are in alt coins; removing an item never deletes its orders.</p>
        <ItemForm />
      </section>
    </div>
  );
}
