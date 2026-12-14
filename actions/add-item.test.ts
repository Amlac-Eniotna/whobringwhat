import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { addItem } from "@/actions/add-item";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";

vi.mock("@/lib/prisma");
vi.mock("@/lib/rate-limit");
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const rateLimitMock = rateLimit as unknown as Mock;
const transaction = prisma.$transaction as unknown as Mock;
const lockList = prisma.$queryRaw as unknown as Mock;
const findList = prisma.list.findUnique as unknown as Mock;
const countItems = prisma.item.count as unknown as Mock;
const createItem = prisma.item.create as unknown as Mock;
const revalidatePathMock = revalidatePath as unknown as Mock;

const fakeItem = {
  id: 1,
  listId: "list_1",
  title: "Pain",
  who: "Zoé",
  createdAt: new Date("2026-01-01"),
  updateAt: new Date("2026-01-01"),
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("addItem", () => {
  it("refuse quand la limite de requêtes est atteinte", async () => {
    rateLimitMock.mockReturnValueOnce({ ok: false, remaining: 0 });

    const result = await addItem({ listId: "list_1", title: "Pain" });

    expect(result).toEqual({
      success: false,
      error: { _form: ["Trop de requêtes, réessayez dans une minute."] },
    });
    expect(transaction).not.toHaveBeenCalled();
  });

  it("rejette un titre vide", async () => {
    const result = await addItem({ listId: "list_1", title: "" });

    expect(result).toEqual({
      success: false,
      error: { title: ["Le nom de l'article est requis"] },
    });
  });

  it("rejette un listId vide", async () => {
    const result = await addItem({ listId: "", title: "Pain" });

    expect(result).toEqual({
      success: false,
      error: { listId: ["L'ID de la liste est requis"] },
    });
  });

  it("rejette un titre de plus de 100 caractères", async () => {
    const result = await addItem({
      listId: "list_1",
      title: "a".repeat(101),
    });

    expect(result).toEqual({
      success: false,
      error: { title: ["Le nom de l'article est trop long"] },
    });
  });

  it("rejette un prénom de plus de 50 caractères", async () => {
    const result = await addItem({
      listId: "list_1",
      title: "Pain",
      who: "a".repeat(51),
    });

    expect(result).toEqual({
      success: false,
      error: { who: ["Prénom trop long"] },
    });
  });

  it("échoue si la liste n'existe pas", async () => {
    lockList.mockResolvedValueOnce([]);

    const result = await addItem({ listId: "absente", title: "Pain" });

    expect(result).toEqual({
      success: false,
      error: { listId: ["List not found"] },
    });
    expect(createItem).not.toHaveBeenCalled();
  });

  it("refuse d'ajouter au-delà de 500 articles", async () => {
    lockList.mockResolvedValueOnce([{ id: "list_1" }]);
    countItems.mockResolvedValueOnce(500);

    const result = await addItem({ listId: "list_1", title: "Pain" });

    expect(result).toEqual({
      success: false,
      error: {
        _form: ["Cette liste a atteint la limite de 500 articles."],
      },
    });
    expect(createItem).not.toHaveBeenCalled();
  });

  it("crée l'article et revalide la page de la liste", async () => {
    lockList.mockResolvedValueOnce([{ id: "list_1" }]);
    countItems.mockResolvedValueOnce(0);
    createItem.mockResolvedValueOnce(fakeItem);

    const result = await addItem({
      listId: "list_1",
      title: "Pain",
      who: "Zoé",
    });

    expect(result).toEqual({ success: true, data: fakeItem });
    expect(createItem).toHaveBeenCalledWith({
      data: { listId: "list_1", title: "Pain", who: "Zoé" },
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/list_1");
    expect(rateLimitMock).toHaveBeenCalledWith(
      "add-item:203.0.113.1",
      30,
      60_000,
    );
  });

  it("accepte un FormData (who absent → undefined)", async () => {
    lockList.mockResolvedValueOnce([{ id: "list_1" }]);
    countItems.mockResolvedValueOnce(0);
    createItem.mockResolvedValueOnce({ ...fakeItem, who: null });

    const formData = new FormData();
    formData.append("listId", "list_1");
    formData.append("title", "Pain");

    const result = await addItem(formData);

    expect(result).toEqual({
      success: true,
      data: { ...fakeItem, who: null },
    });
    expect(createItem).toHaveBeenCalledWith({
      data: { listId: "list_1", title: "Pain", who: undefined },
    });
  });

  it("verrouille la liste, recompte puis insère dans une transaction READ COMMITTED", async () => {
    lockList.mockResolvedValueOnce([{ id: "list_1" }]);
    countItems.mockResolvedValueOnce(499);
    createItem.mockResolvedValueOnce(fakeItem);

    const result = await addItem({ listId: "list_1", title: "Pain" });

    expect(result).toEqual({ success: true, data: fakeItem });
    // Sous REPEATABLE READ, le recomptage réutiliserait l'instantané pris
    // avant l'attente du verrou : deux ajouts simultanés passeraient à 499.
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "ReadCommitted",
    });
    const [sql, ...params] = lockList.mock.calls[0];
    expect(sql.join("?").replace(/\s+/g, " ")).toContain(
      'SELECT "id" FROM "List" WHERE "id" = ? FOR UPDATE',
    );
    expect(params).toEqual(["list_1"]);
    expect(lockList.mock.invocationCallOrder[0]).toBeLessThan(
      countItems.mock.invocationCallOrder[0],
    );
    expect(countItems.mock.invocationCallOrder[0]).toBeLessThan(
      createItem.mock.invocationCallOrder[0],
    );
    expect(findList).not.toHaveBeenCalled();
  });

  it("renvoie une erreur générique si Prisma échoue", async () => {
    lockList.mockRejectedValueOnce(new Error("db down"));

    const result = await addItem({ listId: "list_1", title: "Pain" });

    expect(result).toEqual({
      success: false,
      error: { _form: ["Failed to add item. Please try again."] },
    });
  });
});
