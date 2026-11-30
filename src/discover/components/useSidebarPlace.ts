"use client";

import { useLayoutEffect } from "react";

/** How far down its links the sidebar was, in this tab. */
export const SIDEBAR_KEY = "song-nexus-sidebar";
/** The height of the fade at each end of the links (integration.css), where a link is hard to read. */
export const FADE = 32;

// Storage can be refused; then the sidebar starts at the top.
function savedPlace(): number {
  try {
    return Number(sessionStorage.getItem(SIDEBAR_KEY)) || 0;
  } catch {
    return 0;
  }
}

function savePlace(top: number) {
  try {
    sessionStorage.setItem(SIDEBAR_KEY, String(Math.round(top)));
  } catch {
    // Not kept.
  }
}

/**
 * Keeps the sidebar where it was from page to page, since most of its links load a new one, and
 * scrolls the link of the page that is `here` clear of the fades if it isn't already.
 */
export function useSidebarPlace(here: string | null) {
  useLayoutEffect(() => {
    const links = document.querySelector<HTMLElement>(".sidebar-navigation")!;
    links.scrollTop = savedPlace();
    const current = links.querySelector(".nav-option.active")?.getBoundingClientRect();
    if (current) {
      const { top, bottom } = links.getBoundingClientRect();
      const above = top + FADE - current.top;
      const below = current.bottom - (bottom - FADE);
      if (above > 0) links.scrollTop -= above;
      else if (below > 0) links.scrollTop += below;
    }
    const save = () => savePlace(links.scrollTop);
    links.addEventListener("scroll", save, { passive: true });
    return () => links.removeEventListener("scroll", save);
  }, [here]);
}
