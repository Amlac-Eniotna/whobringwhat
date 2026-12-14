"use server";

import { prisma } from "@/lib/prisma";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const AddItemSchema = z.object({
  listId: z.string().min(1, "L'ID de la liste est requis"),
  title: z
    .string()
    .min(1, "Le nom de l'article est requis")
    .max(100, "Le nom de l'article est trop long"),
  who: z.string().max(50, "Prénom trop long").optional(),
});

export type AddItemInput = z.infer<typeof AddItemSchema>;

const MAX_ITEMS_PER_LIST = 500;

export async function addItem(formData: FormData | AddItemInput) {
  try {
    const ip = await getClientIp();
    const limit = rateLimit(`add-item:${ip}`, 30, 60_000);
    if (!limit.ok) {
      return {
        success: false,
        error: { _form: ["Trop de requêtes, réessayez dans une minute."] },
      };
    }

    const inputData =
      formData instanceof FormData
        ? {
            listId: formData.get("listId")?.toString() || "",
            title: formData.get("title")?.toString() || "",
            who: formData.get("who")?.toString() || undefined,
          }
        : formData;

    const validatedData = AddItemSchema.safeParse(inputData);

    if (!validatedData.success) {
      return {
        success: false,
        error: validatedData.error.flatten().fieldErrors,
      };
    }

    const { listId, title, who } = validatedData.data;

    // Le verrou de ligne sur la liste sérialise les ajouts concurrents ; le
    // comptage, refait dans la même transaction, voit alors les insertions
    // déjà validées. READ COMMITTED est requis : sous REPEATABLE READ, le
    // comptage réutiliserait l'instantané pris avant l'attente du verrou.
    const outcome = await prisma.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "List" WHERE "id" = ${listId} FOR UPDATE`;
        if (locked.length === 0) return { kind: "not_found" as const };

        const itemCount = await tx.item.count({ where: { listId } });
        if (itemCount >= MAX_ITEMS_PER_LIST) return { kind: "full" as const };

        const item = await tx.item.create({ data: { listId, title, who } });
        return { kind: "created" as const, item };
      },
      { isolationLevel: "ReadCommitted" },
    );

    if (outcome.kind === "not_found") {
      return {
        success: false,
        error: { listId: ["List not found"] },
      };
    }

    if (outcome.kind === "full") {
      return {
        success: false,
        error: {
          _form: [
            `Cette liste a atteint la limite de ${MAX_ITEMS_PER_LIST} articles.`,
          ],
        },
      };
    }

    revalidatePath(`/${listId}`);

    return {
      success: true,
      data: outcome.item,
    };
  } catch (error) {
    console.error("Failed to add item:", error);
    return {
      success: false,
      error: { _form: ["Failed to add item. Please try again."] },
    };
  }
}
