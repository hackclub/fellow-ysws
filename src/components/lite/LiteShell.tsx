import Link from "next/link";
import type { ReactNode } from "react";
import { NavLinks, type NavItem } from "@/components/NavLinks";
import { SiteFooter } from "@/components/SiteFooter";

export const LITE_NAME = "Hack Club Fellows Lite";

/** Lite's own navigation. Paths are as the Lite host serves them (the proxy maps them to /lite). */
export function liteNavItems(signedIn: boolean, isAdmin: boolean): NavItem[] {
  const items: NavItem[] = [{ href: "/", label: "Projects" }];
  items.push(signedIn ? { href: "/dashboard", label: "Dashboard" } : { href: "/auth/start?next=/dashboard", label: "Sign in" });
  if (isAdmin) items.push({ href: "/admin", label: "Review" });
  return items;
}

/** The Fellows Lite header and footer. Nothing here names or links to Fellows Fund. */
export function LiteShell({ signedIn, isAdmin, children }: { signedIn: boolean; isAdmin: boolean; children: ReactNode }) {
  return (
    <div className="lite">
      <header className="container site-header">
        <Link href="/" className="site-name">
          {LITE_NAME}
        </Link>
        <NavLinks items={liteNavItems(signedIn, isAdmin)} />
      </header>
      {children}
      <SiteFooter />
    </div>
  );
}
