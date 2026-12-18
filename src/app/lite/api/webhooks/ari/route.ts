import { applyAriDelivery } from "@/lib/lite/ari-review";
import { ariOutboundSecret, parseFromAri, verifyFromAri } from "@/lib/lite/ari";
import { requireLite } from "@/lib/lite/config";

// Where Ari delivers its decisions: https://lite.hackclub.com/api/webhooks/ari (the Lite host
// rewrites every path under /lite). This is the only way a ship is approved, sent back or rejected,
// so nothing is believed until the signature over the exact bytes received has been checked.
// See docs/ari.md for what Ari sends and how it retries.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  requireLite();
  const secret = ariOutboundSecret();
  if (!secret) return json(404, { error: "not_found" });

  // The raw text, before any parsing: the signature covers these bytes and no others.
  const raw = await req.text();
  const deliveryId = req.headers.get("x-ari-delivery-id");
  const signed = verifyFromAri(secret, { timestamp: req.headers.get("x-ari-timestamp"), deliveryId, signature: req.headers.get("x-ari-signature") }, raw);
  if (!signed) return json(401, { error: "bad_signature" });

  const delivery = parseFromAri(raw);
  // Ari doesn't retry a 4xx, which is right: the same bytes would be just as unreadable next time.
  if (!delivery) return json(400, { error: "invalid_payload" });

  const result = await applyAriDelivery(delivery);
  // Ids and outcomes only: never a note, a name or an email.
  console.log("ari delivery", deliveryId, delivery.kind, result.applied ? `applied ${result.status}` : result.reason);
  // Anything understood is acknowledged, applied or not, so Ari stops retrying what will never apply.
  return json(200, result.applied ? { ok: true, status: result.status } : { ok: true, ignored: result.reason });
}
