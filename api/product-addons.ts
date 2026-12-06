import { and, asc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import {
  productAddOnGroups,
  productAddOnOptions,
  type Product,
} from "@db/schema";
import { getDb } from "./queries/connection";

export type AddOnSelectionInput = {
  groupId: number;
  optionId: number;
};

export async function validateAndPriceConfiguredProduct(
  product: Product,
  selections: AddOnSelectionInput[],
) {
  if (!Number.isInteger(product.stock) || product.stock < 0) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "This product has invalid stock information.",
    });
  }

  const db = getDb();
  const groups = await db.query.productAddOnGroups.findMany({
    where: and(
      eq(productAddOnGroups.productId, product.id),
      eq(productAddOnGroups.active, true),
    ),
    orderBy: [asc(productAddOnGroups.sortOrder)],
    with: {
      options: {
        orderBy: [asc(productAddOnOptions.sortOrder)],
      },
    },
  });

  const activeOptions = new Map(
    groups.flatMap((group) =>
      group.options
        .filter((option) => option.active)
        .map((option) => [option.id, { group, option }] as const),
    ),
  );

  const seenSelections = new Set<string>();
  for (const selection of selections) {
    const key = `${selection.groupId}:${selection.optionId}`;
    if (seenSelections.has(key)) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Duplicate add-on selections are not allowed.",
      });
    }
    seenSelections.add(key);

    const match = activeOptions.get(selection.optionId);
    if (!match || match.group.id !== selection.groupId) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "One or more selected add-ons are unavailable or invalid.",
      });
    }
  }

  let additionalPrice = 0;
  const snapshots: Array<{
    groupId: number;
    optionId: number;
    groupName: string;
    optionName: string;
    optionPrice: number;
    sortOrder: number;
  }> = [];

  for (const group of groups) {
    const chosen = selections.filter(
      (selection) => selection.groupId === group.id,
    );
    const count = chosen.length;
    const effectiveMin = group.required
      ? Math.max(1, group.minSelections)
      : group.minSelections;

    if (count < effectiveMin) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `"${group.name}" requires at least ${effectiveMin} selection${effectiveMin === 1 ? "" : "s"}.`,
      });
    }
    if (count > group.maxSelections) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `"${group.name}" allows at most ${group.maxSelections} selection${group.maxSelections === 1 ? "" : "s"}.`,
      });
    }
    if (group.selectionType === "single" && count > 1) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `"${group.name}" allows only one selection.`,
      });
    }

    for (const selection of chosen) {
      const match = activeOptions.get(selection.optionId);
      if (!match) continue;
      const price = Number(match.option.additionalPrice);
      if (!Number.isFinite(price) || price < 0) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: `Invalid price configured for "${match.option.name}".`,
        });
      }
      additionalPrice += price;
      snapshots.push({
        groupId: group.id,
        optionId: match.option.id,
        groupName: group.name,
        optionName: match.option.name,
        optionPrice: price,
        sortOrder: group.sortOrder,
      });
    }
  }

  const baseUnitPrice = Number(product.salePrice ?? product.price);
  const configuredUnitPrice = baseUnitPrice + additionalPrice;

  return {
    baseUnitPrice,
    configuredUnitPrice,
    snapshots,
  };
}
