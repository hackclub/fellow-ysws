import Link from "next/link";
import { SHIP_ADMIN_LABEL } from "@/lib/applications/shared";
import { formatHours } from "@/lib/hackatime-shared";
import { isReviewStatus, listLiteShips } from "@/lib/lite/admin";
import { formatCoins } from "@/lib/lite/coins";
import { requireLiteAdmin } from "@/lib/lite/guards";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const FILTERS = ["submitted", "needs_changes", "approved", "rejected"] as const;
const fmt = (d: Date | null) => d?.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) ?? "—";

export default async function LiteAdminPage({ searchParams }: Props) {
  await requireLiteAdmin("/admin");
  const q = await searchParams;
  const status = isReviewStatus(q.status) ? q.status : undefined;
  const ships = await listLiteShips(status);
  return (
    <div className="stack" style={{ gap: 24 }}>
      <h1 style={{ fontSize: "2rem" }}>Fellows Lite ships</h1>
      <nav aria-label="Status" style={{ display: "flex", gap: 12, flexWrap: "wrap" }} className="small">
        <Link href="/admin" className="text-link" aria-current={!status ? "page" : undefined}>
          All
        </Link>
        {FILTERS.map((f) => (
          <Link key={f} href={`/admin?status=${f}`} className="text-link" aria-current={status === f ? "page" : undefined}>
            {SHIP_ADMIN_LABEL[f]}
          </Link>
        ))}
      </nav>
      {ships.length === 0 ? (
        <p className="muted">no ships here.</p>
      ) : (
        <div className="table-scroll">
          <table className="table" data-testid="lite-admin-ships">
            <thead>
              <tr>
                <th>Ship</th>
                <th>Owner</th>
                <th>Status</th>
                <th>Submitted</th>
                <th>Hours</th>
                <th>Coins</th>
              </tr>
            </thead>
            <tbody>
              {ships.map((s) => (
                <tr key={s.id}>
                  <td>
                    <Link href={`/admin/ships/${s.id}`} className="text-link">
                      {s.projectName} #{s.number}
                    </Link>
                  </td>
                  <td>{s.ownerName}</td>
                  <td>{SHIP_ADMIN_LABEL[s.status]}</td>
                  <td>{fmt(s.submittedAt)}</td>
                  <td>{formatHours(s.seconds)}</td>
                  <td>{formatCoins(s.coins)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
