import { createContext } from "react";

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

export interface CartContextValue {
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

export const CartContext = createContext<CartContextValue | null>(null);
export const STORAGE_KEY = "crochic-cart-v1";
