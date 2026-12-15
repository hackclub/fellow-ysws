import type { NavItem } from "@/components/NavLinks";

export const LITE_NAME = "Hack Club Fellows Lite™";
export const LITE_SIGN_IN = "/auth/start?next=/dashboard";

/** Lite's own navigation. Paths are as the Lite host serves them (the proxy maps them to /lite). */
export function liteNavItems(signedIn: boolean, isAdmin: boolean): NavItem[] {
  const items: NavItem[] = [
    { href: "/#how", label: "How it works" },
    { href: "/#compare", label: "Lite or Fund?" },
    { href: "/#faq", label: "FAQ" },
  ];
  if (signedIn) items.push({ href: "/dashboard", label: "Dashboard" }, { href: "/shop", label: "Shop" });
  else items.push({ href: LITE_SIGN_IN, label: "Sign in" });
  if (isAdmin) items.push({ href: "/admin", label: "Review" });
  return items;
}
