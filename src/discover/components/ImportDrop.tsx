"use client";

import { FileUp, LoaderCircle } from "lucide-react";
import { useId, useState, type DragEvent } from "react";
import { matchArtists } from "../api";
import { readExports } from "../lib/imports";
import { importsIn, IMPORTS_KEY, MAX_IMPORTS, type Imported } from "../lib/music-apps";
import { readStored, writeStored } from "../lib/stored";
import type { ArtistRef } from "../lib/types";
import { plural } from "./parts";

type Status = { tone: "busy" | "done" | "problem"; text: string } | null;

const today = () => new Date().toISOString().slice(0, 10);
const visitOf = (a: ArtistRef | null) => (a ? { id: a.id, name: a.name, note: a.note, photo: a.photo } : null);
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Where a music app's data file is dropped or chosen: read here, counted by artist, kept in this browser. */
export default function ImportDrop({ name }: { name: string }) {
  const id = useId();
  const [status, setStatus] = useState<Status>(null);
  const [over, setOver] = useState(false);

  const take = async (files: File[]) => {
    if (!files.length) return;
    setStatus({ tone: "busy", text: `Reading ${plural(files.length, "file")}…` });
    try {
      const tally = await readExports(files.map((file) => ({ name: file.name, blob: file })));
      if (!tally.artists.length) {
        setStatus({
          tone: "problem",
          text: `No listening found in ${files.length === 1 ? "that file" : "those files"}. Check it’s the file from the steps above.`,
        });
        return;
      }
      setStatus({ tone: "busy", text: `Finding ${plural(tally.artists.length, "artist")} in the catalog…` });
      const { artists } = await matchArtists(tally.artists.map((a) => a.name));
      const imported: Imported = {
        id: newId(),
        app: tally.app,
        kinds: tally.kinds,
        added: today(),
        plays: tally.plays,
        saved: tally.saved,
        from: tally.from,
        to: tally.to,
        artists: tally.artists.map((a, i) => ({ name: a.name, plays: a.plays || null, saved: a.saved || null, artist: visitOf(artists[i] ?? null) })),
      };
      writeStored(IMPORTS_KEY, [imported, ...importsIn(readStored(IMPORTS_KEY))].slice(0, MAX_IMPORTS));
      const found = imported.artists.filter((a) => a.artist).length;
      setStatus({ tone: "done", text: `Added ${plural(imported.artists.length, "artist")}, ${found} of them in this catalog.` });
    } catch (error) {
      setStatus({ tone: "problem", text: (error as Error).message });
    }
  };

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    void take([...event.dataTransfer.files]);
  };

  return (
    <div
      className={`dx-drop${over ? " dx-drop-over" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      {status?.tone === "busy" ? <LoaderCircle className="dx-spin" size={28} aria-hidden="true" /> : <FileUp size={28} aria-hidden="true" />}
      <p>
        <strong>Drop your {name} file here</strong>, or{" "}
        <label htmlFor={id} className="dx-drop-choose">
          choose it
        </label>
      </p>
      <input
        id={id}
        className="dx-drop-input"
        type="file"
        multiple
        accept=".zip,.json,.csv,.html,.htm,.txt"
        aria-label={`Choose your ${name} file`}
        disabled={status?.tone === "busy"}
        onChange={(event) => {
          const files = [...event.target.files!];
          event.target.value = "";
          void take(files);
        }}
      />
      <small>Zip, JSON, CSV, HTML or text. Read in this browser: only artist names are sent, to find them in the catalog.</small>
      {status && (
        <p className={`dx-drop-status dx-drop-${status.tone}`} role={status.tone === "problem" ? "alert" : "status"}>
          {status.text}
        </p>
      )}
    </div>
  );
}
