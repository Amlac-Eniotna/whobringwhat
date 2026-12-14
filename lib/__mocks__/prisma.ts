import { vi } from "vitest";

export const prisma = {
  $queryRaw: vi.fn(),
  // Par défaut, une transaction interactive exécute son callback avec ce même
  // client simulé : les tests vérifient les appels sur les mocks habituels.
  $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma)),
  list: {
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    deleteMany: vi.fn(),
  },
  item: {
    count: vi.fn(),
    create: vi.fn(),
    deleteMany: vi.fn(),
    updateMany: vi.fn(),
  },
  user: {
    delete: vi.fn(),
  },
  userList: {
    upsert: vi.fn(),
    deleteMany: vi.fn(),
  },
} as unknown as (typeof import("@/lib/prisma"))["prisma"];
