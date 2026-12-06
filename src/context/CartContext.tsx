import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export interface CartItem {
  productId: number;
  name: string;
  slug: string;
  price: number;
  basePrice: number;
  selections: Array<{
    groupId: number;
    optionId: number;
    groupName: string;
    optionName: string;
    optionPrice: number;
  }>;
  configurationKey: string;
  image: string | null;
  quantity: number;
  stock: number;
}

interface CartContextValue {
  items: CartItem[];
  count: number;
  subtotal: number;
  isOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  addItem: (item: Omit<CartItem, "quantity">, quantity?: number) => void;
  updateQuantity: (configurationKey: string, quantity: number) => void;
  removeItem: (configurationKey: string) => void;
  clear: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);
const STORAGE_KEY = "crochic-cart-v1";

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() => {
    try {
      const stored = JSON.parse(
        localStorage.getItem(STORAGE_KEY) ?? "[]",
      ) as Partial<CartItem>[];
      return stored
        .filter((item): item is Partial<CartItem> & CartItem =>
          typeof item.productId === "number",
        )
        .map((item) => ({
          ...item,
          basePrice: item.basePrice ?? item.price ?? 0,
          selections: item.selections ?? [],
          configurationKey:
            item.configurationKey ??
            `legacy:${item.productId}:${item.slug ?? ""}`,
        }));
    } catch {
      return [];
    }
  });
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }, [items]);

  const addItem = useCallback(
    (item: Omit<CartItem, "quantity">, quantity = 1) => {
      setItems((prev) => {
        const existing = prev.find(
          (i) => i.configurationKey === item.configurationKey,
        );
        if (existing) {
          return prev.map((i) =>
            i.configurationKey === item.configurationKey
              ? { ...i, quantity: Math.min(i.quantity + quantity, i.stock) }
              : i,
          );
        }
        return [...prev, { ...item, quantity: Math.min(quantity, item.stock) }];
      });
      setIsOpen(true);
    },
    [],
  );

  const updateQuantity = useCallback((configurationKey: string, quantity: number) => {
    setItems((prev) =>
      quantity <= 0
        ? prev.filter((i) => i.configurationKey !== configurationKey)
        : prev.map((i) =>
            i.configurationKey === configurationKey
              ? { ...i, quantity: Math.min(quantity, i.stock) }
              : i,
          ),
    );
  }, []);

  const removeItem = useCallback((configurationKey: string) => {
    setItems((prev) =>
      prev.filter((i) => i.configurationKey !== configurationKey),
    );
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const value = useMemo<CartContextValue>(() => {
    const count = items.reduce((s, i) => s + i.quantity, 0);
    const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
    return {
      items,
      count,
      subtotal,
      isOpen,
      openCart: () => setIsOpen(true),
      closeCart: () => setIsOpen(false),
      addItem,
      updateQuantity,
      removeItem,
      clear,
    };
  }, [items, isOpen, addItem, updateQuantity, removeItem, clear]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
