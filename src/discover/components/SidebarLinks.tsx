import { BookOpen, Gamepad2, Library, MapPin, MessageCircleQuestion, Search, Spline, UserRound, Waypoints } from "lucide-react";
import { FRIEND_PATHS_HREF } from "../lib/links";

/** Discover's entries in the sidebar, after the app's own four. */
export const DISCOVER_LINKS = [
  { href: "/discover", label: "Discover", Icon: Search },
  { href: "/discover/library", label: "Library", Icon: Library },
  { href: "/discover/you", label: "You", Icon: UserRound },
] as const;

export const DISCOVER_FEATURES = [
  {
    href: "/discover/six-degrees",
    label: "Six Degrees",
    Icon: Spline,
    description: "Pick two artists and see the chain of people between them.",
  },
  {
    href: "/discover/connections",
    label: "Collaborators",
    Icon: Waypoints,
    description: "Start from one artist and see who they worked with.",
  },
  {
    href: "/discover/stories",
    label: "Stories",
    Icon: BookOpen,
    description: "Read stories about shared credits, samples, and record labels.",
  },
  {
    href: "/discover/ask",
    label: "Ask",
    Icon: MessageCircleQuestion,
    description: "Ask a question about an artist, song, or credit.",
  },
  {
    href: "/discover/games",
    label: "Games",
    Icon: Gamepad2,
    description: "Play daily music games and track your streak.",
  },
  {
    href: "/discover/around",
    label: "Around You",
    Icon: MapPin,
    description: "See campus and country charts based on what members share.",
  },
] as const;

const DISCOVER_PAGES = [...DISCOVER_LINKS, ...DISCOVER_FEATURES, { href: FRIEND_PATHS_HREF, label: "Friend paths" }];

/** The page name in the top bar. Entity pages belong to Discover. */
export function currentLink(pathname: string | null) {
  if (!pathname?.startsWith("/discover")) return null;
  return (
    DISCOVER_PAGES.find(({ href }) => href === pathname) ??
    DISCOVER_PAGES.find(({ href }) => href !== "/discover" && pathname.startsWith(`${href}/`)) ??
    DISCOVER_LINKS[0]
  );
}

/** Plain links: each side of the app reads the address when it loads. */
export function SidebarLinks({ pathname = null }: { pathname?: string | null }) {
  const page = currentLink(pathname);
  const current = page && (DISCOVER_LINKS.find(({ href }) => href === page.href) ?? DISCOVER_LINKS[0]);
  return DISCOVER_LINKS.map((link) => (
    <a
      key={link.href}
      className={`nav-option ${link === current ? "active" : ""}`}
      href={link.href}
      aria-label={link.label}
      aria-current={link === current ? "page" : undefined}
    >
      <link.Icon size={22} />
      <span>{link.label}</span>
      {link === current && <span className="nav-track" />}
    </a>
  ));
}
