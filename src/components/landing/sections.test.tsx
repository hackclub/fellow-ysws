import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { compareRows } from "@/content/compare";
import { CompareTable, Hero, WhoIsBehind } from "./sections";

const hero = (extra: Partial<Parameters<typeof Hero>[0]> = {}) => (
  <Hero
    eyebrow="Ten weeks."
    headline="We back you."
    description="nine weeks online."
    actions={<a href="/apply">Apply</a>}
    source="test"
    photo={{ src: null, alt: "A fellow", label: "Fellow photo" }}
    {...extra}
  />
);

describe("CompareTable", () => {
  it("puts the page's own program first and shows all six rows", () => {
    render(<CompareTable first="lite" />);
    expect(screen.getByRole("heading", { name: "Lite or Fund?" })).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["FELLOWS LITE™", "FELLOWS FUND™"]);
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows).toHaveLength(6);
    rows.forEach((row, i) => {
      const cells = within(row).getAllByRole("cell").map((c) => c.textContent);
      expect(cells).toEqual([compareRows[i].lite, compareRows[i].fund]);
    });
  });

  it("says the same thing about each program whichever comes first", () => {
    const cellsFor = (first: "fund" | "lite") => {
      const { container, unmount } = render(<CompareTable first={first} />);
      const got = [...container.querySelectorAll("tbody tr")].map((tr) => {
        const [a, b] = [...tr.querySelectorAll("td")].map((td) => td.textContent);
        return first === "fund" ? { fund: a, lite: b } : { fund: b, lite: a };
      });
      unmount();
      return got;
    };
    expect(cellsFor("fund")).toEqual(cellsFor("lite"));
  });
});

describe("Hero", () => {
  it("shows a labelled placeholder until there is a photo, and no callout when given none", () => {
    render(hero());
    expect(screen.getByTestId("hero-photo")).toHaveTextContent("Fellow photo");
    expect(screen.queryByRole("img", { name: "A fellow" })).toBeNull();
    expect(screen.queryByTestId("hero-callout")).toBeNull();
    expect(screen.getByRole("link", { name: "Join the Slack" })).toHaveAttribute("href", expect.stringContaining("slack.hackclub.com"));
    expect(screen.getByRole("link", { name: "join 100k+ teenagers who build, on slack" })).toBeInTheDocument();
  });

  it("shows the photo and the callout when it has them", () => {
    render(hero({ photo: { src: "/x.webp", alt: "A fellow", label: "Fellow photo" }, callout: { eyebrow: "Not ready yet?", body: "start with lite." } }));
    expect(screen.getByRole("img", { name: "A fellow" })).toHaveAttribute("src", "/x.webp");
    expect(screen.getByTestId("hero-callout")).toHaveTextContent("Not ready yet?start with lite.");
  });
});

describe("WhoIsBehind", () => {
  it("links each claim and each publication to its source", () => {
    render(<WhoIsBehind program="lite" />);
    expect(screen.getByText(/FELLOWS LITE™ is run by Hack Club, a 501\(c\)\(3\) nonprofit/)).toBeInTheDocument();
    for (const name of [/pacific crest trail/, /github hq/, /lisa su/, "The Wall Street Journal", "CBS News", "NASA.gov"]) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", expect.stringMatching(/^https:\/\//));
    }
  });
});
