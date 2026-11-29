import { syncedIn } from "@/discover/lib/account-data";
import { MAX_SYNCED, saveSynced } from "@/discover/lib/accounts";
import { LIMITS, tooMany } from "@/discover/lib/limits";
import { accountGone, ready, refuse, reply } from "../shared";

// Saves the signed-in person's synced data (games, hidden artists, Top 5, services), checked first.
export async function PUT(request: Request) {
  const found = ready(request, true);
  if (found instanceof Response) return found;
  if (!found.session) return refuse(401, "Sign in first.");
  const busy = await tooMany(request, LIMITS.sync, found.store, Date.now(), found.session.person.sub);
  if (busy) return busy;
  const text = await request.text();
  if (text.length > MAX_SYNCED) return refuse(413, "That’s more than an account keeps.");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return refuse(400, "That isn’t data Song Nexus keeps.");
  }
  const synced = await saveSynced(found.store, found.session, syncedIn(body));
  return synced ? reply({ synced }) : accountGone();
}
