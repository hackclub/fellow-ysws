"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NavLinks } from "@/components/NavLinks";
import { LITE_NAME, liteNavItems } from "./nav";

/**
 * What sits above a Lite page. Signed out, and on the home page, it is the site's navigation.
 * Signed in, there is no navigation bar: the city is how you get around. Each page inside has one
 * quiet link back to the city, set in the page's own column above its heading. The shop carries
 * that link in its own bar (see ShopBar), and the city itself has nothing above it.
 */
export function LiteHeader({ signedIn, isAdmin }: { signedIn: boolean; isAdmin: boolean }) {
  const pathname = usePathname();
  if (signedIn && pathname !== "/") {
    // The city, and the join step before it, have nowhere to go back to. The shop's bar has its own way back.
    if (pathname === "/dashboard" || pathname.startsWith("/join") || pathname === "/shop" || pathname.startsWith("/shop/")) return null;
    return (
      <nav className="container app-bar" aria-label="Main" data-testid="lite-back">
        <Link href="/dashboard" className="app-back">
          <span aria-hidden="true">←</span> Back to the city
        </Link>
      </nav>
    );
  }
  return (
    <header className="container site-header">
      <Link href="/" className="site-name">
        {LITE_NAME}
      </Link>
      <NavLinks items={liteNavItems(signedIn, isAdmin)} />
    </header>
  );
}
