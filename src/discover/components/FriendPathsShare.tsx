"use client";

import { Check, Copy, Route } from "lucide-react";
import { useState } from "react";
import { Modal } from "@/shared/Modal";
import { topIn, TOP_KEY } from "../lib/account-data";
import { DEMO_FRIEND_ARTISTS, DEMO_FRIEND_NAME, FRIEND_SIDE, friendHref } from "../lib/links";
import { DEMO_USER } from "../lib/services";
import { favouritesIn, PROFILE_KEY } from "../lib/stored";
import { AppLink } from "./parts";
import { keyOf, myArtists, useListening } from "./useListening";
import { useStored } from "./useStored";

const TITLE = "Send your artists to a friend";

export function useFriendArtists() {
  const { connected, heard, imports } = useListening();
  const favourites = favouritesIn(useStored(PROFILE_KEY)).artists;
  const top = topIn(useStored(TOP_KEY)).map((artist) => artist.id);
  const waiting = connected.some((service) => !heard[keyOf(service)]);
  const mine = myArtists(connected, heard, favourites, top, imports).slice(0, FRIEND_SIDE);
  return { mine, waiting };
}

export function FriendArtistsHelp({ className }: { className?: string }) {
  return (
    <p className={className}>
      First tell Song Nexus what you like. Connect a service in{" "}
      <AppLink className="inline-link" href="/discover/library">Library</AppLink> or add favourites in{" "}
      <AppLink className="inline-link" href="/about">About Me</AppLink>. To try it out, connect the demo
      listener ({DEMO_USER}) in Library.
    </p>
  );
}

function CopyLink({ path }: { path: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <button type="button" className="primary-button" onClick={() => void copy()}>
      {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
      <span aria-live="polite">{copied ? "Copied" : copied === false ? "Couldn’t copy" : "Copy your link"}</span>
    </button>
  );
}

function ShareArtists({ mine, waiting = false, onClose }: { mine: string[]; waiting?: boolean; onClose: () => void }) {
  const [name, setName] = useState("");
  const canCopy = !waiting && mine.length > 0;
  const path = friendHref(mine, name);
  return (
    <>
      {waiting ? (
        <p role="status">Finding your top artists…</p>
      ) : canCopy ? (
        <>
          <p>The link includes your top artists from the catalog and your optional name.</p>
          <input
            type="text"
            aria-label="Your name (optional)"
            placeholder="Your name (optional)"
            value={name}
            maxLength={24}
            onChange={(event) => setName(event.target.value)}
          />
        </>
      ) : (
        <FriendArtistsHelp />
      )}
      <p className="friend-demo-note">
        Trying it out?{" "}
        <AppLink className="inline-link" href={friendHref(DEMO_FRIEND_ARTISTS, DEMO_FRIEND_NAME)}>
          Open {DEMO_FRIEND_NAME}’s sample link
        </AppLink>
        , a made-up friend’s artists, to see where a link lands.
      </p>
      <div className="share-actions">
        <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
        {canCopy && <CopyLink key={path} path={path} />}
      </div>
    </>
  );
}

function ShareListeningArtists({ onClose }: { onClose: () => void }) {
  const artists = useFriendArtists();
  return <ShareArtists {...artists} onClose={onClose} />;
}

/** The results page can reuse the artists it has already loaded. */
export function FriendPathsButton({ mine }: { mine?: string[] }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <button
        type="button"
        className="secondary-button"
        aria-haspopup="dialog"
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true });
          setOpen(true);
        }}
      >
        <Route size={17} aria-hidden="true" /> {mine ? "Share your artists" : "Friend paths"}
      </button>
      {open && (
        <Modal label={TITLE} onClose={close}>
          <div className="modal-heading"><h2>{TITLE}</h2></div>
          {mine ? <ShareArtists mine={mine} onClose={close} /> : <ShareListeningArtists onClose={close} />}
        </Modal>
      )}
    </>
  );
}
