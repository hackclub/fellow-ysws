import "dotenv/config";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, like, or } from "drizzle-orm";
import sharp from "sharp";
import { closeDb, db } from "@/db";
import { liteDays, liteLapseEntries, liteLapseTime, liteLedger, liteParticipants, liteProjectLikes, liteProjects, liteShipReviews, liteShips, liteShopItems, liteShopOrders, users } from "@/db/schema";
import type { ShipContent } from "@/lib/applications/shared";
import { decrypt, encrypt, hcIdHash } from "@/lib/crypto";
import { env } from "@/lib/env";
import { lapseBinding, liteKey, orderBinding, projectBinding, reviewBinding, shipBinding } from "@/lib/lite/keys";
import { deleteScreenshot, putScreenshot, screenshotStoreConfig } from "@/lib/screenshots/store";

// Fills a local database with made-up Fellows Lite people, public projects, likes, shop items and orders,
// so the pages can be looked at with something on them. Local databases only.
//
//   npm run db:seed                 remove the last seed, then seed again
//   npm run db:seed -- --remove     only remove it
//   npm run db:seed -- --no-coins   don't give the real local participants a balance
//   npm run db:seed -- --pictures   also draw placeholder pictures and upload them to the screenshot store
//
// Everything made here belongs to users whose Hack Club id starts `ident!seed-`, apart from one hidden
// project per real participant (slug `seed-coins-…`) that holds their seeded balance.

const args = new Set(process.argv.slice(2));
const SEED_IDS = Array.from({ length: 40 }, (_, i) => `ident!seed-${String(i).padStart(2, "0")}`);
const RATE = 1000; // 10 coins an hour, in hundredths
const DAY = 86_400_000;
const ADDRESS = { line1: "15 Falls Rd", line2: null, city: "Shelburne", state: "VT", postalCode: "05482", country: "US" };

const piiBinding = (userId: string) => ({ table: "users", column: "pii_enc", rowId: userId });
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

const PEOPLE = ["Seed Reviewer", "Amara Okafor", "Kenji Watanabe", "Lucía Fernández", "Tobias Lindqvist", "Priya Raman", "Mateus Carvalho", "Zainab Haddad", "Finn O'Sullivan", "Mei-Ling Chow", "Ruben de Vries", "Anouk Bergström", "Dmitri Sokolov", "Halima Yusuf", "Bo"];
const ZONES = ["America/New_York", "Europe/London", "Asia/Tokyo", "America/Los_Angeles", "Asia/Kolkata", "America/Sao_Paulo", "UTC"];

type SeedProject = { owner: number; name: string; description: string; ships: number; ago: number; state?: "review" | "hidden" };
// `owner` is an index into PEOPLE; `ago` is how many days ago the latest ship was approved.
const PROJECTS: SeedProject[] = [
  { owner: 1, name: "Tidepool", ago: 0, ships: 3, description: "A tide and swell tracker for small-boat sailors. Pick a harbour and it tells you when you can leave, when you have to be back, and how sure it is." },
  { owner: 2, name: "Kana Dash", ago: 1, ships: 2, description: "Typing game for learning hiragana and katakana." },
  { owner: 3, name: "Mercado Vecino", ago: 1, ships: 1, description: "Corner shops in my neighbourhood post what's fresh today and neighbours reserve it before it's gone. Built with two shop owners who were tired of throwing out bread, and now used by eleven shops on four streets, with pickup slots and a weekly waste report." },
  { owner: 4, name: "Frostbyte", ago: 2, ships: 2, description: "A tiny weather station firmware and dashboard for the sensor on my balcony. Logs temperature, humidity and pressure every minute and predicts frost a night ahead." },
  { owner: 5, name: "Chai Ledger", ago: 3, ships: 1, description: "Split-the-bill app for hostel roommates that understands who actually drank the chai." },
  { owner: 6, name: "Pixel Feijoada", ago: 4, ships: 3, description: "A cooking game where every recipe is a puzzle. You get a pot, a grid of ingredients and a grandmother who judges you." },
  { owner: 7, name: "Sawt", ago: 5, ships: 1, description: "Voice notes that turn into searchable, right-to-left friendly text notes. Works offline." },
  { owner: 8, name: "Bog Standard", ago: 6, ships: 2, description: "A linter for CSS that only complains about things that are actually broken." },
  { owner: 9, name: "Lantern", ago: 8, ships: 1, description: "Study-room booking for my school library. Replaced the paper sheet taped to the door; 140 students used it in the first week and the librarian asked for a display by the entrance." },
  { owner: 10, name: "Fietsroute", ago: 11, ships: 2, description: "Bike routes that avoid cobblestones." },
  { owner: 11, name: "Nordlys", ago: 14, ships: 1, description: "Aurora alerts for people who would rather sleep. It watches the forecast and the cloud cover and only wakes you when it's worth getting out of bed." },
  { owner: 12, name: "Samovar", ago: 19, ships: 1, description: "A self-hosted RSS reader with a reading queue that expires, so the unread count can't grow forever." },
  { owner: 13, name: "Still Cooking", ago: 0, ships: 1, state: "review", description: "Under review: should not be listed publicly." },
  { owner: 14, name: "Hidden One", ago: 2, ships: 1, state: "hidden", description: "Hidden by an admin: should not be listed publicly." },
];

