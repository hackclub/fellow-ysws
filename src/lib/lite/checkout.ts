import "server-only";
import { cookies } from "next/headers";
import type { PostalAddress } from "@/lib/auth/providers";
import { decrypt, encrypt } from "@/lib/crypto";
import { requireLite } from "./config";

/**
 * A checkout in progress: the address Hack Club Auth just returned, held between the OAuth callback
 * and the buyer's confirmation. It lives only in this sealed, httpOnly cookie for ten minutes, so an
 * abandoned checkout leaves no address in the database. See design.md decision 9.
 */
export type Checkout = { userId: string; itemId: string; address: PostalAddress; token: string };

const NAME = "ff_lite_checkout";
const PATH = "/shop";
const binding = { table: "cookie", column: NAME, rowId: "checkout" };

export async function saveCheckout(checkout: Checkout) {
  (await cookies()).set(NAME, encrypt(checkout, binding), {
    httpOnly: true,
    secure: !requireLite().startsWith("http://"),
    sameSite: "lax",
    path: PATH,
    maxAge: 600,
  });
}

/** The checkout in progress, or null if there is none, it expired or it was tampered with. */
export async function readCheckout(): Promise<Checkout | null> {
  const raw = (await cookies()).get(NAME)?.value;
  if (!raw) return null;
  try {
    return decrypt<Checkout>(raw, binding);
  } catch {
    return null;
  }
}

/** Only callable from a server action or route handler. */
export async function clearCheckout() {
  (await cookies()).delete({ name: NAME, path: PATH });
}
