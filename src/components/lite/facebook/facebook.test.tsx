import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { excerpt, feedDate, likesLabel, releasesLabel } from "@/lib/lite/feed";
import { FacebookFrame, frameLinks } from "./FacebookFrame";
import { LikeButton } from "./LikeButton";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("q=++synth+") }));
const actions = vi.hoisted(() => ({ likeAction: vi.fn(), unlikeAction: vi.fn(), setLikeAction: vi.fn(), loadFeedAction: vi.fn() }));
vi.mock("@/app/lite/(facebook)/actions", () => actions);

// See openspec/changes/lite-facebook/specs/lite-project-feed/spec.md and lite-project-likes/spec.md.

const links = (name: string) => [...screen.getByRole("navigation", { name }).querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")]);
const frame = (viewer: "visitor" | "unjoined" | "participant") =>
  render(
    <FacebookFrame viewer={viewer} footer={[{ href: "/#faq", label: "FAQ" }]}>
      <p>page</p>
    </FacebookFrame>,
  );

describe("FacebookFrame", () => {
  it("gives a participant the feed, their own work and the way back to the city", () => {
    frame("participant");
    expect(links("Main")).toEqual([
      ["home", "/projects"],
      ["my projects", "/hq"],
      ["back to the city", "/dashboard"],
    ]);
    expect(links("Menu").map(([, href]) => href)).toEqual(["/projects", "/hq", "/hq?at=table&start=1", "/shop"]);
  });

  it("gives a visitor the feed and sign-in, and nothing that needs an account", () => {
    frame("visitor");
    expect(links("Main")).toEqual([
      ["home", "/projects"],
      ["sign in", "/auth/start?next=/projects"],
    ]);
    const all = [...document.querySelectorAll(".fb-head a, .fb-side a")].map((a) => a.getAttribute("href"));
    for (const href of all) expect(href).not.toMatch(/^\/(hq|dashboard|shop|projects\/new)/);
  });

  it("offers the join step to someone signed in who hasn't joined", () => {
    frame("unjoined");
    expect(links("Main")).toEqual([
      ["home", "/projects"],
      ["join", "/join?next=/projects"],
    ]);
    expect(frameLinks("unjoined").some((l) => l.href === "/dashboard")).toBe(false);
  });

  it("has a text wordmark and a search box that opens the projects page with what was typed", () => {
    frame("visitor");
    const mark = screen.getByRole("link", { name: "thefacebook, the Fellows Lite projects" });
    expect(mark).toHaveAttribute("href", "/projects");
    expect(mark.querySelector("img, svg")).toBeNull();
    const search = screen.getByRole("search");
    expect(search).toHaveAttribute("action", "/projects");
    expect(search).toHaveAttribute("method", "get");
    const box = within(search).getByLabelText("quick search");
    expect(box).toHaveAttribute("name", "q");
    expect(box).toHaveAttribute("maxlength", "80");
    // It holds what was last searched for.
    expect(box).toHaveValue("synth");
    expect(document.querySelector(".fb img, .fb link, .fb script")).toBeNull();
  });
});

describe("LikeButton", () => {
  const like = { slug: "tiny-synth-a1b2c3", count: 3, liked: false, own: false };
  const show = (viewer: "visitor" | "unjoined" | "participant", over: Partial<typeof like> = {}) => render(<LikeButton like={{ ...like, ...over }} viewer={viewer} back="/p/tiny-synth-a1b2c3" />);

  it("shows a visitor the count and a way to sign in that comes back to the project", () => {
    show("visitor");
    expect(screen.getByTestId("fb-like-count")).toHaveTextContent("3 fellows like this");
    expect(screen.getByRole("link", { name: "sign in to like" })).toHaveAttribute("href", "/auth/start?next=%2Fp%2Ftiny-synth-a1b2c3");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows someone who hasn't joined the count and the join step", () => {
    show("unjoined");
    expect(screen.getByRole("link", { name: "join to like" })).toHaveAttribute("href", "/join?next=%2Fp%2Ftiny-synth-a1b2c3");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows the owner the count and nothing to press", () => {
    show("participant", { own: true, count: 1 });
    expect(screen.getByTestId("fb-like-count")).toHaveTextContent("1 fellow likes this");
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("gives a participant a button that is a real form, saying where to come back to", () => {
    show("participant");
    const button = screen.getByRole("button", { name: "Like this project" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    const form = button.closest("form")!;
    expect(form.querySelector('input[name="slug"]')).toHaveValue("tiny-synth-a1b2c3");
    expect(form.querySelector('input[name="next"]')).toHaveValue("/p/tiny-synth-a1b2c3");
  });

  it("counts the like in place when the server accepts it", async () => {
    actions.setLikeAction.mockResolvedValueOnce("ok");
    show("participant");
    fireEvent.click(screen.getByRole("button", { name: "Like this project" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Unlike this project" })).toBeInTheDocument());
    expect(actions.setLikeAction).toHaveBeenCalledWith("tiny-synth-a1b2c3", true);
    expect(screen.getByTestId("fb-like-count")).toHaveTextContent("4 fellows like this");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("goes back to what it was and says to sign in again when the session has ended", async () => {
    actions.setLikeAction.mockResolvedValueOnce("expired");
    show("participant");
    fireEvent.click(screen.getByRole("button", { name: "Like this project" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("your session expired. sign in again"));
    expect(screen.getByRole("link", { name: "sign in again" })).toHaveAttribute("href", "/auth/start?next=%2Fp%2Ftiny-synth-a1b2c3");
    expect(screen.getByTestId("fb-like-count")).toHaveTextContent("3 fellows like this");
    expect(screen.getByRole("button", { name: "Like this project" })).toHaveAttribute("aria-pressed", "false");
  });

  it("goes back quietly when the project can no longer be liked, or the request fails", async () => {
    for (const answer of [() => Promise.resolve("gone"), () => Promise.reject(new Error("offline"))]) {
      actions.setLikeAction.mockImplementationOnce(answer);
      const { unmount } = show("participant", { liked: true });
      fireEvent.click(screen.getByRole("button", { name: "Unlike this project" }));
      await waitFor(() => expect(actions.setLikeAction).toHaveBeenLastCalledWith("tiny-synth-a1b2c3", false));
      await waitFor(() => expect(screen.getByRole("button", { name: "Unlike this project" })).toBeInTheDocument());
      expect(screen.getByTestId("fb-like-count")).toHaveTextContent("3 fellows like this");
      expect(screen.queryByRole("status")).toBeNull();
      unmount();
    }
  });

  it("offers to take a like back once it is given", () => {
    show("participant", { liked: true });
    expect(screen.getByRole("button", { name: "Unlike this project" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("the feed's wording", () => {
  it("counts likes for none, one and many", () => {
    expect([0, 1, 2, 12].map(likesLabel)).toEqual(["no likes yet", "1 fellow likes this", "2 fellows like this", "12 fellows like this"]);
    expect([1, 3].map(releasesLabel)).toEqual(["1 release", "3 releases"]);
  });

  it("cuts a long description to one short line and words dates the same everywhere", () => {
    expect(excerpt("a  synth\n\nthat fits   in a tab")).toBe("a synth that fits in a tab");
    const long = excerpt("word ".repeat(200));
    expect(long.length).toBeLessThanOrEqual(220);
    expect(long.endsWith("…")).toBe(true);
    expect(feedDate(new Date("2026-12-15T23:30:00-08:00"))).toBe("Dec 16, 2026");
  });
});
