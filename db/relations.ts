import { relations } from "drizzle-orm";
import {
  categories,
  customers,
  orderItemAddOnSelections,
  orderItems,
  orderStatusHistory,
  orders,
  productImages,
  productAddOnGroups,
  productAddOnOptions,
  products,
} from "./schema";

export const categoriesRelations = relations(categories, ({ many }) => ({
  products: many(products),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(categories, {
    fields: [products.categoryId],
    references: [categories.id],
  }),
  images: many(productImages),
  addOnGroups: many(productAddOnGroups),
}));

export const productAddOnGroupsRelations = relations(
  productAddOnGroups,
  ({ one, many }) => ({
    product: one(products, {
      fields: [productAddOnGroups.productId],
      references: [products.id],
    }),
    options: many(productAddOnOptions),
  }),
);

export const productAddOnOptionsRelations = relations(
  productAddOnOptions,
  ({ one }) => ({
    group: one(productAddOnGroups, {
      fields: [productAddOnOptions.groupId],
      references: [productAddOnGroups.id],
    }),
  }),
);

export const productImagesRelations = relations(productImages, ({ one }) => ({
  product: one(products, {
    fields: [productImages.productId],
    references: [products.id],
  }),
}));

export const customersRelations = relations(customers, ({ many }) => ({
  orders: many(orders),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(customers, {
    fields: [orders.customerId],
    references: [customers.id],
  }),
  items: many(orderItems),
  statusHistory: many(orderStatusHistory),
}));

export const orderItemsRelations = relations(orderItems, ({ one, many }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  addOnSelections: many(orderItemAddOnSelections),
}));

export const orderItemAddOnSelectionsRelations = relations(
  orderItemAddOnSelections,
  ({ one }) => ({
    orderItem: one(orderItems, {
      fields: [orderItemAddOnSelections.orderItemId],
      references: [orderItems.id],
    }),
  }),
);

export const orderStatusHistoryRelations = relations(
  orderStatusHistory,
  ({ one }) => ({
    order: one(orders, {
      fields: [orderStatusHistory.orderId],
      references: [orders.id],
    }),
  }),
);
