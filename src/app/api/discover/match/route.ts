import { KEPT as MAX_NAMES } from "@/discover/lib/imports";
import { LIMITS, tooMany } from "@/discover/lib/limits";
import { artistNamed } from "@/discover/lib/listening";
import { graph } from "@/discover/lib/server";

// The catalog's artist for each name (POST { names: string[] }, up to the 100 an import keeps), in the
// same order, null where there is none: for imported files and sign-ins, whose listening stays in the
// browser. Only names are sent, none is kept or logged, and the answer isn't cached anywhere.
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const names = body && typeof body === "object" ? (body as { names?: unknown }).names : undefined;
  if (!Array.isArray(names) || names.length > MAX_NAMES || !names.every((n) => typeof n === "string" && n.length <= 200))
    return Response.json({ error: `Send up to ${MAX_NAMES} artist names.` }, { status: 400 });
  const busy = await tooMany(request, LIMITS.match);
  if (busy) return busy;
  const c = graph().catalog;
  return Response.json(
    { artists: names.map((name: string) => (name.trim() ? artistNamed(c, name) : null)) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
