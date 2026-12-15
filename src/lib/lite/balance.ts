import "server-only";
import { and, eq, ne, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { liteLedger, liteShopOrders } from "@/db/schema";
import type { Tx } from "@/lib/locks";

type Conn = Db | Tx;

/**
 * A participant's spendable balance, in hundredths: every paid day, minus every order that hasn't
 * been refunded. Pending coins are not in it. This is the only place the balance is worked out.
 */
export async function balanceOf(conn: Conn, userId: string): Promise<number> {
  const [earned] = await conn
    .select({ total: sql<string>`coalesce(sum(${liteLedger.coins}), 0)` })
    .from(liteLedger)
    .where(eq(liteLedger.userId, userId));
  const [spent] = await conn
    .select({ total: sql<string>`coalesce(sum(${liteShopOrders.price}), 0)` })
    .from(liteShopOrders)
    .where(and(eq(liteShopOrders.userId, userId), ne(liteShopOrders.status, "refunded")));
  return Number(earned.total) - Number(spent.total);
}
