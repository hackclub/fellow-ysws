"use client";

import { useEffect, useState } from "react";
import { formStartedAction } from "@/app/apply/actions";
import { Button, Checkbox, Field, TextLink } from "@/components/ui";
import { EMPTY_DRAFT, readDraft, SIGN_IN_TO_APPLY, writeDraft, clearDraft, type ApplyDraft } from "@/lib/applications/draft";
import { missingItems, normalizeYouTubeUrl } from "@/lib/applications/shared";
import { useHydrated } from "./useHydrated";

const EXAMPLE_VIDEOS_URL =
  "https://www.youtube.com/watch?v=RJsPYnx4av4&list=PLK7HoSSSROuL9e1bdG_oGEo-jSPuOjw6X";

/**
 * /apply for someone who isn't signed in: one question, then (for people new to Hack Club) the
 * video-only application, filled in before signing in. Nothing here is sent anywhere: the answers
 * stay in the browser, and the signed-in form picks them up after Hack Club sign-in.
 */
export function PreApplyForm() {
  // Remounts once the browser's storage can be read, so a reload comes back to where they were.
  const hydrated = useHydrated();
  return <PreApply key={hydrated ? "ready" : "ssr"} restore={hydrated} />;
}

function PreApply({ restore }: { restore: boolean }) {
  const [draft, setDraft] = useState<ApplyDraft>(() => (restore ? readDraft() : null) ?? EMPTY_DRAFT);
  // The browser refused to keep the answers, so they'd be lost at sign-in.
  const [unsaved, setUnsaved] = useState(false);
  const [videoError, setVideoError] = useState<string>();
  const [started, setStarted] = useState(false);
  const [leaving, setLeaving] = useState(false);

  // Record "form started" once, the first time they type (deduped server-side per visitor).
  useEffect(() => {
    if (started) void formStartedAction();
  }, [started]);

  const save = (next: ApplyDraft) => {
    setDraft(next);
    setUnsaved(!writeDraft(next));
  };
  const edit = (patch: Partial<ApplyDraft>) => {
    setStarted(true);
    save({ ...draft, ...patch, continuedAt: undefined });
  };

  if (unsaved) {
    return (
      <div className="stack narrow">
        <p className="notice" role="alert">
          your browser won&apos;t let us keep your answers while you sign in. sign in first, then fill in the application.
        </p>
        <p>
          <a className="button" href={SIGN_IN_TO_APPLY}>
            Sign in with Hack Club
          </a>
        </p>
      </div>
    );
  }

  if (!draft.saidNew) {
    return (
      <section className="stack narrow" aria-labelledby="new-question">
        <h2 className="step-title" id="new-question">
          Are you new to Hack Club?
        </h2>
        <p className="small muted">new means you&apos;ve never shipped a project to a Hack Club program.</p>
        <div className="submit-row">
          <Button type="button" onClick={() => save({ ...draft, saidNew: true })}>
            Yes, I&apos;m new
          </Button>
          {/* Not new: nothing typed here applies, so it isn't carried into the regular application. */}
          <a className="button quiet" href={SIGN_IN_TO_APPLY} onClick={clearDraft}>
            No, I&apos;ve been here before
          </a>
        </div>
      </section>
    );
  }

  const missing = missingItems({ kind: "aid", ...draft }, { autoAid: true });

  return (
    <form
      className="stack narrow"
      style={{ gap: 40 }}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (missing.length) return;
        if (!normalizeYouTubeUrl(draft.videoUrl)) {
          setVideoError("use a youtube link, with the video set to unlisted");
          return;
        }
        if (!writeDraft({ ...draft, continuedAt: Date.now() })) {
          setUnsaved(true);
          return;
        }
        setLeaving(true);
        window.location.assign(SIGN_IN_TO_APPLY);
      }}
    >
      <p className="small">
        you&apos;re new, so the application fee is waived: all we need is a video.{" "}
        <TextLink onClick={() => save({ ...draft, saidNew: false, continuedAt: undefined })}>not new? go back</TextLink>
      </p>

      <section className="step" aria-labelledby="pre-1">
        <h2 className="step-title" id="pre-1">
          1. Record a 1 minute video.
        </h2>
        <ul className="bullets small">
          <li>who&apos;s on the team.</li>
          <li>at a high level, what your startup is about.</li>
          <li>upload it to youtube as unlisted, then paste the link.</li>
        </ul>
        <p className="small">
          not sure what it should look like?{" "}
          <a className="text-link" href={EXAMPLE_VIDEOS_URL} target="_blank" rel="noopener noreferrer">
            watch some example videos that got in
          </a>
          .
        </p>
        <Field
          label="YouTube link"
          name="videoUrl"
          placeholder="https://youtu.be/…"
          inputMode="url"
          hint="set the video to unlisted, not private, so we can watch it."
          value={draft.videoUrl}
          onChange={(e) => {
            setVideoError(undefined);
            edit({ videoUrl: e.target.value });
          }}
          error={videoError}
        />
      </section>

      <section className="step" aria-labelledby="pre-2">
        <h2 className="step-title" id="pre-2">
          2. Tell us how you found us.
        </h2>
        <Field
          label="How'd you hear about us?"
          name="heardFrom"
          placeholder="slack, a friend, a poster…"
          value={draft.heardFrom}
          onChange={(e) => edit({ heardFrom: e.target.value })}
        />
      </section>

      <section className="step" aria-labelledby="pre-3">
        <h2 className="step-title" id="pre-3">
          3. The fine print.
        </h2>
        <Checkbox name="ackVideoContents" checked={draft.ackVideoContents} onChange={(e) => edit({ ackVideoContents: e.target.checked })}>
          my video is about 1 minute and shows the team behind the idea and, at a high level, what the startup is about.
        </Checkbox>
      </section>

      <div className="submit-row">
        <Button type="submit" disabled={missing.length > 0 || leaving}>
          {leaving ? "Taking you to sign in…" : "Continue to sign in"}
        </Button>
        {missing.length > 0 && (
          <p className="small muted" data-testid="still-missing">
            still missing: {missing.join(", ")}.
          </p>
        )}
        <p className="small muted">
          last step: sign in with Hack Club, or make an account. your application is submitted as soon as you&apos;re back. we
          check whether you&apos;ve shipped to a Hack Club program before, and if you have we&apos;ll ask you for a project too.
        </p>
      </div>
    </form>
  );
}
