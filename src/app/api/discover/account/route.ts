import { authConfig, ownerOf, sessionCookie } from "@/discover/lib/auth";
import { deleteAccount, outlived, readAccount } from "@/discover/lib/accounts";
import { ready, refuse, reply, signedOut } from "./shared";

// Who is signed in, and their synced data: { enabled, person, owner, synced }. `synced` is null when
// storage holds nothing for the account (the next save makes it again). A session that outlived its
// account (deleted elsewhere) is signed out here.
export async function GET(request: Request) {
  if (!authConfig()) return reply({ enabled: false, person: null, owner: null, synced: null });
  const found = ready(request, false);
  if (found instanceof Response) return found;
  const nobody = { enabled: true, person: null, owner: null, synced: null };
  if (!found.session) return reply(nobody);
  if (await outlived(found.store, found.session)) return signedOut(nobody);
  const { sub, name, picture, domain } = found.session.person;
  const account = await readAccount(found.store, sub);
  return reply({ enabled: true, person: { name, picture, domain }, owner: ownerOf(sub, found.secret), synced: account?.synced ?? null });
}

// Deletes the signed-in account, everything synced to it and its communities, and signs out.
export async function DELETE(request: Request) {
  const found = ready(request, true);
  if (found instanceof Response) return found;
  if (!found.person) return refuse(401, "Sign in first.");
  await deleteAccount(found.store, found.person.sub);
  return reply({ deleted: true }, 200, { "Set-Cookie": sessionCookie(null) });
}
