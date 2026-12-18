import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TeamView } from "@/lib/teams/service";

vi.mock("@/app/apply/actions", () => ({ submitAction: vi.fn(async () => null), formStartedAction: vi.fn(async () => {}) }));
vi.mock("@/app/apply/team-actions", () => ({
  formTeamAction: vi.fn(),
  replaceInviteAction: vi.fn(),
  kickPartnerAction: vi.fn(),
  dissolveTeamAction: vi.fn(),
  refreshTeamAction: vi.fn(),
  setFeeModeAction: vi.fn(),
}));
const { ApplyForm } = await import("./ApplyForm");
const actions = await import("@/app/apply/actions");
const teamActions = vi.mocked(await import("@/app/apply/team-actions"));

const teamOf = (people: number): TeamView => ({
  id: "t1",
  version: people,
  open: true,
  members: Array.from({ length: people }, (_, i) => ({
    userId: `u${i}`,
    role: i === 0 ? ("founder" as const) : ("partner" as const),
    name: `Person ${i}`,
  })),
  partnerSpotsLeft: 4 - people,
  feeMode: "founder_pays",
  readyPartnerIds: [],
  autoAid: false,
  inviteToken: "TOKEN",
});

const projects = { status: "ok" as const, projects: [{ name: "big-project", totalSeconds: 5 * 3600 + 600 }] };

