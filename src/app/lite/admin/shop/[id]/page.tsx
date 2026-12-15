import Link from "next/link";
import { notFound } from "next/navigation";
import { ItemForm } from "@/components/lite/ShopForms";
import { formatCoins } from "@/lib/lite/coins";
import { requireLiteAdmin } from "@/lib/lite/guards";
import { getShopItem } from "@/lib/lite/shop";

type Props = { params: Promise<{ id: string }> };

export default async function LiteAdminItemPage({ params }: Props) {
  const { id } = await params;
  await requireLiteAdmin(`/admin/shop/${id}`);
  const item = await getShopItem(id);
  if (!item) notFound();
  return (
    <div className="stack" style={{ gap: 24, maxWidth: 560 }}>
      <p className="small">
        <Link href="/admin/shop" className="text-link">
          All items
        </Link>
      </p>
      <h1 style={{ fontSize: "2rem" }}>{item.name}</h1>
      <p className="small muted">
        {item.onSale ? "on sale." : "not on sale."} changing the price affects new orders only; orders already placed keep what they paid.
      </p>
      {item.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={item.imageUrl} alt={`Current picture of ${item.name}`} style={{ maxWidth: 240, height: "auto" }} />
      )}
      <ItemForm item={{ id: item.id, name: item.name, description: item.description, price: formatCoins(item.price), stock: item.stock === null ? "" : String(item.stock) }} />
    </div>
  );
}
