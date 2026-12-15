import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ApplicationView } from "@/lib/applications/service";
import { ApplicationDetails } from "./ApplicationDetails";

const aid = (over: Partial<ApplicationView>): ApplicationView => ({
  id: "a1",
  kind: "aid",
  feeMode: "founder_pays",
  aidBasis: "self_reported",
  status: "submitted",
  content: {
    videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    aidReason: "starting from nothing",
    heardFrom: "a friend",
    acknowledgements: { newToHackClub: true, onceOnly: true, videoContents: true },
  },
  note: null,
  hackatimeSecondsSnapshot: null,
  hackatimeId: null,
  creditedSeconds: null,
  createdAt: new Date("2026-12-01"),
  decidedAt: null,
  round2: false,
  ...over,
});

const automatic = aid({
  aidBasis: "automatic",
  content: {
    videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    heardFrom: "a friend",
    acknowledgements: { videoContents: true },
  },
});

describe("ApplicationDetails — financial aid", () => {
  it("shows a reviewer that aid was automatic and who was new, with no reason", () => {
    render(<ApplicationDetails app={automatic} newcomers={["Ben"]} />);
    expect(screen.getByTestId("aid-basis")).toHaveTextContent("automatic: someone on the team is new to hack club");
    expect(screen.getByTestId("aid-newcomers")).toHaveTextContent("Ben");
    expect(screen.queryByText("Why aid")).toBeNull();
    expect(screen.getByText("video covers team + startup ✓")).toBeInTheDocument();
    expect(screen.queryByText(/aid is once only/)).toBeNull();
  });

  it("shows a reviewer that aid was self-reported, with the reason", () => {
    render(<ApplicationDetails app={aid({})} newcomers={[]} />);
    expect(screen.getByTestId("aid-basis")).toHaveTextContent("self-reported: the founder asked for it");
    expect(screen.queryByTestId("aid-newcomers")).toBeNull();
    expect(screen.getByText("starting from nothing")).toBeInTheDocument();
    expect(screen.getByText(/new to hack club ✓ · aid is once only ✓ · video covers team \+ startup ✓/)).toBeInTheDocument();
  });

  it("doesn't name who was new outside the admin view", () => {
    render(<ApplicationDetails app={automatic} />);
    expect(screen.getByTestId("aid-basis")).toBeInTheDocument();
    expect(screen.queryByTestId("aid-newcomers")).toBeNull();
  });
});
