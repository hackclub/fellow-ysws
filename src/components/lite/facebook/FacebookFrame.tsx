import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import type { NavItem } from "@/components/NavLinks";
import { START_PROJECT } from "@/lib/lite/garage/room";
import type { ViewerKind } from "@/lib/lite/viewer";
import { QuickSearch, QuickSearchForm } from "./QuickSearch";

// The frame around the public project pages: what is inside the city's "facebook" building. It is
// made to look like a social network from 2005 (a blue header, a dashed side column, boxes with blue
// title bars) from our own markup and CSS alone. It stands in for the site's navigation on these
// pages, for everyone. See openspec/changes/lite-facebook/design.md decisions 2 to 4.

const FEED = "/projects";

/** The header's links: the way around for whoever is looking. A participant's last link is the way back to the city. */
export function frameLinks(viewer: ViewerKind): NavItem[] {
  if (viewer === "participant") return [{ href: FEED, label: "home" }, { href: "/hq", label: "my projects" }, { href: "/dashboard", label: "back to the city" }];
  if (viewer === "unjoined") return [{ href: FEED, label: "home" }, { href: `/join?next=${FEED}`, label: "join" }];
  return [{ href: FEED, label: "home" }, { href: `/auth/start?next=${FEED}`, label: "sign in" }];
}

/** The side column's menu: where the projects are, and where your own are made. */
function menuLinks(viewer: ViewerKind): NavItem[] {
  if (viewer === "participant") return [{ href: FEED, label: "All Projects" }, { href: "/hq", label: "My Projects" }, { href: START_PROJECT, label: "Start a Project" }, { href: "/shop", label: "Shop" }];
  if (viewer === "unjoined") return [{ href: FEED, label: "All Projects" }, { href: `/join?next=${FEED}`, label: "Join Fellows Lite" }];
  return [{ href: FEED, label: "All Projects" }, { href: `/auth/start?next=${FEED}`, label: "Sign In" }, { href: "/", label: "About Fellows Lite" }];
}

export function FacebookFrame({ viewer, footer, children }: { viewer: ViewerKind; footer: NavItem[]; children: ReactNode }) {
  return (
    <div className="fb" data-testid="fb-frame" data-viewer={viewer}>
      <header className="fb-head">
        <Link href={FEED} className="fb-mark" aria-label="thefacebook, the Fellows Lite projects">
          <span aria-hidden="true">[ thefacebook ]</span>
        </Link>
        <nav className="fb-nav" aria-label="Main">
          {frameLinks(viewer).map((l) => (
            <Link key={l.label} href={l.href}>
              {l.label}
            </Link>
          ))}
        </nav>
      </header>
      <div className="fb-body">
        <aside className="fb-side">
          <div className="fb-dashed">
            {/* The box reads what was searched for from the address, which a layout can't. Until it has, the same form stands empty. */}
            <Suspense fallback={<QuickSearchForm query="" />}>
              <QuickSearch />
            </Suspense>
          </div>
          <nav className="fb-dashed fb-menu" aria-label="Menu">
            <ul>
              {menuLinks(viewer).map((l) => (
                <li key={l.label}>
                  <Link href={l.href}>{l.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        </aside>
        <main className="fb-main">{children}</main>
      </div>
      {/* Shown on the feed only, where the frame fills the screen and the site's footer is put away. */}
      <footer className="fb-foot">
        <span>a Hack Club production</span>
        {footer.map((l) => (
          <a key={l.label} href={l.href}>
            {l.label}
          </a>
        ))}
      </footer>
    </div>
  );
}

/** A box with a blue title bar, the frame's one building block. */
export function FbBox({ title, aside, children, className = "", id }: { title: ReactNode; aside?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section className={`fb-box ${className}`.trim()} aria-labelledby={id}>
      <h2 className="fb-bar" id={id}>
        <span>{title}</span>
        {aside && <span className="fb-bar-aside">{aside}</span>}
      </h2>
      <div className="fb-box-body">{children}</div>
    </section>
  );
}
