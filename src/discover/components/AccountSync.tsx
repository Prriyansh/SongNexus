"use client";

import { useEffect } from "react";
import { account, saveSynced } from "../api";
import { keepInStep, syncedFrom, takeOver } from "../lib/account-data";
import { readStored, subscribeStored, writeStored } from "../lib/stored";

/** Told when someone signs in or out on this page, so syncing starts or stops. */
export const ACCOUNT_CHANGED = "song-nexus-account";
/** Changes are saved this long after the last one, so a burst of them is one save. */
export const SYNC_DELAY_MS = 1500;

/**
 * Keeps a signed-in person's games, hidden artists, Top 5 and services in step: on arrival this
 * browser takes the account's (merging in what it had before any sign-in), and later changes here
 * are saved to the account. One made just before leaving the page is saved on the next.
 * Draws nothing.
 */
export default function AccountSync() {
  useEffect(() => {
    let signedIn = false;
    let saved = "";
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller = new AbortController();

    const save = () => {
      const current = syncedFrom(readStored);
      const text = JSON.stringify(current);
      if (!signedIn || text === saved) return;
      saved = text;
      const kept = () => keepInStep(current, writeStored);
      saveSynced(current).then(kept, () => {
        // Try again with the next change. Meanwhile see whether the account is still there: a
        // deleted one signs this browser out. Only the status is read, so a server that keeps
        // failing can't start a loop of saves.
        saved = "";
        account()
          .then(({ person }) => void (signedIn = person !== null))
          .catch(() => {});
      });
    };
    const check = () => {
      controller.abort();
      controller = new AbortController();
      account(controller.signal)
        .then(({ person, owner, synced }) => {
          signedIn = person !== null;
          if (!person) return;
          saved = synced ? JSON.stringify(synced) : "";
          takeOver(owner!, synced, readStored, writeStored);
          save();
        })
        .catch(() => {});
    };
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(save, SYNC_DELAY_MS);
    };

    check();
    const stop = subscribeStored(later);
    window.addEventListener(ACCOUNT_CHANGED, check);
    return () => {
      controller.abort();
      clearTimeout(timer);
      stop();
      window.removeEventListener(ACCOUNT_CHANGED, check);
    };
  }, []);
  return null;
}
