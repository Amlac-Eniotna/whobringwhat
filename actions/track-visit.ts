"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { headers } from "next/headers";
import { z } from "zod";

// Les ID de liste font 16 caractères : la borne haute laisse de la marge.
const ListIdSchema = z.string().min(1).max(64);

// Ne garde que le nom (et le code Prisma) de l'erreur : le message d'une
// erreur Prisma recopie les arguments de la requête, donc ce qu'a envoyé
// l'appelant.
function describeError(error: unknown): string {
  if (!(error instanceof Error)) return "Unknown error";
  const code =
    "code" in error && typeof error.code === "string" ? ` ${error.code}` : "";
  return `${error.name}${code}`;
}

export async function trackVisit(listId: string) {
  try {
    // Une server action reçoit ce que le client envoie, pas le type déclaré :
    // la valeur est validée avant le rate-limit, la session et Prisma.
    const parsed = ListIdSchema.safeParse(listId);
    if (!parsed.success) return { success: false };
    const id = parsed.data;

    const ip = await getClientIp();
    const limit = rateLimit(`track-visit:${ip}`, 60, 60_000);
    if (!limit.ok) return { success: false };

    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return { success: true, tracked: false };

    const list = await prisma.list.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!list) return { success: false };

    await prisma.userList.upsert({
      where: { userId_listId: { userId: session.user.id, listId: id } },
      create: { userId: session.user.id, listId: id },
      update: {},
    });

    return { success: true, tracked: true };
  } catch (error) {
    console.error("Failed to track visit:", describeError(error));
    return { success: false };
  }
}
