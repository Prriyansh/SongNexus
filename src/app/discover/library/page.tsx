import Library from "@/discover/components/Library";
import { pageMetadata } from "@/discover/lib/metadata";
import { musicConfig } from "@/discover/lib/music-apps";

// About one person, so search engines leave it out.
export const metadata = {
  ...pageMetadata(
    "Library",
    "Bring your listening from Spotify, YouTube Music, Apple Music, Last.fm and more, and see how the artists you play are connected.",
    "/discover/library",
  ),
  robots: { index: false, follow: true },
};

export default function LibraryPage() {
  return (
    <>
      <header className="dx-head">
        <h1>Library</h1>
        <p>
          Bring your music from Spotify, YouTube Music, Apple Music and the other apps you use, see it all together, and find how
          the artists you play are connected in the credits. Kept in this browser.
        </p>
      </header>
      <Library config={musicConfig(process.env)} />
    </>
  );
}
