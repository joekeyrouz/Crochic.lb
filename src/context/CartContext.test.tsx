// @vitest-environment jsdom

import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { CartProvider } from "./CartContext";
import { useCart } from "./useCart";
import type { CartItem } from "./cart-context";

const wrapper = ({ children }: { children: ReactNode }) => (
  <CartProvider>{children}</CartProvider>
);
const storage = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, value),
  removeItem: (key: string) => storage.delete(key),
  clear: () => storage.clear(),
};

function item(configurationKey: string, price: number): Omit<CartItem, "quantity"> {
  const optionId = configurationKey.endsWith("rose") ? 2 : 1;
  return {
    productId: 7,
    name: "Test product",
    slug: "test-product",
    price,
    basePrice: 10,
    selections: [
      {
        groupId: 1,
        optionId,
        groupName: "Finish",
        optionName: optionId === 2 ? "Rose" : "Pearl",
        optionPrice: price - 10,
      },
    ],
    configurationKey,
    image: null,
    stock: 3,
  };
}

describe("cart persistence and configured line items", () => {
  beforeEach(() => {
    storage.clear();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: localStorageMock,
    });
  });

  it("merges identical configurations but keeps different add-ons separate", () => {
    const { result } = renderHook(() => useCart(), { wrapper });

    act(() => {
      result.current.addItem(item("product-7-pearl", 12), 2);
      result.current.addItem(item("product-7-pearl", 12));
      result.current.addItem(item("product-7-rose", 15));
    });

    expect(result.current.items).toHaveLength(2);
    expect(result.current.items.map((entry) => entry.quantity)).toEqual([3, 1]);
    expect(result.current.count).toBe(4);
    expect(result.current.subtotal).toBe(51);
    expect(result.current.items.map((entry) => entry.selections[0].optionName))
      .toEqual(["Pearl", "Rose"]);
  });

  it("caps quantities at stock, persists selections, and supports removal", () => {
    const first = renderHook(() => useCart(), { wrapper });
    act(() => {
      first.result.current.addItem(item("product-7-pearl", 12), 2);
      first.result.current.addItem(item("product-7-rose", 15));
      first.result.current.updateQuantity("product-7-pearl", 20);
    });

    expect(first.result.current.items[0].quantity).toBe(3);
    expect(JSON.parse(localStorage.getItem("crochic-cart-v1") ?? "[]")).toEqual(
      first.result.current.items,
    );
    const savedItems = first.result.current.items;

    first.unmount();
    const restored = renderHook(() => useCart(), { wrapper });
    expect(restored.result.current.items).toEqual(savedItems);

    act(() => restored.result.current.removeItem("product-7-pearl"));
    expect(restored.result.current.items.map((entry) => entry.configurationKey))
      .toEqual(["product-7-rose"]);
    expect(restored.result.current.subtotal).toBe(15);

    act(() => restored.result.current.clear());
    expect(restored.result.current.items).toEqual([]);
    expect(restored.result.current.subtotal).toBe(0);
  });
});