const JOURNAL = [
  "called three people who might use this. two said the sign-up asks for too much, so I cut it to an email.",
  "wrote the landing page copy four times. the version that worked just says what it does.",
  "first stranger used it today and got stuck on the second screen. watched the recording twice, moved the button.",
  "priced it. asked five people what they'd pay and the answers were nothing like my guess.",
  "spent the session on the demo video. learned that nobody watches past twenty seconds, so the good part goes first.",
  "talked to a shop owner for half an hour. she doesn't want an app, she wants fewer phone calls. rethinking the pitch.",
];

// How many seeded people like each public project, by its place in PROJECTS.
const LIKES = [12, 0, 7, 3, 1, 9, 0, 2, 5, 1, 0, 4];

type SeedItem = { name: string; description: string; price: number; stock: number | null; onSale?: boolean };
// Oldest first; the shop lists the newest first. Prices are in whole coins here.
const ITEMS: SeedItem[] = [
  { name: "Retired tote bag", price: 60, stock: 4, onSale: false, description: "Taken off sale: only admins should see this." },
  { name: "Raspberry Pi 5 (8GB)", price: 620, stock: 6, description: "The board, a case and a power supply." },
  { name: "Mechanical keyboard", price: 540, stock: 3, description: "75% layout, hot-swappable switches, ships with tactile browns and a keycap puller." },
  { name: "Soldering iron kit", price: 310, stock: 12, description: "Temperature-controlled iron, stand, brass wool, solder and a practice board." },
  { name: "Domain for a year", price: 120, stock: null, description: "Any .com, .dev or .app you like, registered in your name for one year." },
  { name: "Hack Club hoodie", price: 260, stock: 0, description: "Heavyweight black hoodie with the embroidered logo. Back when the next batch arrives." },
  { name: "Framework laptop voucher", price: 4500, stock: 1, description: "Covers a Framework 13 DIY edition. One only, for whoever ships their way there first." },
  { name: "Orpheus plushie", price: 180, stock: 25, description: "A soft dinosaur for your desk. About 25cm tall and very patient with bugs." },
  { name: "Notebook & pen", price: 35, stock: null, description: "Dot grid, lies flat." },
  { name: "USB-C hub", price: 145, stock: 9, description: "HDMI, three USB-A, SD and 100W passthrough. For the laptop with exactly two ports that you are definitely still going to use for the next four years of school, hackathons and late-night debugging on the floor of an airport." },
  { name: "Cloud credits", price: 90, stock: null, description: "$25 of hosting credit on the provider you pick." },
  { name: "Sticker pack", price: 15, stock: 200, description: "Ten vinyl stickers, picked at random." },
];

// [buyer (index into PEOPLE), item name, status]
const ORDERS: [number, string, "waiting" | "fulfilled" | "refunded"][] = [
  [1, "Sticker pack", "fulfilled"],
  [1, "Orpheus plushie", "waiting"],
  [6, "Domain for a year", "fulfilled"],
  [6, "Notebook & pen", "refunded"],
  [2, "Cloud credits", "waiting"],
  [4, "USB-C hub", "waiting"],
  [8, "Sticker pack", "refunded"],
  [10, "Notebook & pen", "fulfilled"],
];

async function seedUserIds(): Promise<string[]> {
  const rows = await db().select({ id: users.id }).from(users).where(inArray(users.hcIdHash, SEED_IDS.map(hcIdHash)));
  return rows.map((r) => r.id);
}

