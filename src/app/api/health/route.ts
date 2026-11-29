import { connection } from "next/server";
import { healthOf } from "@/lib/health";
import { answer, CACHE, ok } from "../respond";

// What this deployment can do, for checking a release: which features are on, and what's set up
// wrong. Answers 200 either way; `ok` says whether there are problems.
export async function GET() {
  return answer("health", "checking this deployment", async () => {
    await connection();
    return ok(healthOf(process.env), CACHE.never);
  });
}
