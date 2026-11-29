// The listening route when a service's reply breaks reading in a way no one planned for.
import { describe, expect, it, vi } from "vitest";

const thrown = vi.hoisted(() => ({ value: new TypeError("Cannot read properties of null (reading 'artist_name')") as unknown }));

vi.mock("@/discover/lib/listening", async (actual) => {
  const real = await actual<typeof import("@/discover/lib/listening")>();
  return {
    ...real,
    heardFrom: async () => {
      throw thrown.value;
    },
  };
});

import { GET } from "@/app/api/discover/listening/route";

describe("the listening route", () => {
  const ask = () => GET(new Request("http://x/api/discover/listening?service=listenbrainz&user=rob"));

  it("answers 502 with plain words, never the raw error", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await ask();
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "That service sent something unexpected. Try again later." });
    expect(logged).toHaveBeenCalledWith("[listening] listenbrainz reply couldn’t be read: TypeError");
    logged.mockRestore();
  });

  it("answers the same when what's thrown isn't an error at all", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    thrown.value = undefined;
    expect((await ask()).status).toBe(502);
    expect(logged).toHaveBeenCalledWith("[listening] listenbrainz reply couldn’t be read: undefined");
    logged.mockRestore();
  });
});
