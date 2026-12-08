import { authConfig, sessionOf } from "@/discover/lib/auth";
import { communityOf, join, leave, MAX_SHARED, memberships, viewOf } from "@/discover/lib/communities";
import { dayNumber } from "@/discover/lib/days";
import { LIMITS, tooMany } from "@/discover/lib/limits";
import { sampleIds } from "@/discover/lib/samples";
import { graph } from "@/discover/lib/server";
import { memoryStore, store } from "@/discover/lib/store";
import { outlived } from "@/discover/lib/accounts";
import { accountGone, ready, refuse, reply, signedOut } from "../account/shared";
import { bodyOf } from "../games/request";

// A community's chart, open to anyone: ?id=campus:wisc.edu or ?id=country:US. Without an ID, the
// communities the signed-in person belongs to, the campus their account could join, and the sample
// communities made up for a demo (on unless AROUND_YOU_SAMPLES=0). Without storage nobody can join, so
// the charts are worked out afresh on each request from the sample members alone, and nothing is kept.
export async function GET(request: Request) {
  const stored = store();
  const kept = stored ?? memoryStore();
  const session = stored && authConfig() ? sessionOf(request) : null;
  // A session that outlived its account is signed out, as the account route does.
  const gone = session !== null && (await outlived(kept, session));
  const person = gone ? null : (session?.person ?? null);
  const day = dayNumber(Date.now());
  const id = new URL(request.url).searchParams.get("id");
  if (id === null) {
    // A membership a later deploy no longer knows (a country renamed away, say) is left out.
    const joined = (person ? await memberships(kept, person.sub) : []).map(communityOf).filter((c) => c !== null);
    const views = await Promise.all(joined.map((c) => viewOf(graph(), kept, c, day, person!.sub)));
    const samples = sampleIds().map((s) => communityOf(s)!);
    const overview = { joined: views, campus: person?.domain ? `campus:${person.domain}` : null, signedIn: person !== null, samples, joinable: stored !== null };
    return gone ? signedOut(overview) : reply(overview);
  }
  const community = communityOf(id);
  if (!community) return refuse(400, "That isn’t a campus or a country.");
  return reply(await viewOf(graph(), kept, community, day, person?.sub ?? null));
}

// Joins a community, or renews membership, sharing up to 25 artists: { id, artists }.
export async function POST(request: Request) {
  const found = ready(request, true);
  if (found instanceof Response) return found;
  if (!found.session) return refuse(401, "Sign in first.");
  const { session } = found;
  const busy = await tooMany(request, LIMITS.community, found.store, Date.now(), session.person.sub);
  if (busy) return busy;
  // A session that outlived its account can't join anything.
  if (await outlived(found.store, session)) return accountGone();
  const body = await bodyOf(request);
  const community = typeof body?.id === "string" ? communityOf(body.id) : null;
  if (!community) return refuse(400, "That isn’t a campus or a country.");
  if (community.kind === "campus" && session.person.domain !== community.name)
    return refuse(403, `Only people signed in with a ${community.name} account can join.`);
  const c = graph().catalog;
  const artists = (Array.isArray(body!.artists) ? body!.artists : [])
    .filter((a): a is string => typeof a === "string" && c.artistAt.has(a))
    .slice(0, MAX_SHARED);
  await join(found.store, community.id, session.person.sub, artists);
  // A deletion that landed while joining marked the account first: take the membership back.
  if (await outlived(found.store, session)) {
    await leave(found.store, community.id, session.person.sub);
    return accountGone();
  }
  return reply(await viewOf(graph(), found.store, community, dayNumber(Date.now()), session.person.sub));
}

// Leaves a community: ?id=…
export async function DELETE(request: Request) {
  const found = ready(request, true);
  if (found instanceof Response) return found;
  if (!found.person) return refuse(401, "Sign in first.");
  const busy = await tooMany(request, LIMITS.community, found.store, Date.now(), found.person.sub);
  if (busy) return busy;
  const community = communityOf(new URL(request.url).searchParams.get("id") ?? "");
  if (!community) return refuse(400, "That isn’t a campus or a country.");
  await leave(found.store, community.id, found.person.sub);
  return reply({ left: community.id });
}
