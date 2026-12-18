"use client";

import { useOptimistic, useState, useTransition, type FormEvent } from "react";
import { likeAction, setLikeAction, unlikeAction } from "@/app/lite/(facebook)/actions";
import { likesLabel, type LikeView } from "@/lib/lite/feed";
import type { ViewerKind } from "@/lib/lite/viewer";

// The like count and, beside it, what this viewer can do about it. Everyone sees the count.
// A visitor is offered sign-in, someone who hasn't joined is offered the join step, the owner gets
// nothing, and a participant gets the button. See openspec/changes/lite-facebook/design.md decisions 9 and 10.

type State = { count: number; liked: boolean };

/**
 * `back` is where a plain form post returns to: the project the button is on. With scripting the
 * form never leaves the page: the count changes at once and goes back if the server says no.
 */
export function LikeButton({ like, viewer, back }: { like: LikeView; viewer: ViewerKind; back: string }) {
  const [state, setState] = useState<State>({ count: like.count, liked: like.liked });
  const [shown, setShown] = useOptimistic(state, (_now: State, next: State) => next);
  const [expired, setExpired] = useState(false);
  const [, startTransition] = useTransition();
  const profile = `/p/${like.slug}`;

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next: State = { liked: !state.liked, count: Math.max(0, state.count + (state.liked ? -1 : 1)) };
    startTransition(async () => {
      setShown(next);
      const result = await setLikeAction(like.slug, next.liked).catch(() => "gone" as const);
      if (result === "ok") setState(next);
      setExpired(result === "expired");
    });
  }

  return (
    <div className="fb-like" data-testid="fb-like" data-slug={like.slug}>
      {viewer === "participant" && !like.own && (
        <form action={shown.liked ? unlikeAction : likeAction} onSubmit={submit}>
          <input type="hidden" name="slug" value={like.slug} />
          <input type="hidden" name="next" value={back} />
          <button type="submit" className="fb-button" aria-pressed={shown.liked} aria-label={`${shown.liked ? "Unlike" : "Like"} this project`}>
            {shown.liked ? "Unlike" : "Like"}
          </button>
        </form>
      )}
      <span className="fb-like-count" data-testid="fb-like-count">
        {likesLabel(shown.count)}
      </span>
      {viewer === "visitor" && (
        <a href={`/auth/start?next=${encodeURIComponent(profile)}`} className="fb-like-ask">
          sign in to like
        </a>
      )}
      {viewer === "unjoined" && (
        <a href={`/join?next=${encodeURIComponent(profile)}`} className="fb-like-ask">
          join to like
        </a>
      )}
      {expired && (
        <span className="fb-like-note" role="status">
          your session expired.{" "}
          <a href={`/auth/start?next=${encodeURIComponent(profile)}`}>sign in again</a>
        </span>
      )}
    </div>
  );
}
