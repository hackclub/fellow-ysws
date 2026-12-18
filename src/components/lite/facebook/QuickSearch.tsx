"use client";

import { useSearchParams } from "next/navigation";
import { SEARCH_QUERY_MAX, searchQuery } from "@/lib/lite/feed";

/** The side column's search box: a plain form that opens the projects page with `?q=`. It works with scripting off. */
export function QuickSearchForm({ query }: { query: string }) {
  return (
    <form action="/projects" method="get" role="search" className="fb-search">
      <input id="fb-q" name="q" type="search" defaultValue={query} maxLength={SEARCH_QUERY_MAX} autoComplete="off" />
      <div className="fb-search-row">
        <label htmlFor="fb-q">quick search</label>
        <button type="submit">go</button>
      </div>
    </form>
  );
}

/** The same box, holding what was last searched for. Made again whenever that changes, so it never shows a stale query. */
export function QuickSearch() {
  const query = searchQuery(useSearchParams().get("q"));
  return <QuickSearchForm key={query} query={query} />;
}
