import type { ReactNode } from "react";
import type { NavItem } from "@/components/NavLinks";
import { SiteFooter } from "@/components/SiteFooter";
import { LiteHeader } from "./LiteHeader";
import { LITE_SIGN_IN } from "./nav";
import { TransitionCover } from "./TransitionCover";

export { LITE_NAME, LITE_SIGN_IN, liteNavItems } from "./nav";

/** The footer's first column on the Lite site. */
export function liteFooterLinks(fundUrl: string): NavItem[] {
  return [
    { href: LITE_SIGN_IN, label: "Join FELLOWS LITE™" },
    { href: "/projects", label: "Projects" },
    { href: fundUrl, label: "FELLOWS FUND™" },
    { href: "/#faq", label: "FAQ" },
  ];
}

/** The Fellows Lite header and footer. The header is Lite's alone; the footer links to Fellows Fund. Both are gone once signed in, so nothing sits around the city. */
export function LiteShell({
  signedIn,
  isAdmin,
  fundUrl,
  children,
}: {
  signedIn: boolean;
  isAdmin: boolean;
  fundUrl: string;
  children: ReactNode;
}) {
  return (
    <div className="lite">
      <LiteHeader signedIn={signedIn} isAdmin={isAdmin} />
      <TransitionCover>{children}</TransitionCover>
      {!signedIn && <SiteFooter fellows={liteFooterLinks(fundUrl)} source="fellows-lite" />}
    </div>
  );
}
