import { RateForm } from "@/components/lite/AdminForms";
import { formatCoins } from "@/lib/lite/coins";
import { requireLiteAdmin } from "@/lib/lite/guards";
import { listRates } from "@/lib/lite/rates";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const fmt = (d: Date) => d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

export default async function LiteRatePage({ searchParams }: Props) {
  await requireLiteAdmin("/admin/rate");
  const q = await searchParams;
  const rates = await listRates();
  return (
    <div className="stack" style={{ gap: 24, maxWidth: 560 }}>
      <h1 style={{ fontSize: "2rem" }}>Hourly rate</h1>
      {q.saved && (
        <p className="notice" role="status">
          rate set.
        </p>
      )}
      <p className="small">
        current rate:{" "}
        <strong data-testid="lite-rate">{rates.length ? `${formatCoins(rates[0].rate)} alt coins per hour` : "not set (days are worth 0 alt coins)"}</strong>
      </p>
      <p className="small muted">
        a new rate applies to days that begin after you set it. a day that has already begun keeps the rate it started with, and paid days never change.
      </p>
      <RateForm />
      {rates.length > 0 && (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>Rate</th>
                <th>From</th>
                <th>Set by</th>
              </tr>
            </thead>
            <tbody>
              {rates.map((r) => (
                <tr key={r.id}>
                  <td>{formatCoins(r.rate)}</td>
                  <td>{fmt(r.effectiveAt)}</td>
                  <td>{r.setBy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