async function remove() {
  const people = await seedUserIds();
  const projects = await db().select({ id: liteProjects.id }).from(liteProjects).where(or(like(liteProjects.slug, "seed-coins-%"), people.length ? inArray(liteProjects.userId, people) : undefined));
  const projectIds = projects.map((p) => p.id);
  const items = people.length ? await db().select().from(liteShopItems).where(inArray(liteShopItems.createdByUserId, people)) : [];
  const itemIds = items.map((i) => i.id);
  const ships = projectIds.length ? await db().select().from(liteShips).where(inArray(liteShips.projectId, projectIds)) : [];
  const shipIds = ships.map((s) => s.id);

  // Pictures an earlier `--pictures` run uploaded.
  const keys = items.map((i) => i.imageKey).filter((k): k is string => !!k);
  for (const s of ships) {
    const key = decrypt<ShipContent>(s.contentEnc, shipBinding("content_enc", s.id)).screenshotKey;
    if (key) keys.push(key);
  }

  await db().transaction(async (tx) => {
    const orderOf = [itemIds.length ? inArray(liteShopOrders.itemId, itemIds) : undefined, people.length ? inArray(liteShopOrders.userId, people) : undefined].filter((c) => !!c);
    if (orderOf.length) await tx.delete(liteShopOrders).where(or(...orderOf));
    if (projectIds.length) {
      await tx.delete(liteLedger).where(inArray(liteLedger.projectId, projectIds));
      await tx.delete(liteLapseEntries).where(inArray(liteLapseEntries.projectId, projectIds));
      await tx.delete(liteDays).where(inArray(liteDays.projectId, projectIds));
      if (shipIds.length) await tx.delete(liteShipReviews).where(inArray(liteShipReviews.shipId, shipIds));
      await tx.delete(liteShips).where(inArray(liteShips.projectId, projectIds));
      await tx.delete(liteProjects).where(inArray(liteProjects.id, projectIds));
    }
    if (itemIds.length) await tx.delete(liteShopItems).where(inArray(liteShopItems.id, itemIds));
    if (people.length) await tx.delete(users).where(inArray(users.id, people));
  });

  if (keys.length && screenshotStoreConfig()) for (const key of keys) await deleteScreenshot(key).catch(() => console.warn(`couldn't delete ${key} from the screenshot store`));
  console.log(`Removed ${people.length} seeded people, ${projectIds.length} projects, ${itemIds.length} shop items${keys.length ? ` and ${keys.length} pictures` : ""}.`);
}

/** A flat placeholder picture with the name on it, stored like a real screenshot. Only with `--pictures`. */
async function picture(label: string, n: number): Promise<string | null> {
  if (!args.has("--pictures")) return null;
  const hue = (n * 47) % 360;
  const text = label.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="750"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 70% 55%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360} 70% 35%)"/></linearGradient></defs><rect width="1200" height="750" fill="url(#g)"/><text x="600" y="400" font-family="Helvetica, Arial, sans-serif" font-size="84" font-weight="700" fill="white" text-anchor="middle">${text}</text></svg>`;
  return putScreenshot(await sharp(Buffer.from(svg)).webp({ quality: 80 }).toBuffer());
}

type Paid = { projectId: string; userId: string; shipId: string; day: string; hackatimeSeconds: number; lapseSeconds: number; multiplier: number };
const coinsFor = (p: Pick<Paid, "hackatimeSeconds" | "lapseSeconds" | "multiplier">) => Math.round((((p.hackatimeSeconds + p.lapseSeconds) / 3600) * RATE * p.multiplier) / 100);

