"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { loadFeedAction } from "@/app/lite/(facebook)/actions";
import { releasesLabel, type FeedItem } from "@/lib/lite/feed";
import type { ViewerKind } from "@/lib/lite/viewer";
import { LikeButton } from "./LikeButton";

// The projects feed: one project fills the column, and scrolling comes to rest on the next one.
// The server draws the first part; this adds the older parts as the end comes near, and moves one
// project at a time for the previous and next links and for the arrow, J and K keys. With scripting
// off every link here still goes somewhere: previous and next are anchors to the neighbouring
// project, and the last project's "older projects" link opens the next part as a page.
// See openspec/changes/lite-facebook/design.md decision 5.

const anchor = (slug: string) => `p-${slug}`;
const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
const still = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Feed({ initial, next: firstNext, total, viewer, after }: { initial: FeedItem[]; next: string | null; total: number; viewer: ViewerKind; after: string | null }) {
  const [items, setItems] = useState(initial);
  const [next, setNext] = useState(firstNext);
  const [failed, setFailed] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const loading = useRef(false);
  // Set when "next" is asked for on the last loaded project: once the older ones arrive, move on to them.
  const wanted = useRef<string | null>(null);
  // The project a move is on its way to. Another step taken before it gets there starts from here,
  // so three quick presses move three projects, not one.
  const heading = useRef<{ slug: string; until: number } | null>(null);

  const load = useCallback(async () => {
    if (!next || loading.current) return;
    loading.current = true;
    try {
      const part = await loadFeedAction(next);
      setItems((now) => [...now, ...part.items.filter((i) => !now.some((n) => n.slug === i.slug))]);
      setNext(part.next);
      setFailed(false);
    } catch {
      // The link under the last project still opens the older ones as a page.
      setFailed(true);
      wanted.current = null;
    } finally {
      loading.current = false;
    }
  }, [next]);

  const show = useCallback((slug: string) => {
    const root = list.current;
    const el = root?.querySelector<HTMLElement>(`#${CSS.escape(anchor(slug))}`);
    if (!root || !el) return;
    const behavior = still() ? "auto" : "smooth";
    heading.current = behavior === "smooth" ? { slug, until: Date.now() + 900 } : null;
    // In a very short window the feed doesn't scroll by itself: the page does.
    if (root.scrollHeight > root.clientHeight + 1) root.scrollTo({ top: el.offsetTop, behavior });
    else el.scrollIntoView({ block: "start", behavior });
  }, []);

  /** Moves one project back or forward from the one that is showing. */
  const step = useCallback(
    (by: 1 | -1, from?: string) => {
      const el = list.current;
      if (!el) return;
      const reels = [...el.querySelectorAll<HTMLElement>(":scope > li")];
      const aimed = heading.current && heading.current.until > Date.now() ? heading.current.slug : null;
      let at = from || aimed ? items.findIndex((i) => i.slug === (from ?? aimed)) : -1;
      if (at < 0) {
        // Whichever project's top is nearest the top of what is showing.
        const top = el.scrollHeight > el.clientHeight + 1 ? el.getBoundingClientRect().top : 0;
        const off = (r: HTMLElement) => Math.abs(r.getBoundingClientRect().top - top);
        at = reels.reduce((best, r, i) => (off(r) < off(reels[best]) ? i : best), 0);
      }
      const to = items[at + by];
      if (to) show(to.slug);
      else if (by === 1 && next && items[at]) {
        wanted.current = items[at].slug;
        void load();
      }
    },
    [items, next, load, show],
  );

  // The older projects asked for with "next" have arrived: go to the first of them.
  useEffect(() => {
    if (!wanted.current) return;
    const to = items[items.findIndex((i) => i.slug === wanted.current) + 1];
    if (to) {
      wanted.current = null;
      show(to.slug);
    }
  }, [items, show]);

  // Fetch the next part while the last loaded project is still a screen away.
  const lastSlug = items.at(-1)?.slug;
  useEffect(() => {
    const root = list.current;
    const last = root?.querySelector(":scope > li:last-child");
    if (!root || !last || !next || failed) return;
    const seen = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && void load(), { root, rootMargin: "0px 0px 100% 0px" });
    seen.observe(last);
    return () => seen.disconnect();
  }, [lastSlug, next, failed, load]);

  // Once a move has arrived, the next step starts from wherever the feed is showing.
  useEffect(() => {
    const root = list.current;
    const arrived = () => (heading.current = null);
    root?.addEventListener("scrollend", arrived);
    return () => root?.removeEventListener("scrollend", arrived);
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      const by = e.key === "ArrowDown" || e.key === "j" || e.key === "J" ? 1 : e.key === "ArrowUp" || e.key === "k" || e.key === "K" ? -1 : 0;
      if (!by) return;
      e.preventDefault();
      step(by);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);

  const go = (by: 1 | -1, from: string) => (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    step(by, from);
  };
  const older = next ? `/projects?after=${encodeURIComponent(next)}` : null;
  const here = `/projects${after ? `?after=${encodeURIComponent(after)}` : ""}`;

  return (
    <ul className="fb-feed" ref={list} data-testid="lite-directory">
      {items.map((item, i) => {
        const before = items[i - 1];
        const following = items[i + 1];
        const last = i === items.length - 1;
        return (
          <li key={item.slug} id={anchor(item.slug)} className="fb-reel" data-testid="fb-reel" data-slug={item.slug} aria-label={`${item.name}, project ${item.position} of ${total}`}>
            <article className="fb-box fb-reel-box">
              <h2 className="fb-bar">
                <Link href={`/p/${item.slug}`}>{item.name}</Link>
                <span className="fb-bar-aside">
                  <span data-testid="fb-position">
                    {item.position} of {Math.max(total, item.position)}
                  </span>
                  {before ? (
                    <a href={`#${anchor(before.slug)}`} onClick={go(-1, item.slug)}>
                      previous
                    </a>
                  ) : (
                    <span className="fb-off">previous</span>
                  )}
                  {following ? (
                    <a href={`#${anchor(following.slug)}`} onClick={go(1, item.slug)}>
                      next
                    </a>
                  ) : older ? (
                    <a href={older} onClick={go(1, item.slug)}>
                      next
                    </a>
                  ) : (
                    <span className="fb-off">next</span>
                  )}
                </span>
              </h2>
              <Link href={`/p/${item.slug}`} className="fb-picture" tabIndex={-1} aria-hidden="true">
                {item.screenshotUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.screenshotUrl} alt="" loading={i < 2 ? "eager" : "lazy"} />
                ) : (
                  <span className="fb-no-picture">no picture yet</span>
                )}
              </Link>
              <div className="fb-reel-text">
                <p className="fb-reel-meta">
                  by {item.ownerFirstName} · {releasesLabel(item.releases)} · updated {item.lastShipped}
                </p>
                <p className="fb-reel-about">{item.excerpt}</p>
              </div>
              <div className="fb-reel-actions">
                <LikeButton like={item.like} viewer={viewer} back={`${here}#${anchor(item.slug)}`} />
                <Link href={`/p/${item.slug}`} className="fb-reel-open">
                  View profile
                </Link>
              </div>
              {last && (
                <p className="fb-reel-end" data-testid="fb-feed-end">
                  {older ? (
                    <a href={older} onClick={go(1, item.slug)}>
                      older projects
                    </a>
                  ) : (
                    "that's every project. you've reached the first one."
                  )}
                </p>
              )}
            </article>
          </li>
        );
      })}
    </ul>
  );
}
