import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

const sha256 = (path: string) =>
  createHash("sha256").update(readFileSync(path)).digest("hex");

// Le module lit ANALYTICS_API_URL à son chargement : on le recharge à chaque
// test, après avoir posé l'environnement voulu.
async function loadRoute() {
  vi.resetModules();
  return import("./route");
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("route /api/op", () => {
  // Toute mise à jour de @openpanel/web fait échouer ce test : il faut alors
  // recopier (donc relire) le traqueur dans public/op1.js.
  it("public/op1.js est la copie exacte du traqueur du paquet verrouillé", () => {
    expect(sha256("public/op1.js")).toBe(
      sha256("node_modules/@openpanel/web/dist/src/tracker.global.js"),
    );
  });

  it("GET /api/op/op1.js répond 404 sans rien télécharger", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const { GET } = await loadRoute();

    const res = await GET(
      new Request("http://localhost/api/op/op1.js?v=1.5.1"),
    );

    expect(res.status).toBe(404);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("relaie toujours les événements vers ANALYTICS_API_URL", async () => {
    vi.stubEnv("ANALYTICS_API_URL", "https://analytics.example.test/api");
    const fetchSpy = vi.fn(async () =>
      Response.json({ ok: true }, { status: 202 }),
    );
    vi.stubGlobal("fetch", fetchSpy);
    const { POST } = await loadRoute();

    const res = await POST(
      new Request("http://localhost/api/op/track", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "track", payload: { name: "dummy" } }),
      }),
    );

    expect(res.status).toBe(202);
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://analytics.example.test/api/track",
      expect.objectContaining({ method: "POST" }),
    );
  });
});
