import {
  mysqlTable,
  mysqlEnum,
  serial,
  bigint,
  varchar,
  text,
  int,
  decimal,
  boolean,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: serial("id").primaryKey(),
  unionId: varchar("unionId", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 255 }),
  email: varchar("email", { length: 320 }),
  avatar: text("avatar"),
  passwordHash: varchar("passwordHash", { length: 255 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  sessionVersion: int("sessionVersion", { unsigned: true }).default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt")
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
  lastSignInAt: timestamp("lastSignInAt").defaultNow().notNull(),
});

export const adminLoginAttempts = mysqlTable("admin_login_attempts", {
  email: varchar("email", { length: 320 }).primaryKey(),
  attempts: int("attempts").default(0).notNull(),
  windowStartedAt: timestamp("windowStartedAt").notNull(),
  lockedUntil: timestamp("lockedUntil"),
});

export const emailLoginCodes = mysqlTable(
  "email_login_codes",
  {
    email: varchar("email", { length: 320 }).primaryKey(),
    codeHash: varchar("codeHash", { length: 64 }).notNull(),
    expiresAt: timestamp("expiresAt").notNull(),
    attempts: int("attempts").default(0).notNull(),
    sends: int("sends").default(1).notNull(),
    windowStartedAt: timestamp("windowStartedAt").notNull(),
    sentAt: timestamp("sentAt").notNull(),
  },
  (t) => [index("email_login_codes_window_idx").on(t.windowStartedAt)],
);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/* ------------------------------- CroChic ------------------------------- */

export const categories = mysqlTable(
  "categories",
  {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 120 }).notNull(),
    slug: varchar("slug", { length: 140 }).notNull(),
    description: text("description"),
    image: varchar("image", { length: 500 }),
    active: boolean("active").default(true).notNull(),
    sortOrder: int("sortOrder").default(0).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("categories_slug_unique").on(t.slug)],
);

export const products = mysqlTable(
  "products",
  {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 200 }).notNull(),
    slug: varchar("slug", { length: 220 }).notNull(),
    sku: varchar("sku", { length: 60 }).notNull(),
    categoryId: bigint("categoryId", { mode: "number", unsigned: true })
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    description: text("description"),
    shortDescription: varchar("shortDescription", { length: 400 }),
    price: decimal("price", { precision: 10, scale: 2 }).notNull(),
    salePrice: decimal("salePrice", { precision: 10, scale: 2 }),
    stock: int("stock").default(0).notNull(),
    materials: varchar("materials", { length: 400 }),
    dimensions: varchar("dimensions", { length: 200 }),
    careInstructions: text("careInstructions"),
    featured: boolean("featured").default(false).notNull(),
    isNew: boolean("isNew").default(false).notNull(),
    active: boolean("active").default(true).notNull(),
    seoTitle: varchar("seoTitle", { length: 200 }),
    seoDescription: varchar("seoDescription", { length: 400 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("products_slug_unique").on(t.slug),
    index("products_category_idx").on(t.categoryId),
    index("products_active_idx").on(t.active),
  ],
);

export const productImages = mysqlTable(
  "product_images",
  {
    id: serial("id").primaryKey(),
    productId: bigint("productId", { mode: "number", unsigned: true })
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    url: varchar("url", { length: 500 }).notNull(),
    alt: varchar("alt", { length: 200 }),
    sortOrder: int("sortOrder").default(0).notNull(),
    isPrimary: boolean("isPrimary").default(false).notNull(),
  },
  (t) => [index("product_images_product_idx").on(t.productId)],
);

export const productAddOnGroups = mysqlTable(
  "product_add_on_groups",
  {
    id: serial("id").primaryKey(),
    productId: bigint("productId", { mode: "number", unsigned: true })
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 160 }).notNull(),
    description: text("description"),
    selectionType: mysqlEnum("selectionType", [
      "single",
      "multiple",
      "inclusion",
    ])
      .default("single")
      .notNull(),
    required: boolean("required").default(false).notNull(),
    minSelections: int("minSelections").default(0).notNull(),
    maxSelections: int("maxSelections").default(1).notNull(),
    sortOrder: int("sortOrder").default(0).notNull(),
    active: boolean("active").default(true).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt")
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("product_add_on_groups_product_idx").on(t.productId),
    index("product_add_on_groups_order_idx").on(t.sortOrder),
  ],
);

