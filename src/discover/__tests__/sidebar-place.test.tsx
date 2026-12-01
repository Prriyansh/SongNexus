// @vitest-environment jsdom
// The sidebar's links keep their place from page to page, and show the link of the page that is open.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/discover/you";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

import { Sidebar } from "@/frontend/components/AppFrame";
import DiscoverShell from "../components/DiscoverShell";
import { FADE, SIDEBAR_KEY, useSidebarPlace } from "../components/useSidebarPlace";
import { all, browser, find, mount, render, unmount } from "./dom";

const HEIGHT = 400;
const LINK = 50;

/** Lays out the links as a browser would: one under another, moved up by how far they are scrolled. */
function layOut() {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const links = this.closest(".sidebar-navigation");
    if (!links || links === this) return { top: 0, bottom: HEIGHT } as DOMRect;
    const top = FADE + all(".nav-option").indexOf(this as HTMLElement) * LINK - links.scrollTop;
    return { top, bottom: top + LINK } as DOMRect;
  });
}

function Links({ here, at }: { here: string; at: number | null }) {
  useSidebarPlace(here);
  return (
    <div className="sidebar-navigation">
      {Array.from({ length: 14 }, (_, i) => (
        <a key={i} className={`nav-option ${i === at ? "active" : ""}`} />
      ))}
    </div>
  );
}

const links = () => find(".sidebar-navigation");
const scrollTo = (top: number) => {
  links().scrollTop = top;
  links().dispatchEvent(new Event("scroll"));
};

beforeEach(() => {
  browser();
  mount();
  sessionStorage.clear();
  pathname = "/discover/you";
  layOut();
});

afterEach(async () => {
  await unmount();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the sidebar’s place", () => {
  it("is kept from page to page", async () => {
    await render(<Links here="a" at={null} />);
    expect(links().scrollTop).toBe(0);
    scrollTo(120.4);
    expect(sessionStorage.getItem(SIDEBAR_KEY)).toBe("120");
    await unmount();
    mount();
    await render(<Links here="b" at={null} />);
    expect(links().scrollTop).toBe(120);
  });

  it("stays put when the open page’s link is in view already", async () => {
    sessionStorage.setItem(SIDEBAR_KEY, "100");
    await render(<Links here="a" at={5} />);
    expect(links().scrollTop).toBe(100);
  });

  it("moves just far enough to bring that link clear of the fades, up or down", async () => {
    await render(<Links here="a" at={13} />);
    expect(links().scrollTop).toBe(FADE + 14 * LINK - (HEIGHT - FADE));
    scrollTo(links().scrollTop); // jsdom doesn't say so itself
    await render(<Links here="b" at={1} />);
    expect(links().scrollTop).toBe(LINK);
  });

  it("moves only when the page changes, not when the same page draws again", async () => {
    await render(<Links here="a" at={0} />);
    scrollTo(300);
    await render(<Links here="a" at={0} />);
    expect(links().scrollTop).toBe(300);
    await render(<Links here="b" at={0} />);
    expect(links().scrollTop).toBe(0);
  });

  it("starts at the top when what was kept isn’t a number, or storage is refused", async () => {
    sessionStorage.setItem(SIDEBAR_KEY, "far");
    await render(<Links here="a" at={null} />);
    expect(links().scrollTop).toBe(0);
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new Error("refused");
      },
      setItem: () => {
        throw new Error("refused");
      },
    });
    await render(<Links here="b" at={null} />);
    expect(() => scrollTo(90)).not.toThrow();
    expect(links().scrollTop).toBe(90);
  });

  it("is kept on both halves of the app", async () => {
    await render(<DiscoverShell>content</DiscoverShell>);
    const shown = links().scrollTop;
    expect(find(".nav-option.active").getAttribute("aria-label")).toBe("You");
    expect(shown).toBeGreaterThan(0);
    await unmount();
    mount();
    sessionStorage.setItem(SIDEBAR_KEY, "40");
    await render(<Sidebar page="friends" open={false} onClose={() => {}} onNavigate={() => {}} />);
    expect(links().scrollTop).toBe(40);
    await render(<Sidebar page="about" open={false} onClose={() => {}} onNavigate={() => {}} />);
    expect(links().scrollTop).toBe(0);
  });
});