async function seed() {
  const now = new Date();
  const earned = new Map<string, number>();

  // People.
  const ids = PEOPLE.map(() => randomUUID());
  await db().insert(users).values(
    PEOPLE.map((name, i) => {
      const pii = { hcId: SEED_IDS[i], name, email: `seed-${i}@example.com`, slackId: `USEED${i}`, address: ADDRESS };
      return { id: ids[i], hcIdHash: hcIdHash(SEED_IDS[i]), piiEnc: encrypt(pii, piiBinding(ids[i])), createdAt: new Date(now.getTime() - (30 - i) * DAY) };
    }),
  );
  const reviewer = ids[0];
  await db().insert(liteParticipants).values(ids.slice(1).map((userId, i) => ({ userId, timezone: ZONES[i % ZONES.length], joinedAt: new Date(now.getTime() - (28 - i) * DAY), tourSeenAt: now })));

  /** One project with `count` ships, the latest decided `ago` days back. Every day a ship covers is paid if the ship is approved. */
  async function project(userId: string, p: { name: string; description: string; slug: string; ships: number; ago: number; state?: "review" | "hidden"; plain?: boolean }, n: number) {
    const projectId = randomUUID();
    const hackatimeName = p.slug;
    await db().insert(liteProjects).values({
      id: projectId,
      userId,
      slug: p.slug,
      nameEnc: encrypt(p.name, projectBinding("name_enc", projectId)),
      descriptionEnc: encrypt(p.description, projectBinding("description_enc", projectId)),
      hackatimeProjectEnc: encrypt(hackatimeName, projectBinding("hackatime_project_enc", projectId)),
      hackatimeIdEnc: encrypt(`seed-${n}`, projectBinding("hackatime_id_enc", projectId)),
      hackatimeKey: liteKey("hackatime-project", `seed|${projectId}`),
      hiddenAt: p.state === "hidden" || p.plain ? now : null,
      createdAt: new Date(now.getTime() - (p.ago + p.ships * 7 + 3) * DAY),
    });
    for (let k = 0; k < p.ships; k++) {
      const shipId = randomUUID();
      const number = p.ships - k;
      const decidedAt = new Date(now.getTime() - (p.ago + k * 7) * DAY - ((n * 53) % 600) * 60_000);
      const submittedAt = new Date(decidedAt.getTime() - 20 * 3_600_000);
      const through = new Date(submittedAt.getTime() - DAY);
      const approved = p.state !== "review";
      const content: ShipContent = {
        codeUrl: `https://github.com/example/${p.slug}`,
        playableUrl: `https://${p.slug}.example.com`,
        description: number === 1 ? `First release of ${p.name}: the smallest version that does the job end to end.` : `Release ${number}: fixed what people tripped over in the last one and added the thing they kept asking for.`,
      };
      const key = approved && !p.plain ? await picture(p.name, n + k) : null;
      if (key) content.screenshotKey = key;
      await db().insert(liteShips).values({
        id: shipId,
        projectId,
        number,
        status: approved ? "approved" : "submitted",
        contentEnc: encrypt(content, shipBinding("content_enc", shipId)),
        submittedAt,
        throughDay: dayOf(through),
        justificationEnc: approved ? encrypt("seeded", shipBinding("justification_enc", shipId)) : null,
        decidedByUserId: approved ? reviewer : null,
        decidedAt: approved ? decidedAt : null,
        createdAt: new Date(submittedAt.getTime() - 4 * DAY),
        updatedAt: approved ? decidedAt : submittedAt,
      });
      if (approved) {
        const reviewId = randomUUID();
        await db().insert(liteShipReviews).values({ id: reviewId, shipId, decision: "approve", justificationEnc: encrypt("seeded", reviewBinding("justification_enc", reviewId)), decidedByUserId: reviewer, decidedAt });
      }
      for (let d = 0; d < 4; d++) {
        const day = dayOf(new Date(through.getTime() - (3 - d) * DAY));
        const hackatimeSeconds = p.plain ? 10_800 : 3600 + ((n * 1700 + k * 900 + d * 1300) % 7200);
        await db().insert(liteDays).values({ projectId, day, hackatimeSeconds, syncedAt: submittedAt, shipId });
        // Every other day has a Lapse recording inside its Hackatime time, with a journal entry linking to it.
        let lapseSeconds = 0;
        let business = 0;
        if (!p.plain && (d + n) % 2 === 0) {
          const entryId = randomUUID();
          const kind = (n + d) % 3 === 0 ? "technical" : "business";
          const url = `https://lapse.hackclub.com/timelapse/seed-${entryId}`;
          lapseSeconds = Math.min(hackatimeSeconds, (25 + ((n * 13 + d * 17) % 60)) * 60);
          if (kind === "business") business = lapseSeconds;
          await db().insert(liteLapseEntries).values({
            id: entryId,
            projectId,
            userId,
            day,
            kind,
            urlEnc: encrypt(url, lapseBinding("url_enc", entryId)),
            urlKey: liteKey("lapse-link", url),
            journalEnc: encrypt(JOURNAL[(n + k + d) % JOURNAL.length], lapseBinding("journal_enc", entryId)),
            shipId,
            createdAt: new Date(through.getTime() - (3 - d) * DAY),
          });
          await db().insert(liteLapseTime).values({ entryId, day, seconds: lapseSeconds });
          await db().update(liteDays).set({ lapseSeconds }).where(and(eq(liteDays.projectId, projectId), eq(liteDays.day, day)));
        } else if (!p.plain && d === 1) {
          // And now and then a journal entry with no recording at all.
          const entryId = randomUUID();
          await db().insert(liteLapseEntries).values({ id: entryId, projectId, userId, day, kind: "technical", journalEnc: encrypt(JOURNAL[(n + d) % JOURNAL.length], lapseBinding("journal_enc", entryId)), shipId, createdAt: new Date(through.getTime() - (3 - d) * DAY) });
        }
        if (approved) {
          // The ledger keeps what was paid as technical time and as business time.
          const paid = { projectId, userId, shipId, day, hackatimeSeconds: hackatimeSeconds - business, lapseSeconds: business, multiplier: p.plain ? 100 : 100 + d * 10 };
          const coins = coinsFor(paid);
          await db().insert(liteLedger).values({ ...paid, rate: RATE, coins, createdAt: decidedAt });
          earned.set(userId, (earned.get(userId) ?? 0) + coins);
        }
      }
    }
    return projectId;
  }

  let liked = 0;
  for (const [n, p] of PROJECTS.entries()) {
    const slug = p.name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const projectId = await project(ids[p.owner], { ...p, slug }, n);
    // Likes, spread unevenly so the feed shows none, one and many. Never the owner's own, and only on
    // public projects. They go when the seeded people and projects are removed.
    const fans = p.state ? [] : ids.filter((id, i) => i > 0 && i !== p.owner).slice(0, LIKES[n % LIKES.length]);
    if (fans.length) await db().insert(liteProjectLikes).values(fans.map((userId, i) => ({ projectId, userId, createdAt: new Date(now.getTime() - i * 3_600_000) })));
    liked += fans.length;
  }

  // A balance for the people who really signed in here, so the shop shows things they can and can't afford.
  let funded = 0;
  if (!args.has("--no-coins")) {
    const real = await db().select({ userId: liteParticipants.userId }).from(liteParticipants);
    for (const { userId } of real.filter((r) => !(ids as string[]).includes(r.userId))) {
      await project(userId, { name: "Seed coins (local only)", description: "Holds the balance the seed script gave you.", slug: `seed-coins-${userId.slice(0, 8)}`, ships: 1, ago: 1, plain: true }, 100 + funded);
      funded++;
    }
  }

  // The shop.
  const itemIds = new Map<string, { id: string; price: number }>();
  for (const [n, item] of ITEMS.entries()) {
    const id = randomUUID();
    const at = new Date(now.getTime() - (ITEMS.length - n) * 3_600_000);
    await db().insert(liteShopItems).values({ id, name: item.name, description: item.description, imageKey: await picture(item.name, n + 5), price: item.price * 100, stock: item.stock, onSale: item.onSale ?? true, createdByUserId: reviewer, createdAt: at, updatedAt: at });
    itemIds.set(item.name, { id, price: item.price * 100 });
  }
  let ordered = 0;
  for (const [n, [buyer, name, status]] of ORDERS.entries()) {
    const item = itemIds.get(name)!;
    const userId = ids[buyer];
    if ((earned.get(userId) ?? 0) < item.price) continue;
    if (status !== "refunded") earned.set(userId, earned.get(userId)! - item.price);
    const id = randomUUID();
    const createdAt = new Date(now.getTime() - (ORDERS.length - n) * 7 * 3_600_000);
    const later = new Date(createdAt.getTime() + 5 * 3_600_000);
    await db().insert(liteShopOrders).values({
      id,
      userId,
      itemId: item.id,
      itemName: name,
      price: item.price,
      addressEnc: encrypt(ADDRESS, orderBinding(id)),
      status,
      checkoutToken: `seed-${id}`,
      createdAt,
      ...(status === "fulfilled" ? { fulfilledAt: later, fulfilledByUserId: reviewer } : {}),
      ...(status === "refunded" ? { refundedAt: later, refundedByUserId: reviewer } : {}),
    });
    ordered++;
  }

  const listed = PROJECTS.filter((p) => !p.state).length;
  console.log(`Seeded ${PEOPLE.length} people, ${PROJECTS.length} projects (${listed} public), ${ITEMS.length} shop items, ${ordered} orders and ${liked} likes.`);
  if (funded) console.log(`Gave ${funded} existing participant${funded === 1 ? "" : "s"} 120 coins each, held in a hidden project.`);
}

async function main() {
  const host = new URL(env().DATABASE_URL).hostname;
  if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(host)) throw new Error(`Refusing to seed ${host}: this script only runs against a local database.`);
  if (args.has("--pictures") && !screenshotStoreConfig()) throw new Error("--pictures needs the screenshot store (R2_*) configured.");
  await db().select({ id: users.id }).from(users).where(eq(users.id, randomUUID())); // fail early if the database is down
  await remove();
  if (!args.has("--remove")) await seed();
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(closeDb);
