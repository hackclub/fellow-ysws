// Shipping addresses for the Fellows Lite shop. Pure. The address itself always comes from Hack Club
// Auth (see openspec/changes/lite-city-shop/design.md decision 9); Lite has no address form.
import type { PostalAddress } from "@/lib/auth/providers";

/** The four parts a parcel can't be sent without. */
export function shippable(address: PostalAddress | null | undefined): address is PostalAddress {
  return !!address && !!address.line1 && !!address.city && !!address.postalCode && !!address.country;
}

/** One line per row of an address label. */
export function addressLines(a: PostalAddress): string[] {
  return [a.line1, a.line2, [a.city, a.state, a.postalCode].filter(Boolean).join(", "), a.country].filter((l): l is string => !!l);
}