describe("ApplyForm — still missing", () => {
  it("disables submit and lists everything missing on the project path", () => {
    render(<ApplyForm projects={projects} aidAvailable />);
    const submit = screen.getByRole("button", { name: "Pay 2 hours & submit" });
    expect(submit).toBeDisabled();
    expect(screen.getByTestId("still-missing")).toHaveTextContent(
      "still missing: a hackatime project, a code url, a playable url, a description, your video link, how you heard about us, a screenshot of your project.",
    );
  });

  it("enables submit and hides the list once complete", async () => {
    render(<ApplyForm projects={projects} aidAvailable />);
    await userEvent.click(screen.getByRole("checkbox", { name: /big-project/ }));
    await userEvent.type(screen.getByLabelText("Code URL"), "https://github.com/a/b");
    expect(screen.getByTestId("still-missing")).toHaveTextContent("still missing: a playable url, a description, your video link, how you heard about us, a screenshot of your project.");
    await userEvent.type(screen.getByLabelText("Playable URL"), "https://b.example.com");
    await userEvent.type(screen.getByLabelText("Description"), "a thing");
    await userEvent.type(screen.getByLabelText("YouTube link"), "https://youtu.be/dQw4w9WgXcQ");
    await userEvent.type(screen.getByLabelText("How'd you hear about us?"), "slack");
    await userEvent.upload(screen.getByLabelText("Screenshot of your project"), new File(["fixture"], "shot.png", { type: "image/png" }));
    expect(screen.getByRole("button", { name: "Pay 2 hours & submit" })).toBeEnabled();
    expect(screen.queryByTestId("still-missing")).not.toBeInTheDocument();
    expect(screen.getByText(/charged against big-project \(5h 10m logged\)/)).toBeInTheDocument();
    expect(actions.formStartedAction).toHaveBeenCalledTimes(1);
  });

  it("shows the project disclosures on the project path", () => {
    render(<ApplyForm projects={projects} aidAvailable />);
    expect(screen.getByText(/doesn't have to be your startup/)).toBeInTheDocument();
    expect(screen.getByText(/only takes 2 hours of credit/)).toBeInTheDocument();
    expect(screen.getByText(/2 hours for you\. each partner you add adds 2 hours/)).toBeInTheDocument();
    expect(screen.getByText(/still yours to reship to another program/)).toBeInTheDocument();
    expect(screen.getByText("we don't take money. we take time.")).toBeInTheDocument();
  });

  it("switches to the aid steps and counts unchecked acknowledgements", async () => {
    render(<ApplyForm projects={projects} aidAvailable />);
    await userEvent.click(screen.getByRole("checkbox", { name: /Request financial aid/ }));
    expect(screen.queryByLabelText("Code URL")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "1. Record a 1 minute video." })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit application" })).toBeDisabled();
    expect(screen.getByTestId("still-missing")).toHaveTextContent("3 acknowledgements");
    await userEvent.click(screen.getByRole("checkbox", { name: /entirely new to hack club/ }));
    expect(screen.getByTestId("still-missing")).toHaveTextContent("2 acknowledgements");
  });

  it("disables the aid option with an explanation once aid is used", () => {
    render(<ApplyForm projects={projects} aidAvailable={false} />);
    expect(screen.getByRole("checkbox", { name: /Request financial aid/ })).toBeDisabled();
    expect(screen.getByText(/already used your one financial aid request/)).toBeInTheDocument();
  });
});

describe("ApplyForm — fee per person", () => {
  const twoProjects = {
    status: "ok" as const,
    projects: [
      { name: "rocket-sim", totalSeconds: 14 * 3600 },
      { name: "tiny-compiler", totalSeconds: 4 * 3600 + 1800 },
    ],
  };

  it("charges 2 hours per person and says only the founder pays", () => {
    render(<ApplyForm projects={twoProjects} aidAvailable team={teamOf(3)} />);
    expect(screen.getByRole("button", { name: "Pay 6 hours & submit" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "5. Pay the application fee: 6 hours™." })).toBeInTheDocument();
    expect(screen.getByText("2 hours × 3 people. only you pay; partners don't.")).toBeInTheDocument();
    expect(screen.getByText(/only takes 6 hours of credit/)).toBeInTheDocument();
    // Short on its own, but it can be picked with another.
    expect(screen.getByRole("checkbox", { name: /tiny-compiler/ })).toBeEnabled();
  });

  it("says how much more is needed when the team grows past what the picked project covers", async () => {
    teamActions.refreshTeamAction.mockResolvedValue({ team: teamOf(3) });
    render(<ApplyForm projects={twoProjects} aidAvailable team={teamOf(1)} />);
    await userEvent.click(screen.getByRole("checkbox", { name: /tiny-compiler/ }));
    expect(screen.getByRole("checkbox", { name: /tiny-compiler/ })).toBeChecked();
    expect(screen.getByTestId("still-missing")).not.toHaveTextContent("hackatime project");

    await userEvent.click(screen.getByRole("button", { name: "Check who joined" }));
    expect(await screen.findByRole("button", { name: "Pay 6 hours & submit" })).toBeInTheDocument();
    // 4h 30m of the 6h: it stays picked, and the rest shows up as missing.
    expect(screen.getByRole("checkbox", { name: /tiny-compiler/ })).toBeChecked();
    expect(screen.getByTestId("project-total")).toHaveTextContent("1 project picked: 4h 30m of the 6h a team of 3 needs.");
    expect(screen.getByTestId("still-missing")).toHaveTextContent("1h 30m more on your hackatime projects");
  });

  it("adds a second project's time to cover the team's fee", async () => {
    const short = { status: "ok" as const, projects: [{ name: "tiny-compiler", totalSeconds: 4 * 3600 + 1800 }, { name: "side-thing", totalSeconds: 2 * 3600 }] };
    render(<ApplyForm projects={short} aidAvailable team={teamOf(3)} />);
    await userEvent.click(screen.getByRole("checkbox", { name: /tiny-compiler/ }));
    expect(screen.getByTestId("still-missing")).toHaveTextContent("1h 30m more on your hackatime projects");
    await userEvent.click(screen.getByRole("checkbox", { name: /side-thing/ }));
    expect(screen.getByTestId("still-missing")).not.toHaveTextContent("hackatime project");
    expect(screen.getByText(/charged against tiny-compiler and side-thing \(6h 30m logged in total\)/)).toBeInTheDocument();
  });
});

describe("ApplyForm — everyone pays for themselves", () => {
  const projectsShort = {
    status: "ok" as const,
    projects: [{ name: "tiny-compiler", totalSeconds: 2 * 3600 + 600 }],
  };
  const eachPays = (people: number, ready: number[] = []): TeamView => {
    const t = teamOf(people);
    return { ...t, feeMode: "each_pays", readyPartnerIds: ready.map((i) => `u${i}`) };
  };

  it("charges the founder 2 hours, lists each partner's share, and lets a 2h project pay", () => {
    render(<ApplyForm projects={projectsShort} aidAvailable team={eachPays(3, [1])} />);
    expect(screen.getByRole("button", { name: "Pay 2 hours & submit" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "5. Pay the application fee: 2 hours™ each." })).toBeInTheDocument();
    expect(screen.getByText("2 hours × 3 people, each from their own project.")).toBeInTheDocument();
    expect(screen.getByTestId("fee-u1")).toHaveTextContent("Person 1 · ready");
    expect(screen.getByTestId("fee-u2")).toHaveTextContent("Person 2 · not ready yet");
    expect(screen.getByRole("checkbox", { name: /tiny-compiler/ })).toBeEnabled();
  });

  it("lists partners without a project as still missing", () => {
    render(<ApplyForm projects={projectsShort} aidAvailable team={eachPays(3, [1])} />);
    expect(screen.getByTestId("still-missing")).toHaveTextContent("Person 2's project");
    expect(screen.getByTestId("still-missing")).not.toHaveTextContent("Person 1's project");
  });

  it("goes back to the founder paying everything when switched", async () => {
    teamActions.setFeeModeAction.mockResolvedValue({ team: teamOf(3) });
    render(<ApplyForm projects={projectsShort} aidAvailable team={eachPays(3, [1, 2])} />);
    await userEvent.click(screen.getByRole("checkbox", { name: /tiny-compiler/ }));
    await userEvent.click(screen.getByRole("radio", { name: /I'll pay for everyone/ }));
    expect(await screen.findByRole("button", { name: "Pay 6 hours & submit" })).toBeInTheDocument();
    // The 2h 10m project can't pay 6 hours, so what's left to find shows up as missing.
    expect(screen.getByTestId("still-missing")).toHaveTextContent("3h 50m more on your hackatime projects");
  });

  it("ignores the mode on the aid path", async () => {
    render(<ApplyForm projects={projectsShort} aidAvailable team={eachPays(3)} />);
    await userEvent.click(screen.getByRole("checkbox", { name: /request financial aid/i }));
    expect(screen.getByTestId("still-missing")).not.toHaveTextContent("project");
    expect(screen.queryByRole("radio", { name: /pays for themselves/ })).not.toBeInTheDocument();
  });
});

describe("ApplyForm — automatic financial aid", () => {
  const newTeam = (people: number): TeamView => ({ ...teamOf(people), autoAid: true });

  it("starts on a shorter aid path for a founder who is new, with nothing about why", async () => {
    render(<ApplyForm projects={projects} aidAvailable autoAidAlone />);
    expect(screen.getByRole("checkbox", { name: /Use financial aid/ })).toBeChecked();
    expect(screen.getByTestId("aid-explainer")).toHaveTextContent("you're new to hack club, so the fee is waived. no need to tell us why.");
    expect(screen.queryByLabelText("Why are you asking for financial aid?")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /entirely new to hack club/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /only ask for financial aid once/ })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "2. Tell us how you found us." })).toBeInTheDocument();
    expect(screen.getByTestId("still-missing")).toHaveTextContent(
      "still missing: your video link, how you heard about us, one acknowledgement.",
    );

    await userEvent.type(screen.getByLabelText("YouTube link"), "https://youtu.be/dQw4w9WgXcQ");
    await userEvent.type(screen.getByLabelText("How'd you hear about us?"), "slack");
    await userEvent.click(screen.getByRole("checkbox", { name: /my video is about 1 minute/ }));
    expect(screen.getByRole("button", { name: "Submit application" })).toBeEnabled();
    expect(screen.queryByTestId("still-missing")).not.toBeInTheDocument();
  });

  it("covers the whole team when someone on it is new", () => {
    render(<ApplyForm projects={projects} aidAvailable team={newTeam(3)} />);
    expect(screen.getByRole("checkbox", { name: /Use financial aid/ })).toBeChecked();
    expect(screen.getByTestId("aid-explainer")).toHaveTextContent(
      "someone on your team is new to hack club, so the fee is waived for the whole team.",
    );
    expect(screen.queryByLabelText("Why are you asking for financial aid?")).not.toBeInTheDocument();
  });

  it("goes by the team, not the founder, once there is a team", () => {
    render(<ApplyForm projects={projects} aidAvailable autoAidAlone team={teamOf(2)} />);
    expect(screen.getByRole("checkbox", { name: /Request financial aid/ })).not.toBeChecked();
  });

  it("is open to a founder who already used their one aid request", () => {
    render(<ApplyForm projects={projects} aidAvailable={false} autoAidAlone />);
    expect(screen.getByRole("checkbox", { name: /Use financial aid/ })).toBeEnabled();
    expect(screen.getByRole("checkbox", { name: /Use financial aid/ })).toBeChecked();
    expect(screen.queryByText(/already used your one financial aid request/)).not.toBeInTheDocument();
  });

  it("shows the project path after unticking", async () => {
    render(<ApplyForm projects={projects} aidAvailable autoAidAlone />);
    await userEvent.click(screen.getByRole("checkbox", { name: /Use financial aid/ }));
    expect(screen.getByLabelText("Code URL")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pay 2 hours & submit" })).toBeInTheDocument();
  });

  it("asks for the reason again when the team stops qualifying", async () => {
    teamActions.refreshTeamAction.mockResolvedValue({ team: teamOf(1) });
    render(<ApplyForm projects={projects} aidAvailable team={newTeam(2)} />);
    expect(screen.queryByLabelText("Why are you asking for financial aid?")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Check who joined" }));
    expect(await screen.findByLabelText("Why are you asking for financial aid?")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Request financial aid/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /entirely new to hack club/ })).toBeInTheDocument();
  });

  it("closes the aid path when the team stops qualifying and the founder has no request left", async () => {
    teamActions.refreshTeamAction.mockResolvedValue({ team: teamOf(1) });
    render(<ApplyForm projects={projects} aidAvailable={false} team={newTeam(2)} />);
    await userEvent.click(screen.getByRole("button", { name: "Check who joined" }));
    expect(await screen.findByLabelText("Code URL")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Request financial aid/ })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /Request financial aid/ })).not.toBeChecked();
  });
});

