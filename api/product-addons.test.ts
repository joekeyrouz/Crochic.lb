import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Product } from "@db/schema";

const { findGroups } = vi.hoisted(() => ({
  findGroups: vi.fn(),
}));

vi.mock("./queries/connection", () => ({
  getDb: () => ({
    query: {
      productAddOnGroups: {
        findMany: findGroups,
      },
    },
  }),
}));

import { validateAndPriceConfiguredProduct } from "./product-addons";

const product: Product = {
  id: 12,
  name: "Crochet holder",
  slug: "crochet-holder",
  sku: "CH-12",
  categoryId: 1,
  description: null,
  shortDescription: null,
  price: "8.00",
  salePrice: "7.50",
  stock: 5,
  materials: null,
  dimensions: null,
  careInstructions: null,
  featured: false,
  isNew: false,
  active: true,
  seoTitle: null,
  seoDescription: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
};

function option(
  id: number,
  groupId: number,
  additionalPrice: string,
  active = true,
) {
  return {
    id,
    groupId,
    catalogProductId: null,
    name: `Option ${id}`,
    description: null,
    image: null,
    additionalPrice,
    active,
    sortOrder: id,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  };
}

function group(
  options: ReturnType<typeof option>[],
  overrides: Partial<{
    id: number;
    selectionType: "single" | "multiple" | "inclusion";
    required: boolean;
    minSelections: number;
    maxSelections: number;
  }> = {},
) {
  const id = overrides.id ?? 7;
  return {
    id,
    productId: product.id,
    name: "Accessories",
    description: null,
    selectionType: overrides.selectionType ?? "multiple",
    required: overrides.required ?? false,
    minSelections: overrides.minSelections ?? 0,
    maxSelections: overrides.maxSelections ?? 3,
    sortOrder: 0,
    active: true,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    options,
  };
}

describe("configured product pricing and selection validation", () => {
  beforeEach(() => {
    findGroups.mockReset();
  });

  it("calculates configured unit price from database prices, not submitted prices", async () => {
    findGroups.mockResolvedValue([
      group([option(21, 7, "2.25"), option(22, 7, "3.00")]),
    ]);

    await expect(
      validateAndPriceConfiguredProduct(product, [
        { groupId: 7, optionId: 21 },
      ]),
    ).resolves.toMatchObject({
      baseUnitPrice: 7.5,
      configuredUnitPrice: 9.75,
      snapshots: [
        {
          groupId: 7,
          optionId: 21,
          groupName: "Accessories",
          optionName: "Option 21",
          optionPrice: 2.25,
        },
      ],
    });
  });

  it("requires a selection in required groups", async () => {
    findGroups.mockResolvedValue([
      group([option(21, 7, "2.00")], {
        selectionType: "single",
        required: true,
        maxSelections: 1,
      }),
    ]);

    await expect(
      validateAndPriceConfiguredProduct(product, []),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("rejects options from another group and disabled options", async () => {
    findGroups.mockResolvedValue([
      group([option(21, 7, "2.00"), option(22, 7, "4.00", false)]),
    ]);

    await expect(
      validateAndPriceConfiguredProduct(product, [
        { groupId: 99, optionId: 21 },
      ]),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    await expect(
      validateAndPriceConfiguredProduct(product, [
        { groupId: 7, optionId: 22 },
      ]),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("enforces maximum selection counts and rejects duplicate selections", async () => {
    findGroups.mockResolvedValue([
      group([option(21, 7, "2.00"), option(22, 7, "4.00")], {
        maxSelections: 1,
      }),
    ]);

    await expect(
      validateAndPriceConfiguredProduct(product, [
        { groupId: 7, optionId: 21 },
        { groupId: 7, optionId: 22 },
      ]),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    await expect(
      validateAndPriceConfiguredProduct(product, [
        { groupId: 7, optionId: 21 },
        { groupId: 7, optionId: 21 },
      ]),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("rejects invalid prices stored in the add-on catalog", async () => {
    findGroups.mockResolvedValue([group([option(21, 7, "-1.00")])]);

    await expect(
      validateAndPriceConfiguredProduct(product, [
        { groupId: 7, optionId: 21 },
      ]),
    ).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
  });
});
