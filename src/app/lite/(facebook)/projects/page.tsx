import Link from "next/link";
import { connection } from "next/server";
import { FbBox } from "@/components/lite/facebook/FacebookFrame";
import { Feed } from "@/components/lite/facebook/Feed";
import { recordVisit } from "@/lib/funnel";
import { requireLite } from "@/lib/lite/config";
import { feedDate, feedItem, FEED_PAGE_SIZE, likesLabel, releasesLabel } from "@/lib/lite/feed";
import { parseCursor, publicProjectsPage, searchPublicProjects, SEARCH_RESULTS_MAX, type SearchResult } from "@/lib/lite/public";
import { liteViewer } from "@/lib/lite/viewer";

export const metadata = { title: "Projects — Hack Club Fellows Lite" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/**
 * Every public Fellows Lite project, open to anyone, signed in or not. Without `?q` it is the feed:
 * one project at a time, most recently approved first, starting after `?after` when that is given.
 * With `?q` it is the list of projects whose name contains it.
 */
export default async function LiteProjects({ searchParams }: Props) {
  requireLite();
  // The feed changes as ships are approved, so it is read on every request. Without this the build
  // tries to draw the page ahead of time and waits on a database it can't reach.
  await connection();
  await recordVisit("lite");
  const q = await searchParams;
  const viewer = await liteViewer();
  const found = await searchPublicProjects(one(q.q), viewer.id);
  if (found) return <SearchResults found={found} />;

  const after = parseCursor(one(q.after)) ? one(q.after)! : null;
  const page = await publicProjectsPage(after, FEED_PAGE_SIZE, viewer.id);
  return (
    <>
      <h1 className="fb-title">
        <span>Projects</span>
        <span className="fb-title-aside">Fellows Lite</span>
      </h1>
      {page.projects.length === 0 ? (
        <div className="fb-page">
          <FbBox title={after ? "No older projects" : "Nothing here yet"} id="fb-empty">
            {after ? (
              <p>
                there is nothing older than that. <Link href="/projects">back to the newest projects</Link>
              </p>
            ) : (
              <p>nothing has been released yet. the first approved projects will show up here, with what their makers learned along the way.</p>
            )}
          </FbBox>
        </div>
      ) : (
        <Feed key={after ?? ""} initial={page.projects.map((p, i) => feedItem(p, page.start + i))} next={page.next} total={page.total} viewer={viewer.kind} after={after} />
      )}
    </>
  );
}

function SearchResults({ found }: { found: SearchResult }) {
  const { query, projects, more } = found;
  return (
    <>
      <h1 className="fb-title">
        <span>Search Projects</span>
        <span className="fb-title-aside">Fellows Lite</span>
      </h1>
      <div className="fb-page">
        <FbBox title={projects.length ? `Projects named like "${query}"` : "No projects matched"} aside={projects.length ? `${projects.length} found` : undefined} id="fb-results">
          {projects.length === 0 ? (
            <p data-testid="fb-no-results">
              no projects matched &ldquo;{query}&rdquo;. search looks at project names only. <Link href="/projects">back to all projects</Link>
            </p>
          ) : (
            <>
              <ol className="fb-results" data-testid="fb-results">
                {projects.map((p) => (
                  <li key={p.slug}>
                    <Link href={`/p/${p.slug}`} className="fb-thumb" tabIndex={-1} aria-hidden="true">
                      {p.latestScreenshotUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.latestScreenshotUrl} alt="" loading="lazy" />
                      ) : (
                        <span className="fb-no-picture">?</span>
                      )}
                    </Link>
                    <div>
                      <Link href={`/p/${p.slug}`} className="fb-result-name">
                        {p.name}
                      </Link>
                      <p>
                        by {p.ownerFirstName} · {releasesLabel(p.ships.length)} · updated {feedDate(p.lastShippedAt)}
                      </p>
                      <p className="fb-quiet">{likesLabel(p.likes)}</p>
                    </div>
                  </li>
                ))}
              </ol>
              {more && (
                <p className="fb-quiet" data-testid="fb-results-more">
                  only the first {SEARCH_RESULTS_MAX} are shown. type more of the name to narrow it down.
                </p>
              )}
              <p>
                <Link href="/projects">back to all projects</Link>
              </p>
            </>
          )}
        </FbBox>
      </div>
    </>
  );
}
