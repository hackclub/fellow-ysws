import type { ReactNode } from "react";
import type { NavItem } from "./NavLinks";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

export function navItems(signedIn: boolean, isAdmin: boolean): NavItem[] {
  const items: NavItem[] = [
    { href: "/apply", label: "Apply" },
    { href: "/#how", label: "How it works" },
    { href: "/#compare", label: "Fund or Lite?" },
    { href: "/#faq", label: "FAQ" },
  ];
  // The applicant portal has no other way in.
  if (signedIn) items.push({ href: "/submissions", label: "Submissions" });
  if (isAdmin) items.push({ href: "/admin", label: "Review" });
  return items;
}

/** The footer's first column on the Fund site. Fellows Lite is listed only while it has an address. */
export function fundFooterLinks(liteUrl: string | null): NavItem[] {
  return [
    { href: "/apply", label: "Apply to FELLOWS FUND™" },
    ...(liteUrl ? [{ href: liteUrl, label: "FELLOWS LITE™" }] : []),
    { href: "/docs", label: "Docs" },
    { href: "/#faq", label: "FAQ" },
  ];
}

export function SiteShell({
  signedIn,
  isAdmin,
  liteUrl,
  children,
}: {
  signedIn: boolean;
  isAdmin: boolean;
  liteUrl: string | null;
  children: ReactNode;
}) {
  return (
    <>
      <SiteHeader items={navItems(signedIn, isAdmin)} />
      {children}
      <SiteFooter fellows={fundFooterLinks(liteUrl)} source="fellows" />
    </>
  );
}
