"use client";

import { Check, ExternalLink, Headphones, X } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";
import { isAppId, MUSIC_APPS, WAY_NAMES, type AppId, type MusicApp } from "../lib/music-apps";
import { SAMPLE_FILES } from "../lib/sample-imports";
import BrandMark from "./BrandMark";
import ImportDrop from "./ImportDrop";

/** Told when the app chosen changes, as the browser tells "popstate". */
const APP_CHANGED = "song-nexus-app";
const readApp = () => {
  const app = new URLSearchParams(window.location.search).get("app");
  return isAppId(app) ? app : null;
};
const subscribe = (onChange: () => void) => {
  window.addEventListener("popstate", onChange);
  window.addEventListener(APP_CHANGED, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(APP_CHANGED, onChange);
  };
};

/** The app opened in Library, kept in the address (?app=spotify) so it can be shared. */
export function useChosenApp(): [AppId | null, (app: AppId | null) => void] {
  const app = useSyncExternalStore(subscribe, readApp, () => null);
  const choose = (next: AppId | null) => {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("app", next);
    else url.searchParams.delete("app");
    window.history.replaceState(window.history.state, "", url);
    window.dispatchEvent(new Event(APP_CHANGED));
  };
  return [app, choose];
}

export function AppMarks({ app, size = 48 }: { app: MusicApp; size?: number }) {
  return (
    <span className="dx-app-marks">
      {app.brands.length ? (
        app.brands.map((brand) => <BrandMark key={brand} brand={brand} size={size} decorative />)
      ) : (
        <span className="dx-brand dx-brand-plain" style={{ width: size, height: size }}>
          <Headphones size={Math.round(size * 0.5)} aria-hidden="true" />
        </span>
      )}
    </span>
  );
}

/** Every app, as a card: what it brings, how it connects, and whether it's connected here. */
export function AppGrid({ chosen, onChoose, states }: { chosen: AppId | null; onChoose: (app: AppId | null) => void; states: Partial<Record<AppId, string>> }) {
  return (
    <ul className="dx-apps">
      {MUSIC_APPS.map((app) => (
        <li key={app.id}>
          <button
            type="button"
            className="dx-app"
            aria-expanded={chosen === app.id}
            {...(chosen === app.id ? { "aria-controls": "music-app" } : {})}
            onClick={() => onChoose(chosen === app.id ? null : app.id)}
          >
            <AppMarks app={app} />
            <span className="dx-app-text">
              <strong>{app.name}</strong>
              <small>{app.brings}</small>
              <span className="dx-app-ways">
                {app.ways.map((way) => (
                  <span key={way}>{WAY_NAMES[way]}</span>
                ))}
              </span>
              {states[app.id] && (
                <span className="dx-app-on">
                  <Check size={14} aria-hidden="true" /> {states[app.id]}
                </span>
              )}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** How to get an app's data file, and where to drop it. */
export function FileSteps({ app }: { app: MusicApp }) {
  return (
    <div className="dx-way">
      <h4>Import your data</h4>
      <ol className="dx-how">
        {app.steps!.map((step) => (
          <li key={step.text}>
            {step.text}
            {step.link && (
              <>
                {" "}
                <a href={step.link.href} target="_blank" rel="noreferrer">
                  {step.link.label} <ExternalLink size={13} aria-hidden="true" />
                </a>
              </>
            )}
          </li>
        ))}
      </ol>
      {app.wait && <p className="dx-hint">{app.wait}</p>}
      <ImportDrop name={app.id === "others" ? "playlist" : app.name} sample={SAMPLE_FILES[app.id]} />
    </div>
  );
}

/** The app opened: its ways in, one after another. */
export function AppDetail({ app, onClose, children }: { app: MusicApp; onClose: () => void; children: ReactNode }) {
  return (
    <section id="music-app" className="dx-app-detail" aria-labelledby="music-app-title">
      <header className="dx-app-detail-head">
        <AppMarks app={app} size={40} />
        <h3 id="music-app-title">{app.name}</h3>
        <button type="button" className="dx-icon-button" aria-label={`Close ${app.name}`} onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      {children}
    </section>
  );
}
