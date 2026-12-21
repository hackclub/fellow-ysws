import { render, screen } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { ProjectPicker } from "@/components/apply/ProjectPicker";
import { HackatimeAccessProvider } from "./HackatimeNotice";

const picker = (keeps: boolean) => (
  <HackatimeAccessProvider keeps={keeps}>
    <ProjectPicker state={{ status: "not_connected" }} value={[]} onChange={() => {}} />
  </HackatimeAccessProvider>
);

it("is shown beside the connect button only while access is kept", () => {
  const { rerender } = render(picker(false));
  expect(screen.queryByTestId("hackatime-notice")).toBeNull();
  rerender(picker(true));
  expect(screen.getByTestId("hackatime-notice")).toHaveTextContent("we keep your hackatime access");
  expect(screen.getByRole("link", { name: "Connect Hackatime" })).toBeInTheDocument();
});

it("is in every file that links to a Hackatime connection", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"));
  const linking = files.filter((f) => readFileSync(join("src", f), "utf8").includes("/auth/hackatime/start"));
  expect(linking.length).toBeGreaterThan(3);
  for (const f of linking) {
    const text = readFileSync(join("src", f), "utf8");
    // One notice for each place that renders the link (a shared constant is counted where it's used).
    const links = (text.match(/href=(\{CONNECT\}|\{connectHref\}|"\/auth\/hackatime\/start|\{`\/auth\/hackatime\/start)/g) ?? []).length;
    expect((text.match(/<HackatimeNotice/g) ?? []).length, f).toBe(links);
  }
});
