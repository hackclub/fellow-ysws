import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MAX_PICKED_PROJECTS } from "@/lib/hackatime-shared";
import { ProjectPicker } from "./ProjectPicker";

const two = {
  status: "ok" as const,
  projects: [
    { name: "rocket-sim", totalSeconds: 5 * 3600 + 600 },
    { name: "tiny-compiler", totalSeconds: 4 * 3600 + 1800 },
  ],
};

describe("ProjectPicker", () => {
  it("lists projects with their logged time", async () => {
    const onChange = vi.fn();
    render(
      <ProjectPicker
        state={{ status: "ok", projects: [{ name: "big-project", totalSeconds: 5 * 3600 + 600 }] }}
        value={[]}
        onChange={onChange}
      />,
    );
    expect(screen.getByText("5h 10m logged")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: /big-project/ }));
    expect(onChange).toHaveBeenCalledWith(["big-project"]);
  });

  it("lets several projects be picked together, and unpicked", async () => {
    const onChange = vi.fn();
    const { rerender } = render(<ProjectPicker state={two} value={["rocket-sim"]} onChange={onChange} teamSize={4} />);
    expect(screen.getByRole("checkbox", { name: /rocket-sim/ })).toBeChecked();
    await userEvent.click(screen.getByRole("checkbox", { name: /tiny-compiler/ }));
    expect(onChange).toHaveBeenLastCalledWith(["rocket-sim", "tiny-compiler"]);

    rerender(<ProjectPicker state={two} value={["rocket-sim", "tiny-compiler"]} onChange={onChange} teamSize={4} />);
    await userEvent.click(screen.getByRole("checkbox", { name: /rocket-sim/ }));
    expect(onChange).toHaveBeenLastCalledWith(["tiny-compiler"]);
  });

  it("adds the picked projects' time together against the team's fee", () => {
    const { rerender } = render(<ProjectPicker state={two} value={["rocket-sim"]} onChange={() => {}} teamSize={4} />);
    // 5h 10m alone doesn't pay 8h for four people.
    expect(screen.getByTestId("project-total")).toHaveTextContent("1 project picked: 5h 10m of the 8h a team of 4 needs.");
    expect(screen.getByTestId("project-total")).toHaveClass("field-error");

    rerender(<ProjectPicker state={two} value={["rocket-sim", "tiny-compiler"]} onChange={() => {}} teamSize={4} />);
    expect(screen.getByTestId("project-total")).toHaveTextContent("2 projects picked: 9h 40m of the 8h a team of 4 needs.");
    expect(screen.getByTestId("project-total")).not.toHaveClass("field-error");
  });

  it("no longer greys out a project that is short on its own", () => {
    render(<ProjectPicker state={two} value={[]} onChange={() => {}} teamSize={3} />);
    expect(screen.getByRole("checkbox", { name: /tiny-compiler/ })).toBeEnabled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByTestId("project-total")).not.toBeInTheDocument();
  });

  it("says when every project together still doesn't cover the team's fee", () => {
    render(
      <ProjectPicker
        state={{ status: "ok", projects: [{ name: "tiny-compiler", totalSeconds: 4 * 3600 }] }}
        value={[]}
        onChange={() => {}}
        teamSize={4}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("all your projects together have 4h 00m, not the 8h you need yet. keep building, or remove a partner.");
    expect(screen.getByRole("checkbox", { name: /tiny-compiler/ })).toBeEnabled();
  });

  it("ignores a picked name that Hackatime no longer lists", () => {
    render(<ProjectPicker state={two} value={["gone", "rocket-sim"]} onChange={() => {}} />);
    expect(screen.getByTestId("project-total")).toHaveTextContent("1 project picked: 5h 10m of the 2h you need.");
  });

  it("stops at the most projects one person can pick", () => {
    const projects = Array.from({ length: MAX_PICKED_PROJECTS + 1 }, (_, i) => ({ name: `p${i}`, totalSeconds: 3 * 3600 }));
    render(<ProjectPicker state={{ status: "ok", projects }} value={projects.slice(0, MAX_PICKED_PROJECTS).map((p) => p.name)} onChange={() => {}} />);
    expect(screen.getByRole("checkbox", { name: new RegExp(`p${MAX_PICKED_PROJECTS}\\b`) })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /p0\b/ })).toBeEnabled();
  });

  it("shows only what's logged when there is no fee to cover", () => {
    render(<ProjectPicker state={two} value={["rocket-sim", "tiny-compiler"]} onChange={() => {}} purpose="prototype" />);
    expect(screen.getByTestId("project-total")).toHaveTextContent("2 projects picked: 9h 40m logged.");
  });

  it("explains the empty state and points at financial aid", () => {
    render(<ProjectPicker state={{ status: "ok", projects: [] }} value={[]} onChange={() => {}} />);
    expect(screen.getByRole("status")).toHaveTextContent(/none of your hackatime projects have 2 hours/);
    expect(screen.getByRole("status")).toHaveTextContent(/financial aid/);
  });

  it("offers a retry when Hackatime is unavailable", () => {
    render(
      <ProjectPicker
        state={{ status: "error", message: "Hackatime is unavailable right now", reconnect: false }}
        value={[]}
        onChange={() => {}}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("hackatime is unavailable right now");
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/apply");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("asks to connect, explaining a denial", () => {
    render(<ProjectPicker state={{ status: "not_connected", denied: true }} value={[]} onChange={() => {}} />);
    expect(screen.getByRole("status")).toHaveTextContent(/project path needs it/);
    expect(screen.getByRole("link", { name: "Connect Hackatime" })).toHaveAttribute("href", "/auth/hackatime/start");
  });
});
