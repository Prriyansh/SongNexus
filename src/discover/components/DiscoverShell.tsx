"use client";

import {
  ChevronRight,
  CircleHelp,
  CircleUserRound,
  GitCompareArrows,
  Menu,
  Music2,
  Network,
  Users,
  X,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { FRIEND_PATHS_HREF, FRIENDS_LINK_HREF } from "../lib/links";
import AccountSync from "./AccountSync";
import { currentLink, SidebarLinks } from "./SidebarLinks";
import { AppLink } from "./parts";
import { useSidebarPlace } from "./useSidebarPlace";

/**
 * Starts the walkthrough, which the root layout runs for both halves of the app (TOUR_EVENT in
 * src/frontend/tour.ts; a test clicks this button and listens for that).
 */
const TOUR_EVENT = "song-nexus:tour";

// The app's own screens, as its sidebar lists them (PAGES in src/frontend/components/AppFrame.tsx).
const APP_LINKS = [
  { href: "/about", label: "About Me", Icon: CircleUserRound },
  { href: "/connections", label: "Connection Web", Icon: Network },
  { href: FRIENDS_LINK_HREF, label: "Friends", Icon: Users },
  { href: "/compare/artists", label: "Compare", Icon: GitCompareArrows },
];

function NavigationLinks({ pathname = null }: { pathname?: string | null }) {
  const onFriendPaths = currentLink(pathname)?.href === FRIEND_PATHS_HREF;
  return (
    <>
      {APP_LINKS.map(({ href, label, Icon }) => {
        const active = onFriendPaths && href === FRIENDS_LINK_HREF;
        return (
          <a
            key={href}
            className={active ? "nav-option active" : "nav-option"}
            href={href}
            aria-label={label}
            aria-current={active ? "location" : undefined}
          >
            <Icon size={22} />
            <span>{label}</span>
            {active && <span className="nav-track" />}
          </a>
        );
      })}
      <SidebarLinks pathname={onFriendPaths ? null : pathname} />
    </>
  );
}

function CurrentLinks() {
  const pathname = usePathname();
  useSidebarPlace(pathname);
  return <NavigationLinks pathname={pathname} />;
}
const CurrentTitle = () => currentLink(usePathname())?.label ?? "Discover";

/** Tells the shell a new page has arrived. */
function OnArrival({ onArrive }: { onArrive: () => void }) {
  const pathname = usePathname();
  useEffect(onArrive, [pathname, onArrive]);
  return null;
}

/** A plain left click on a link to another Discover page: the ones that load without a reload. */
function leadsToPage(event: MouseEvent): boolean {
  if (event.defaultPrevented || event.button !== 0) return false;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const link = (event.target as Element).closest<HTMLAnchorElement>("a[href^='/discover']");
  return link !== null && link.target !== "_blank" && link.pathname !== window.location.pathname;
}

/** The app's sidebar and top bar around Discover's pages, with the app's own class names. */
/** `accounts`: sign-in is set up, so a signed-in person's data is kept in step. */
export default function DiscoverShell({ children, accounts = false }: { children: ReactNode; accounts?: boolean }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [arrive] = useState(() => () => {
    setLeaving(false);
    setMenuOpen(false);
  });
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const returnTo = menuButton.current;
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      returnTo?.focus();
    };
  }, [menuOpen]);

  return (
    <div
      className="app-shell dx-shell"
      onClickCapture={(event) => {
        if (leadsToPage(event)) setLeaving(true);
      }}
    >
      <a className="dx-skip" href="#discover-main">
        Skip to content
      </a>
      <div className="dx-progress" data-on={leaving || undefined} aria-hidden="true" />
      <Suspense>
        <OnArrival onArrive={arrive} />
      </Suspense>
      <div
        className={`sidebar-backdrop ${menuOpen ? "visible" : ""}`}
        onClick={() => setMenuOpen(false)}
      />
      <aside className={`sidebar ${menuOpen ? "open" : ""}`} aria-label="Song Nexus">
        <AppLink href="/" className="brand">
          <span className="brand-mark">
            <Music2 size={28} strokeWidth={2.5} />
          </span>
          <span>
            <strong>SONG NEXUS</strong>
          </span>
        </AppLink>
        {menuOpen && (
          <button
            ref={closeButton}
            type="button"
            className="dx-menu-close"
            onClick={() => setMenuOpen(false)}
            aria-label="Close navigation"
          >
            <X size={20} aria-hidden="true" />
          </button>
        )}
        <div className="sidebar-navigation">
          <span className="nav-caption">YOUR WORKSPACE</span>
          <nav aria-label="Main navigation">
            {/* Prerendering doesn't know the address, so the mark for "here" comes after. */}
            <Suspense fallback={<NavigationLinks />}>
              <CurrentLinks />
            </Suspense>
          </nav>
        </div>
      </aside>
      <div className="page-column">
        <header className="topbar">
          <div className="topbar-left">
            <button
              ref={menuButton}
              type="button"
              className="icon-button mobile-menu"
              onClick={() => setMenuOpen(true)}
              aria-label="Open navigation"
              aria-expanded={menuOpen}
            >
              <Menu size={23} />
            </button>
            <AppLink href="/" className="header-wordmark">
              <Music2 size={21} /> SONG NEXUS
            </AppLink>
            <ChevronRight size={15} aria-hidden="true" />
            <strong>
              <Suspense fallback="Discover">
                <CurrentTitle />
              </Suspense>
            </strong>
          </div>
          <div className="topbar-right">
            <button
              type="button"
              className="tour-button"
              aria-label="Take the tour"
              onClick={() => window.dispatchEvent(new Event(TOUR_EVENT))}
            >
              <CircleHelp size={17} aria-hidden="true" />
              <span>Tour</span>
            </button>
          </div>
        </header>
        {accounts && <AccountSync />}
        {children}
      </div>
    </div>
  );
}