describe("ApplyForm — answers kept from before sign-in", () => {
  const KEY = "ff_apply_draft";
  const saved = { saidNew: true, videoUrl: "https://youtu.be/dQw4w9WgXcQ", heardFrom: "a friend", ackVideoContents: true };
  const keep = (extra: object = {}) => localStorage.setItem(KEY, JSON.stringify({ ...saved, ...extra }));
  const submitted = () => Object.fromEntries((vi.mocked(actions.submitAction).mock.calls[0][1] as FormData).entries());

  beforeEach(() => {
    localStorage.clear();
    vi.mocked(actions.submitAction).mockClear();
    vi.mocked(actions.formStartedAction).mockClear();
  });
  afterEach(() => localStorage.clear());

  it("submits for a confirmed newcomer back from the sign-in they started, once", async () => {
    keep({ continuedAt: Date.now() - 60_000 });
    render(<ApplyForm projects={projects} aidAvailable autoAidAlone newcomerCheck={{ result: "new", program: null }} canAutoSubmit />);
    await waitFor(() => expect(actions.submitAction).toHaveBeenCalledTimes(1));
    expect(submitted()).toEqual({ kind: "aid", videoUrl: saved.videoUrl, heardFrom: "a friend", ackVideoContents: "on" });
    // The press is used up, and the answers stay until the application is in.
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(saved);
    // Restoring answers isn't a second "form started".
    expect(actions.formStartedAction).not.toHaveBeenCalled();
  });

  it("only fills the form in on a later visit, or after a stale press", () => {
    keep();
    const { unmount } = render(<ApplyForm projects={projects} aidAvailable autoAidAlone newcomerCheck={{ result: "new", program: null }} canAutoSubmit />);
    expect(screen.getByLabelText("YouTube link")).toHaveValue(saved.videoUrl);
    expect(screen.getByLabelText("How'd you hear about us?")).toHaveValue("a friend");
    expect(screen.getByRole("button", { name: "Submit application" })).toBeEnabled();
    unmount();
    keep({ continuedAt: Date.now() - 25 * 3600_000 });
    render(<ApplyForm projects={projects} aidAvailable autoAidAlone newcomerCheck={{ result: "new", program: null }} canAutoSubmit />);
    expect(actions.submitAction).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(saved);
  });

  it("doesn't submit when the account already has an application or a team", () => {
    keep({ continuedAt: Date.now() });
    render(<ApplyForm projects={projects} aidAvailable autoAidAlone newcomerCheck={{ result: "new", program: null }} />);
    expect(actions.submitAction).not.toHaveBeenCalled();
  });

  it("asks someone who isn't new for a project, naming the program they shipped to", () => {
    keep({ continuedAt: Date.now() });
    render(<ApplyForm projects={projects} aidAvailable newcomerCheck={{ result: "known", program: "Summer of Making" }} canAutoSubmit />);
    expect(screen.getByTestId("not-new-notice")).toHaveTextContent(
      "it seems that you aren't new to Hack Club since you shipped to Summer of Making. please submit a project alongside your application.",
    );
    expect(screen.getByRole("heading", { name: "1. Pick a project you've built." })).toBeInTheDocument();
    expect(screen.getByLabelText("YouTube link")).toHaveValue(saved.videoUrl);
    expect(screen.getByLabelText("How'd you hear about us?")).toHaveValue("a friend");
    expect(actions.submitAction).not.toHaveBeenCalled();
  });

  it("leaves the program out when it isn't known", () => {
    keep();
    render(<ApplyForm projects={projects} aidAvailable newcomerCheck={{ result: "known", program: null }} />);
    expect(screen.getByTestId("not-new-notice")).toHaveTextContent(
      "it seems that you aren't new to Hack Club. please submit a project alongside your application.",
    );
  });

  it("says so when the check couldn't be made, and submits nothing", () => {
    keep({ continuedAt: Date.now() });
    render(<ApplyForm projects={projects} aidAvailable newcomerCheck={{ result: "unchecked", program: null }} canAutoSubmit />);
    expect(screen.getByTestId("not-new-notice")).toHaveTextContent("we couldn't confirm that you're new to Hack Club just now. reload this page to try again");
    expect(screen.getByLabelText("YouTube link")).toHaveValue(saved.videoUrl);
    expect(actions.submitAction).not.toHaveBeenCalled();
  });

  it("shows no notice to someone who never said they were new", () => {
    render(<ApplyForm projects={projects} aidAvailable newcomerCheck={{ result: "known", program: "Summer of Making" }} />);
    expect(screen.queryByTestId("not-new-notice")).not.toBeInTheDocument();
  });
});
