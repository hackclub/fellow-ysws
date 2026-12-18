"use server";

import { redirect } from "next/navigation";
import { safeNext } from "@/lib/auth/flow-cookie";
import { feedItem, FEED_PAGE_SIZE, type FeedItem } from "@/lib/lite/feed";
import { requireLite } from "@/lib/lite/config";
import { liteActionUser } from "@/lib/lite/guards";
import { likeProject, unlikeProject } from "@/lib/lite/likes";
import { publicProjectsPage } from "@/lib/lite/public";
import { liteViewer } from "@/lib/lite/viewer";

// Server actions for the public project pages: likes, and the next part of the feed.
// Paths are as the Lite host serves them. See openspec/changes/lite-facebook/design.md decisions 5 and 10.

/** `gone` covers everything there is nothing to like: hidden, unapproved, their own, unknown, or a liker who hasn't joined. */
export type LikeResult = "ok" | "expired" | "gone";

/** Sets or clears the signed-in participant's like, for the button that updates in place. */
export async function setLikeAction(slug: unknown, liked: unknown): Promise<LikeResult> {
  const user = await liteActionUser();
  if (!user) return "expired";
  if (typeof slug !== "string" || typeof liked !== "boolean") return "gone";
  return (await (liked ? likeProject : unlikeProject)(user.id, slug)) ? "ok" : "gone";
}

const str = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};

/** The same, sent as a plain form: it answers by going back to the project the form was on. */
async function likeForm(form: FormData, liked: boolean): Promise<never> {
  const back = safeNext(str(form, "next"), "/projects");
  const user = await liteActionUser();
  if (!user) redirect(`/auth/start?next=${encodeURIComponent(back)}`);
  const ok = await (liked ? likeProject : unlikeProject)(user.id, str(form, "slug"));
  redirect(ok ? back : "/projects");
}

export async function likeAction(form: FormData) {
  await likeForm(form, true);
}

export async function unlikeAction(form: FormData) {
  await likeForm(form, false);
}

export type FeedPart = { items: FeedItem[]; next: string | null };

/** The part of the feed that follows `after`. Open to anyone, as the page is. */
export async function loadFeedAction(after: unknown): Promise<FeedPart> {
  requireLite();
  if (typeof after !== "string") return { items: [], next: null };
  const page = await publicProjectsPage(after, FEED_PAGE_SIZE, (await liteViewer()).id);
  return { items: page.projects.map((p, i) => feedItem(p, page.start + i)), next: page.next };
}
