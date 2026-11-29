// What the account routes share: the settings they need, and their answers.
import { authConfig, sameOrigin, sessionCookie, sessionOf, type Person, type Session } from "@/discover/lib/auth";
import { store, type Store } from "@/discover/lib/store";

const NO_STORE = { "Cache-Control": "no-store" };

export const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { ...NO_STORE, ...headers } });

export const refuse = (status: number, error: string) => reply({ error }, status);

/** An answer for a session that outlived its account (deleted elsewhere): `body`, signed out. */
export const signedOut = (body: unknown, status = 200) => reply(body, status, { "Set-Cookie": sessionCookie(null) });

/** The 401 for a change from a session that outlived its account. */
export const accountGone = () => signedOut({ error: "Your account isn’t there any more. Sign in again." }, 401);

type Ready = { store: Store; clientId: string; secret: string; person: Person | null; session: Session | null };

/**
 * Everything an account route needs, or the answer to send instead: 503 when sign-in or storage
 * isn't set up, 403 for a change asked by another site.
 */
export function ready(request: Request, changes: boolean): Ready | Response {
  const config = authConfig();
  const kept = store();
  if (!config || !kept) return refuse(503, "Accounts aren’t set up on this server.");
  if (changes && !sameOrigin(request)) return refuse(403, "That has to come from Song Nexus itself.");
  const session = sessionOf(request);
  return { store: kept, ...config, person: session?.person ?? null, session };
}