export const productAddOnOptions = mysqlTable(
  "product_add_on_options",
  {
    id: serial("id").primaryKey(),
    groupId: bigint("groupId", { mode: "number", unsigned: true })
      .notNull()
      .references(() => productAddOnGroups.id, { onDelete: "cascade" }),
    catalogProductId: bigint("catalogProductId", {
      mode: "number",
      unsigned: true,
    }).references(() => products.id, { onDelete: "set null" }),
    name: varchar("name", { length: 160 }).notNull(),
    description: text("description"),
    image: varchar("image", { length: 500 }),
    additionalPrice: decimal("additionalPrice", {
      precision: 10,
      scale: 2,
    })
      .default("0")
      .notNull(),
    active: boolean("active").default(true).notNull(),
    sortOrder: int("sortOrder").default(0).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt")
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("product_add_on_options_group_idx").on(t.groupId),
    index("product_add_on_options_catalog_idx").on(t.catalogProductId),
  ],
);

export const customers = mysqlTable(
  "customers",
  {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 160 }).notNull(),
    email: varchar("email", { length: 320 }).notNull(),
    phone: varchar("phone", { length: 60 }),
    address: varchar("address", { length: 300 }),
    city: varchar("city", { length: 120 }),
    country: varchar("country", { length: 120 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [index("customers_email_idx").on(t.email)],
);

export const customOrderRequests = mysqlTable(
  "custom_order_requests",
  {
    id: serial("id").primaryKey(),
    customerId: int("customerId").notNull(),
    description: text("description").notNull(),
    preferredColor: varchar("preferredColor", { length: 120 }),
    preferredSize: varchar("preferredSize", { length: 120 }),
    quantity: int("quantity").default(1).notNull(),
    photoKey: varchar("photoKey", { length: 500 }).notNull(),
    status: mysqlEnum("status", [
      "pending",
      "reviewing",
      "quoted",
      "accepted",
      "rejected",
      "completed",
      "ordered",
    ])
      .default("pending")
      .notNull(),
    quotedPrice: decimal("quotedPrice", { precision: 10, scale: 2 }),
    estimatedDays: int("estimatedDays"),
    orderId: bigint("orderId", { mode: "number", unsigned: true }).references(
      () => orders.id,
      { onDelete: "set null" },
    ),
    adminNotes: text("adminNotes"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt")
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("custom_order_requests_customer_idx").on(t.customerId),
    index("custom_order_requests_status_idx").on(t.status),
    index("custom_order_requests_created_idx").on(t.createdAt),
  ],
);

export const orders = mysqlTable(
  "orders",
  {
    id: serial("id").primaryKey(),
    orderNumber: varchar("orderNumber", { length: 40 }).notNull(),
    customerId: bigint("customerId", { mode: "number", unsigned: true })
      .notNull()
      .references(() => customers.id),
    status: mysqlEnum("status", [
      "pending",
      "confirmed",
      "preparing",
      "ready",
      "shipped",
      "delivered",
      "cancelled",
    ])
      .default("pending")
      .notNull(),
    subtotal: decimal("subtotal", { precision: 10, scale: 2 }).notNull(),
    deliveryFee: decimal("deliveryFee", { precision: 10, scale: 2 })
      .default("0")
      .notNull(),
    total: decimal("total", { precision: 10, scale: 2 }).notNull(),
    paymentMethod: varchar("paymentMethod", { length: 40 })
      .default("cod")
      .notNull(),
    notes: text("notes"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("orders_number_unique").on(t.orderNumber),
    index("orders_customer_idx").on(t.customerId),
    index("orders_status_idx").on(t.status),
  ],
);

export const orderItems = mysqlTable(
  "order_items",
  {
    id: serial("id").primaryKey(),
    orderId: bigint("orderId", { mode: "number", unsigned: true })
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: bigint("productId", {
      mode: "number",
      unsigned: true,
    }).references(() => products.id),
    customOrderRequestId: bigint("customOrderRequestId", {
      mode: "number",
      unsigned: true,
    }).references(() => customOrderRequests.id, { onDelete: "set null" }),
    productName: varchar("productName", { length: 200 }).notNull(),
    baseUnitPrice: decimal("baseUnitPrice", {
      precision: 10,
      scale: 2,
    }).default("0").notNull(),
    unitPrice: decimal("unitPrice", { precision: 10, scale: 2 }).notNull(),
    quantity: int("quantity").notNull(),
    lineTotal: decimal("lineTotal", { precision: 10, scale: 2 }).notNull(),
  },
  (t) => [index("order_items_order_idx").on(t.orderId)],
);

export const orderItemAddOnSelections = mysqlTable(
  "order_item_add_on_selections",
  {
    id: serial("id").primaryKey(),
    orderItemId: bigint("orderItemId", {
      mode: "number",
      unsigned: true,
    })
      .notNull()
      .references(() => orderItems.id, { onDelete: "cascade" }),
    groupId: bigint("groupId", { mode: "number", unsigned: true }),
    optionId: bigint("optionId", { mode: "number", unsigned: true }),
    groupName: varchar("groupName", { length: 160 }).notNull(),
    optionName: varchar("optionName", { length: 160 }).notNull(),
    optionPrice: decimal("optionPrice", { precision: 10, scale: 2 })
      .default("0")
      .notNull(),
    sortOrder: int("sortOrder").default(0).notNull(),
  },
  (t) => [index("order_item_add_on_selections_item_idx").on(t.orderItemId)],
);

export const orderStatusHistory = mysqlTable(
  "order_status_history",
  {
    id: serial("id").primaryKey(),
    orderId: bigint("orderId", { mode: "number", unsigned: true })
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 40 }).notNull(),
    note: varchar("note", { length: 300 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [index("order_status_history_order_idx").on(t.orderId)],
);

export const siteSettings = mysqlTable("site_settings", {
  id: serial("id").primaryKey(),
  key: varchar("key", { length: 100 }).notNull().unique(),
  value: text("value"),
});

export const newsletterSubscribers = mysqlTable(
  "newsletter_subscribers",
  {
    id: serial("id").primaryKey(),
    email: varchar("email", { length: 320 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("newsletter_email_unique").on(t.email)],
);

export const reviews = mysqlTable(
  "reviews",
  {
    id: serial("id").primaryKey(),

    // Nullable so existing reviews remain valid.
    orderItemId: bigint("orderItemId", {
      mode: "number",
      unsigned: true,
    }).references(() => orderItems.id, { onDelete: "set null" }),

    customerId: bigint("customerId", {
      mode: "number",
      unsigned: true,
    }).references(() => customers.id, { onDelete: "set null" }),

    customerName: varchar("customerName", { length: 120 }).notNull(),
    review: text("review").notNull(),
    rating: int("rating").default(5).notNull(),

    // New reviews must wait for admin approval.
    approved: boolean("approved").default(false).notNull(),

    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("reviews_order_item_unique").on(t.orderItemId),
    index("reviews_customer_idx").on(t.customerId),
  ],
);

export const adminNotifications = mysqlTable(
  "admin_notifications",
  {
    id: serial("id").primaryKey(),
    title: varchar("title", { length: 200 }).notNull(),
    message: text("message").notNull(),
    type: varchar("type", { length: 50 }).default("new_order").notNull(),
    orderId: bigint("orderId", {
      mode: "number",
      unsigned: true,
    }).references(() => orders.id, { onDelete: "cascade" }),
    isRead: boolean("isRead").default(false).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    index("admin_notifications_read_idx").on(t.isRead),
    index("admin_notifications_created_idx").on(t.createdAt),
  ],
);

export const photoLibrary = mysqlTable("photo_library", {
  id: serial("id").primaryKey(),
  url: varchar("url", { length: 500 }).notNull(),
  storageKey: varchar("storageKey", { length: 500 }).notNull().unique(),
  fileName: varchar("fileName", { length: 255 }).notNull(),
  alt: varchar("alt", { length: 200 }),
  mimeType: varchar("mimeType", { length: 100 }).notNull(),
  fileSize: int("fileSize").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt")
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const customGalleryImages = mysqlTable(
    "custom_gallery_images",
    {
      id: serial("id").primaryKey(),
      title: varchar("title", { length: 200 }).notNull(),
      description: text("description"),
      imageKey: varchar("imageKey", { length: 500 }).notNull().unique(),
      isPublished: boolean("isPublished").default(false).notNull(),
      sortOrder: int("sortOrder").default(0).notNull(),
      createdAt: timestamp("createdAt").defaultNow().notNull(),
      updatedAt: timestamp("updatedAt")
        .defaultNow()
        .notNull()
        .$onUpdate(() => new Date()),
    },
);

export const adminPushSubscriptions = mysqlTable(
  "admin_push_subscriptions",
  {
    id: serial("id").primaryKey(),
    endpoint: varchar("endpoint", { length: 700 }).notNull(),
    p256dh: varchar("p256dh", { length: 255 }).notNull(),
    auth: varchar("auth", { length: 255 }).notNull(),
    deviceName: varchar("deviceName", { length: 150 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("admin_push_endpoint_unique").on(t.endpoint),
    index("admin_push_created_idx").on(t.createdAt),
  ],
);

export type CustomOrderRequest = typeof customOrderRequests.$inferSelect;
export type InsertCustomOrderRequest = typeof customOrderRequests.$inferInsert;

export type AdminPushSubscription = typeof adminPushSubscriptions.$inferSelect;

export type PhotoLibraryImage = typeof photoLibrary.$inferSelect;
export type InsertPhotoLibraryImage = typeof photoLibrary.$inferInsert;

export type Category = typeof categories.$inferSelect;
export type Product = typeof products.$inferSelect;
export type ProductImage = typeof productImages.$inferSelect;
export type Customer = typeof customers.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
export type AdminNotification = typeof adminNotifications.$inferSelect;
export type Review = typeof reviews.$inferSelect;
