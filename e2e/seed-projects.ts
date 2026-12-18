import "dotenv/config";
import { randomUUID } from "node:crypto";
import { closeDb, db } from "@/db";
import { liteLapseEntries, liteParticipants, liteProjectLikes, liteProjects, liteShips, users } from "@/db/schema";
import type { ShipContent } from "@/lib/applications/shared";
import { encrypt, hcIdHash } from "@/lib/crypto";
import { lapseBinding, liteKey, projectBinding, shipBinding } from "@/lib/lite/keys";

// Puts made-up Fellows Lite people and public projects straight into the e2e database, so a test of
// the public pages doesn't have to log, ship and review its way to each one. Run by seedProjects()
// in e2e/helpers.ts with the spec as JSON; it encrypts with the same keys the test server reads.
// A person seeded here can still sign in through the mock provider: their Hack Club id is `sub`.

type Spec = {
  people: { sub: string; name: string; joined?: boolean }[];
  projects: { slug: string; owner: string; name: string; description?: string; ships?: number; minutesAgo?: number; hidden?: boolean; status?: "approved" | "submitted"; journal?: string }[];
  likes?: [sub: string, slug: string][];
};

const spec = JSON.parse(process.argv[2] ?? "{}") as Spec;
const piiBinding = (userId: string) => ({ table: "users", column: "pii_enc", rowId: userId });

async function main() {
  const ids = new Map<string, string>();
  for (const p of spec.people) {
    const id = randomUUID();
    ids.set(p.sub, id);
    const pii = { hcId: p.sub, name: p.name, email: `${p.sub.replace(/\W/g, "")}@private.example`, slackId: null, address: null };
    await db().insert(users).values({ id, hcIdHash: hcIdHash(p.sub), piiEnc: encrypt(pii, piiBinding(id)) });
    if (p.joined !== false) await db().insert(liteParticipants).values({ userId: id, timezone: "UTC" });
  }
  const projects = new Map<string, string>();
  for (const p of spec.projects) {
    const id = randomUUID();
    projects.set(p.slug, id);
    await db()
      .insert(liteProjects)
      .values({
        id,
        userId: ids.get(p.owner)!,
        slug: p.slug,
        nameEnc: encrypt(p.name, projectBinding("name_enc", id)),
        descriptionEnc: encrypt(p.description ?? `${p.name} does one thing well.`, projectBinding("description_enc", id)),
        hackatimeProjectEnc: encrypt(`private-hackatime-${p.slug}`, projectBinding("hackatime_project_enc", id)),
        hackatimeIdEnc: encrypt("4242", projectBinding("hackatime_id_enc", id)),
        hackatimeKey: liteKey("hackatime-project", `4242|${p.slug}`),
        hiddenAt: p.hidden ? new Date() : null,
      });
    const ships = p.ships ?? 1;
    const latest = Date.now() - (p.minutesAgo ?? 0) * 60_000;
    for (let n = 1; n <= ships; n++) {
      const shipId = randomUUID();
      const at = new Date(latest - (ships - n) * 86_400_000);
      const approved = (p.status ?? "approved") === "approved";
      const content: ShipContent = { codeUrl: `https://github.com/example/${p.slug}`, playableUrl: `https://${p.slug}.example.com`, description: `${p.name} release ${n}: what changed` };
      await db()
        .insert(liteShips)
        .values({ id: shipId, projectId: id, number: n, status: approved ? "approved" : "submitted", contentEnc: encrypt(content, shipBinding("content_enc", shipId)), submittedAt: at, decidedAt: approved ? at : null });
      if (p.journal && approved) {
        const entryId = randomUUID();
        await db()
          .insert(liteLapseEntries)
          .values({
            id: entryId,
            projectId: id,
            userId: ids.get(p.owner)!,
            day: at.toISOString().slice(0, 10),
            kind: "business",
            urlEnc: encrypt(`https://lapse.hackclub.com/private-${entryId}`, lapseBinding("url_enc", entryId)),
            urlKey: liteKey("lapse-link", entryId),
            journalEnc: encrypt(`${p.journal} (release ${n})`, lapseBinding("journal_enc", entryId)),
            shipId,
          });
      }
    }
  }
  for (const [sub, slug] of spec.likes ?? []) await db().insert(liteProjectLikes).values({ userId: ids.get(sub)!, projectId: projects.get(slug)! });
}

main()
  .then(closeDb)
  .catch(async (e) => {
    console.error(e);
    await closeDb();
    process.exit(1);
  });
