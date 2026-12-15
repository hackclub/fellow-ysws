"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string };

export function NavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="site-nav" aria-label="Main">
      {items.map((item) => {
        // A link to a section of the home page (/#faq) is never "the current page".
        const current = !item.href.includes("#") && (item.href === "/" ? pathname === "/" : pathname.startsWith(item.href));
        return (
          <Link key={item.href} href={item.href} aria-current={current ? "page" : undefined}>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
