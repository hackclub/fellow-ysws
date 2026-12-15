import Link from "next/link";
import type { ReactNode } from "react";
import { requireLiteAdmin } from "@/lib/lite/guards";

export const metadata = { title: "Review — Hack Club Fellows Lite", robots: { index: false } };

// Every page below calls requireLiteAdmin() itself too: a layout guard alone doesn't stop a page rendering.
export default async function LiteAdminLayout({ children }: { children: ReactNode }) {
  await requireLiteAdmin();
  return (
    <main className="container page" style={{ gap: 28 }}>
      <nav aria-label="Review" style={{ display: "flex", gap: 16 }} className="small">
        <Link href="/admin" className="text-link">
          Ships
        </Link>
        <Link href="/admin/rate" className="text-link">
          Rate
        </Link>
        <Link href="/admin/shop" className="text-link">
          Shop
        </Link>
        <Link href="/admin/orders" className="text-link">
          Orders
        </Link>
      </nav>
      {children}
    </main>
  );
}
