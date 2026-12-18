import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShopShelf } from "@/components/lite/ShopShelf";
import { CityBoundary, CityDashboard } from "./CityDashboard";
import { canShowCity, CITY_MIN_WIDTH } from "./gate";

type SceneProps = { onReady: () => void };
const scene = vi.hoisted(() => ({ render: (() => null) as (props: { onReady: () => void }) => React.ReactNode }));
// The real scene needs WebGL; what is tested here is the frame around it.
vi.mock("@/app/lite/actions", () => ({ tourSeenAction: vi.fn(), dismissChecklistAction: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard", useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }) }));
vi.mock("next/dynamic", () => ({ default: () => (props: SceneProps) => scene.render(props) }));

const plain = (
  <>
    <h1>Your city.</h1>
    <a href="/shop">amazon</a>
  </>
);

function browser({ width = 1280, reducedMotion = false, webgl = true } = {}) {
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reducedMotion && query.includes("reduce"), addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => (webgl ? {} : null)) as never);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  scene.render = () => null;
});

describe("the city gate", () => {
  const ok = { width: CITY_MIN_WIDTH, reducedMotion: false, webgl: true };

  it("lets the city show on a wide screen with WebGL and no reduced-motion preference", () => {
    expect(canShowCity(ok)).toBe(true);
    expect(canShowCity({ ...ok, width: 1920 })).toBe(true);
  });

  it("refuses a narrow screen", () => {
    expect(canShowCity({ ...ok, width: CITY_MIN_WIDTH - 1 })).toBe(false);
    expect(canShowCity({ ...ok, width: 390 })).toBe(false);
  });

  it("refuses when reduced motion is asked for", () => {
    expect(canShowCity({ ...ok, reducedMotion: true })).toBe(false);
  });

  it("refuses without WebGL", () => {
    expect(canShowCity({ ...ok, webgl: false })).toBe(false);
  });
});

describe("CityDashboard", () => {
  it("is the plain dashboard on a phone, and never mounts the city", () => {
    browser({ width: 390 });
    const mounted = vi.fn<(props: SceneProps) => null>(() => null);
    scene.render = mounted;
    render(<CityDashboard>{plain}</CityDashboard>);
    expect(screen.getByTestId("lite-dash")).toHaveAttribute("data-city", "off");
    expect(screen.getByRole("link", { name: "amazon" })).toHaveAttribute("href", "/shop");
    expect(mounted).not.toHaveBeenCalled();
    expect(document.querySelector(".dash-city")).toBeNull();
  });

  it("shows the city's layout with a loading mark until the city has drawn, then switches on with the same links", () => {
    browser();
    let ready = () => {};
    scene.render = (props) => {
      ready = props.onReady;
      return <canvas />;
    };
    const { rerender } = render(<CityDashboard>{plain}</CityDashboard>);
    expect(screen.getByTestId("lite-dash")).toHaveAttribute("data-city", "loading");
    // A still picture of the city stands in until the live one has drawn.
    expect(screen.getByTestId("city-loading")).toHaveAttribute("data-state", "loading");
    expect(document.querySelector(".dash-poster")).toHaveAttribute("src", "/lite/city-poster.webp");
    expect(document.querySelector(".dash-city")).toHaveAttribute("aria-hidden", "true");
    // The links are usable while it loads.
    expect(screen.getByRole("link", { name: "amazon" })).toHaveAttribute("href", "/shop");
    ready();
    rerender(<CityDashboard>{plain}</CityDashboard>);
    expect(screen.getByTestId("lite-dash")).toHaveAttribute("data-city", "on");
    // The still stays to fade out; it is only ever decoration.
    expect(screen.getByTestId("city-loading")).toHaveAttribute("data-state", "on");
    expect(screen.getByTestId("city-loading")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("link", { name: "amazon" })).toBeInTheDocument();
  });

  it("remembers in a cookie that this browser showed the city, and forgets when it can't", () => {
    const written = vi.spyOn(document, "cookie", "set");
    browser();
    const { unmount } = render(<CityDashboard>{plain}</CityDashboard>);
    expect(written).toHaveBeenLastCalledWith(expect.stringMatching(/^ff_lite_city=1; path=\/dashboard; max-age=31536000/));
    unmount();
    browser({ width: 390 });
    render(<CityDashboard hint>{plain}</CityDashboard>);
    expect(written).toHaveBeenLastCalledWith(expect.stringMatching(/^ff_lite_city=; path=\/dashboard; max-age=0/));
    // The hint is only trusted until the browser has been checked.
    expect(screen.getByTestId("lite-dash")).toHaveAttribute("data-city", "off");
  });

  it("renders the city's layout on the server when the browser showed the city last time", () => {
    expect(renderToString(<CityDashboard hint>{plain}</CityDashboard>)).toContain('data-city="loading"');
    expect(renderToString(<CityDashboard>{plain}</CityDashboard>)).toContain('data-city="off"');
  });

  it("puts the plain dashboard back when the city throws", () => {
    browser();
    vi.spyOn(console, "error").mockImplementation(() => {});
    scene.render = () => {
      throw new Error("no context");
    };
    render(<CityDashboard>{plain}</CityDashboard>);
    expect(screen.getByTestId("lite-dash")).toHaveAttribute("data-city", "off");
    expect(document.querySelector(".dash-city")).toBeNull();
    expect(screen.getByRole("heading", { name: "Your city." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "amazon" })).toBeInTheDocument();
  });

  it("has a boundary that reports the failure and renders nothing in its place", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onError = vi.fn();
    const Broken = () => {
      throw new Error("lost");
    };
    const { container } = render(
      <CityBoundary onError={onError}>
        <Broken />
      </CityBoundary>,
    );
    expect(onError).toHaveBeenCalledOnce();
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the shop shelves", () => {
  const item = { id: "i1", name: "Sticker pack", description: "ten vinyl stickers", imageUrl: null, price: 4000, stock: null, onSale: true };

  it("lists items with a price and a way to buy what the buyer can afford", () => {
    render(<ShopShelf items={[item, { ...item, id: "i2", name: "Hoodie", price: 9000, stock: 3 }]} balance={5000} query="" anyOnSale />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Spend your alt coins");
    expect(screen.getByRole("link", { name: "Buy Sticker pack" })).toHaveAttribute("href", "/shop/i1/buy");
    expect(screen.getByText("3 left")).toBeInTheDocument();
    // Too dear: no link, and how many coins are missing.
    expect(screen.queryByRole("link", { name: "Buy Hoodie" })).toBeNull();
    expect(screen.getByTestId("shop-short")).toHaveTextContent("40.00 more alt coins needed");
  });

  it("marks a sold-out item and offers no way to buy it", () => {
    render(<ShopShelf items={[{ ...item, stock: 0 }]} balance={99999} query="" anyOnSale />);
    expect(screen.getByText("Sold out")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Buy/ })).toBeNull();
  });

  it("says the shelves are empty when nothing is on sale", () => {
    render(<ShopShelf items={[]} balance={0} query="" anyOnSale={false} />);
    expect(screen.getByTestId("shop-empty")).toHaveTextContent("the shelves are empty right now");
    expect(screen.queryByTestId("shop-items")).toBeNull();
  });

  it("says a search matched nothing and offers to clear it", () => {
    render(<ShopShelf items={[]} balance={0} query="socks" anyOnSale />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Results for “socks”");
    expect(screen.getByTestId("shop-empty")).toHaveTextContent("nothing matched “socks”");
    expect(screen.getByRole("link", { name: "Clear the search" })).toHaveAttribute("href", "/shop");
  });
});
