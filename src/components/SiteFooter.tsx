import { HACK_CLUB_LINE, SLACK_URL } from "@/content/compare";
import type { NavItem } from "./NavLinks";

const shared = [
  {
    title: "Community",
    links: [
      { href: SLACK_URL, label: "Join our Slack" },
      { href: "https://events.hackclub.com/", label: "Community events" },
      { href: "https://workshops.hackclub.com/", label: "Workshops" },
      { href: "https://hackclub.com/conduct/", label: "Code of conduct" },
    ],
  },
  {
    title: "Hack Club",
    links: [
      { href: "https://hackclub.com/philosophy/", label: "Philosophy" },
      { href: "https://hackclub.com/team/", label: "Our team & board" },
      { href: "https://hackclub.com/philanthropy/", label: "Donate" },
      { href: "https://hackclub.com/privacy-and-terms", label: "Privacy and terms" },
    ],
  },
];

/**
 * One line about Hack Club and three columns of links. `fellows` is the first column, which differs
 * between the Fund and Lite sites; the other two are the standard Hack Club links.
 */
export function SiteFooter({ fellows, source }: { fellows: NavItem[]; source: string }) {
  const groups = [{ title: "Fellows", links: fellows }, ...shared];
  return (
    <footer className="site-footer">
      <div className="container site-footer-inner">
        <p className="site-footer-about">
          a project by {HACK_CLUB_LINE}.{" "}
          <a href={`${SLACK_URL}?utm_source=${source}`} className="accent">
            come say hi on slack
          </a>
          .
        </p>
        <nav aria-label="Footer" className="site-footer-nav">
          {groups.map((group) => (
            <div key={group.title} className="stack-sm">
              <h3>{group.title}</h3>
              <ul>
                {group.links.map((link) => (
                  <li key={link.href + link.label}>
                    <a href={link.href}>{link.label}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
    </footer>
  );
}
