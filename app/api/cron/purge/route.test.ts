import { NextRequest } from "next/server";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";
import { GET } from "@/app/api/cron/purge/route";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/prisma");

const SECRET = "s".repeat(32);
const deleteLists = prisma.list.deleteMany as unknown as Mock;
const deleteItems = prisma.item.deleteMany as unknown as Mock;

function purgeRequest(authorization?: string) {
  return new NextRequest("http://127.0.0.1:3000/api/cron/purge", {
    headers: authorization ? { authorization } : {},
  });
}

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-15T03:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("GET /api/cron/purge", () => {
  it.each([
    ["sans en-tête Authorization", undefined],
    ["avec un mauvais secret", `Bearer ${"x".repeat(32)}`],
  ])("refuse un appel %s", async (_cas, authorization) => {
    const res = await GET(purgeRequest(authorization));

    expect(res.status).toBe(401);
    expect(deleteLists).not.toHaveBeenCalled();
  });

  it("refuse tout appel quand CRON_SECRET est vide", async () => {
    vi.stubEnv("CRON_SECRET", "");

    const res = await GET(purgeRequest("Bearer "));

    expect(res.status).toBe(401);
    expect(deleteLists).not.toHaveBeenCalled();
  });

  it("supprime les listes de plus de deux ans en une seule instruction", async () => {
    deleteLists.mockResolvedValueOnce({ count: 2 });
    const cutoff = new Date("2024-12-15T03:00:00.000Z");

    const res = await GET(purgeRequest(`Bearer ${SECRET}`));

    expect(res.status).toBe(200);
    expect(deleteLists).toHaveBeenCalledTimes(1);
    expect(deleteLists).toHaveBeenCalledWith({
      where: { updateAt: { lt: cutoff } },
    });
    // Les articles partent avec leur liste par la cascade de la clé
    // étrangère. Un second deleteMany rouvrirait la fenêtre où un ajout
    // concurrent fait échouer toute la purge.
    expect(deleteItems).not.toHaveBeenCalled();
    expect(await res.json()).toEqual({
      deletedLists: 2,
      cutoff: cutoff.toISOString(),
    });
  });
});
