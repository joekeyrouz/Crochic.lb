import { z } from "zod";
import { and, asc, desc, eq, gte, sql, like, or } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { createRouter, adminQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { sendOrderStatusEmail } from "./order-email";
import {
  categories,
  customers,
  customGalleryImages,
  adminNotifications,
  adminPushSubscriptions,
  orderItems,
  orderStatusHistory,
  orders,
  orderItemAddOnSelections,
  productAddOnGroups,
  productAddOnOptions,
  photoLibrary,
  productImages,
  products,
  reviews,
  siteSettings,
  customOrderRequests,
} from "@db/schema";
import {
  deleteImage,
  getPrivateImage,
  getPrivateImageUrl,
  uploadPrivateImage,
} from "./lib/r2";
import { env } from "./lib/env";

const slugify = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "") || "item";

async function uniqueSlug(
  name: string,
  isTaken: (slug: string) => Promise<boolean>,
) {
  const base = slugify(name);
  let slug = base;
  let suffix = 2;
  while (await isTaken(slug)) {
    slug = `${base}-${suffix++}`;
  }
  return slug;
}

const productInput = z.object({
  name: z.string().min(2),
  sku: z.string().min(1),
  categoryId: z.number(),
  description: z.string().optional(),
  shortDescription: z.string().optional(),
  price: z.number().positive(),
  salePrice: z.number().positive().nullable().optional(),
  stock: z.number().int().min(0),
  materials: z.string().optional(),
  dimensions: z.string().optional(),
  careInstructions: z.string().optional(),
  featured: z.boolean().default(false),
  isNew: z.boolean().default(false),
  active: z.boolean().default(true),
  seoTitle: z.string().optional(),
  seoDescription: z.string().optional(),
  images: z.array(z.string().trim().min(1).max(500)).optional(),
});

export const adminRouter = createRouter({
  customGalleryImages: adminQuery.query(async () => {
    const images = await getDb().query.customGalleryImages.findMany({
      orderBy: [
        asc(customGalleryImages.sortOrder),
        desc(customGalleryImages.createdAt),
      ],
    });

    return Promise.all(
      images.map(async (image) => ({
        ...image,
        imageUrl: `/api/admin/custom-gallery-images/${image.id}`,
      })),
    );
  }),

  createCustomGalleryImage: adminQuery
    .input(
      z.object({
        title: z.string().trim().min(1).max(200),
        description: z.string().trim().max(5000).nullable(),
        imageKey: z
          .string()
          .regex(
            /^custom-gallery\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|gif)$/,
            "Invalid gallery image.",
          ),
      }),
    )
    .mutation(async ({ input }) => {
      const db = getDb();
      try {
        const [created] = await db
          .insert(customGalleryImages)
          .values({
            title: input.title,
            description: input.description || null,
            imageKey: input.imageKey,
          })
          .$returningId();

        return { id: created.id };
      } catch (error) {
        try {
          const existingImage =
            await db.query.customGalleryImages.findFirst({
              where: eq(customGalleryImages.imageKey, input.imageKey),
              columns: { id: true },
            });
          if (!existingImage) await deleteImage(input.imageKey);
        } catch (cleanupError) {
          console.error(
            "Custom gallery image cleanup failed after database error:",
            cleanupError,
          );
        }
        throw error;
      }
    }),

  updateCustomGalleryImage: adminQuery
    .input(
      z.object({
        id: z.number().int().positive(),
        title: z.string().trim().min(1).max(200),
        description: z.string().trim().max(5000).nullable(),
      }),
    )
    .mutation(async ({ input }) => {
      const db = getDb();
      const [result] = await db
        .update(customGalleryImages)
        .set({
          title: input.title,
          description: input.description || null,
        })
        .where(eq(customGalleryImages.id, input.id));

      if (result.affectedRows !== 1) {
        const existing = await db.query.customGalleryImages.findFirst({
          where: eq(customGalleryImages.id, input.id),
          columns: { id: true },
        });
        if (existing) return { success: true };
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Gallery image not found.",
        });
      }

      return { success: true };
    }),

  setCustomGalleryImagePublished: adminQuery
    .input(
      z.object({
        id: z.number().int().positive(),
        isPublished: z.boolean(),
      }),
    )
    .mutation(async ({ input }) => {
      const db = getDb();
      const [result] = await db
        .update(customGalleryImages)
        .set({ isPublished: input.isPublished })
        .where(eq(customGalleryImages.id, input.id));

      if (result.affectedRows !== 1) {
        const existing = await db.query.customGalleryImages.findFirst({
          where: eq(customGalleryImages.id, input.id),
          columns: { id: true },
        });
        if (existing) return { success: true };
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Gallery image not found.",
        });
      }

      return { success: true };
    }),

  deleteCustomGalleryImage: adminQuery
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const db = getDb();
      const image = await db.query.customGalleryImages.findFirst({
        where: eq(customGalleryImages.id, input.id),
      });

      if (!image) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Gallery image not found.",
        });
      }

      const references = await db.query.customGalleryImages.findMany({
        where: eq(customGalleryImages.imageKey, image.imageKey),
        columns: { id: true },
      });
      if (references.some((reference) => reference.id !== image.id)) {
        const [result] = await db
          .delete(customGalleryImages)
          .where(
            and(
              eq(customGalleryImages.id, image.id),
              eq(customGalleryImages.imageKey, image.imageKey),
            ),
          );
        if (result.affectedRows !== 1) {
          throw new TRPCError({
            code: "CONFLICT",
            message:
              "Gallery image could not be safely deleted. Refresh and try again.",
          });
        }
        return { success: true };
      }

      let storedImage: Awaited<ReturnType<typeof getPrivateImage>>;
      try {
        storedImage = await getPrivateImage(image.imageKey);
        await deleteImage(image.imageKey);
      } catch (error) {
        console.error("Custom gallery R2 image deletion failed:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message:
            "The gallery entry was not deleted because its stored image could not be removed.",
          cause: error,
        });
      }

      try {
        const [result] = await db
          .delete(customGalleryImages)
          .where(
            and(
              eq(customGalleryImages.id, image.id),
              eq(customGalleryImages.imageKey, image.imageKey),
            ),
          );
        if (result.affectedRows !== 1) {
          throw new TRPCError({
            code: "CONFLICT",
            message:
              "Gallery image could not be safely deleted. Refresh and try again.",
          });
        }
      } catch (error) {
        let imageRestored = false;
        try {
          const remainingReferences =
            await db.query.customGalleryImages.findMany({
              where: eq(customGalleryImages.imageKey, image.imageKey),
              columns: { id: true },
            });
          if (remainingReferences.length > 0) {
            await uploadPrivateImage(
              Buffer.from(storedImage.body),
              image.imageKey,
              storedImage.contentType || "application/octet-stream",
            );
            imageRestored = true;
          }
        } catch (restoreError) {
          console.error(
            "Custom gallery R2 image restoration failed after database error:",
            restoreError,
          );
        }
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: imageRestored
            ? "The gallery entry was not deleted. Its stored image has been restored; please try again."
            : "The gallery entry could not be deleted safely. Contact support to verify the stored image.",
          cause: error,
        });
      }

      return { success: true };
    }),

  /* -------------------------- custom requests -------------------------- */
  customRequests: adminQuery.query(async () => {
    const requests = await getDb().query.customOrderRequests.findMany({
      orderBy: desc(customOrderRequests.createdAt),
    });

    return Promise.all(
      requests.map(async (request) => {
        const customer = await getDb().query.customers.findFirst({
          where: eq(customers.id, request.customerId),
        });

        return {
          ...request,
          customer,
          photoUrl: await getPrivateImageUrl(request.photoKey),
        };
      }),
    );
  }),

  reviewCustomRequest: adminQuery
    .input(
      z.object({
        id: z.number().int().positive(),
        status: z.enum(["accepted", "rejected"]),
        quotedPrice: z.number().positive().optional(),
        estimatedDays: z
          .number()
          .int()
          .positive()
          .max(365)
          .nullable()
          .optional(),
        adminNotes: z.string().max(5000).nullable().optional(),
      }),
    )
    .mutation(async ({ input }) => {
      if (input.status === "accepted" && input.quotedPrice === undefined) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Enter a price before accepting the request.",
        });
      }

      const db = getDb();

      const existing = await db.query.customOrderRequests.findFirst({
        where: eq(customOrderRequests.id, input.id),
        columns: { id: true, status: true },
      });

      if (!existing) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Custom request not found.",
        });
      }

      if (existing.status !== "pending") {
        throw new TRPCError({
          code: "CONFLICT",
          message: "This request has already been reviewed.",
        });
      }

      await db
        .update(customOrderRequests)
        .set({
          status: input.status,
          quotedPrice:
            input.status === "accepted" ? String(input.quotedPrice) : null,
          estimatedDays: input.estimatedDays ?? null,
          adminNotes: input.adminNotes ?? null,
        })
        .where(eq(customOrderRequests.id, input.id));

      return { success: true };
    }),
  getPushPublicKey: adminQuery.query(() => {
    return env.vapidPublicKey;
  }),
  registerPushSubscription: adminQuery
    .input(
      z.object({
        endpoint: z.string().url().max(700),
        keys: z.object({
          p256dh: z.string().min(1).max(255),
          auth: z.string().min(1).max(255),
        }),
        deviceName: z.string().max(150).optional(),
      }),
    )
    .mutation(async ({ input }) => {
      await getDb()
        .insert(adminPushSubscriptions)
        .values({
          endpoint: input.endpoint,
          p256dh: input.keys.p256dh,
          auth: input.keys.auth,
          deviceName: input.deviceName ?? null,
        })
        .onDuplicateKeyUpdate({
          set: {
            p256dh: input.keys.p256dh,
            auth: input.keys.auth,
            deviceName: input.deviceName ?? null,
          },
        });

      return { success: true };
    }),

  removePushSubscription: adminQuery
    .input(z.object({ endpoint: z.string().url().max(700) }))
    .mutation(async ({ input }) => {
      await getDb()
        .delete(adminPushSubscriptions)
        .where(eq(adminPushSubscriptions.endpoint, input.endpoint));

      return { success: true };
    }),
  /* ---------------------------- photo library ---------------------------- */
  photoLibrary: adminQuery.query(async () => {
    return getDb().query.photoLibrary.findMany({
      orderBy: desc(photoLibrary.createdAt),
    });
  }),
  /* ------------------------------ dashboard ------------------------------ */
  notifications: adminQuery.query(async () => {
    return getDb().query.adminNotifications.findMany({
      orderBy: desc(adminNotifications.createdAt),
      limit: 20,
    });
  }),

  unreadNotificationCount: adminQuery.query(async () => {
    const [result] = await getDb()
      .select({
        count: sql<number>`COUNT(*)`,
      })
      .from(adminNotifications)
      .where(eq(adminNotifications.isRead, false));

    return result.count;
  }),

  markNotificationRead: adminQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await getDb()
        .update(adminNotifications)
        .set({ isRead: true })
        .where(eq(adminNotifications.id, input.id));

      return { success: true };
    }),

  stats: adminQuery.query(async () => {
    const db = getDb();
    const [sales] = await db
      .select({
        total: sql<string>`COALESCE(SUM(CASE WHEN ${orders.status} <> 'cancelled' THEN ${orders.total} ELSE 0 END), 0)`,
        count: sql<number>`COUNT(*)`,
      })
      .from(orders);
    const [productCount] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(products);
    const [customerCount] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(customers);
    const lowStock = await db.query.products.findMany({
      where: sql`${products.stock} <= 5`,
      orderBy: asc(products.stock),
      limit: 8,
      with: { images: true },
    });
    const recentOrders = await db.query.orders.findMany({
      orderBy: desc(orders.createdAt),
      limit: 8,
      with: { customer: true, items: true },
    });
    const topProducts = await db
      .select({
        name: orderItems.productName,
        qty: sql<number>`SUM(${orderItems.quantity})`,
        revenue: sql<string>`SUM(${orderItems.lineTotal})`,
      })
      .from(orderItems)
      .groupBy(orderItems.productName)
      .orderBy(desc(sql`SUM(${orderItems.quantity})`))
      .limit(5);
    return {
      totalSales: sales.total,
      orderCount: sales.count,
      productCount: productCount.count,
      customerCount: customerCount.count,
      lowStock,
      recentOrders,
      topProducts,
    };
  }),

  /* ------------------------------ categories ----------------------------- */
  categories: adminQuery.query(async () =>
    getDb().query.categories.findMany({ orderBy: asc(categories.sortOrder) }),
  ),

  saveCategory: adminQuery
    .input(
      z.object({
        id: z.number().optional(),
        name: z.string().trim().min(2).max(120),
        description: z.string().optional(),
        image: z.string().max(500).optional(),
        active: z.boolean().default(true),
        sortOrder: z.number().int().default(0),
      }),
    )
    .mutation(async ({ input }) => {
      const db = getDb();
      const slug = await uniqueSlug(input.name, async (candidate) => {
        const existing = await db.query.categories.findFirst({
          where: input.id
            ? and(
                eq(categories.slug, candidate),
                sql`${categories.id} <> ${input.id}`,
              )
            : eq(categories.slug, candidate),
          columns: { id: true },
        });
        return Boolean(existing);
      });
      if (input.id) {
        await db
          .update(categories)
          .set({ ...input, slug, updatedAt: new Date() })
          .where(eq(categories.id, input.id));
        return { success: true, id: input.id };
      }
      const [row] = await db
        .insert(categories)
        .values({ ...input, slug })
        .$returningId();
      return { success: true, id: row.id };
    }),

  deleteCategory: adminQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = getDb();
      const category = await db.query.categories.findFirst({
        where: eq(categories.id, input.id),
        columns: { id: true },
      });
      if (!category) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Collection not found.",
        });
      }
      const linkedProducts = await db.query.products.findMany({
        where: eq(products.categoryId, input.id),
        columns: { id: true },
      });
      if (linkedProducts.length > 0) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `This collection still contains ${linkedProducts.length} product(s). Move or delete them before deleting the collection.`,
        });
      }
      await db.delete(categories).where(eq(categories.id, input.id));
      return { success: true };
    }),

  /* ------------------------------- products ------------------------------ */
  products: adminQuery
    .input(z.object({ search: z.string().optional() }))
    .query(async ({ input }) => {
      const db = getDb();
      const where = input.search
        ? or(
            like(products.name, `%${input.search}%`),
            like(products.sku, `%${input.search}%`),
          )
        : undefined;
      return db.query.products.findMany({
        where,
        orderBy: desc(products.createdAt),
        with: {
          images: { orderBy: asc(productImages.sortOrder) },
          category: true,
        },
      });
    }),

  product: adminQuery
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const p = await getDb().query.products.findFirst({
        where: eq(products.id, input.id),
        with: { images: { orderBy: asc(productImages.sortOrder) } },
      });
      if (!p) throw new TRPCError({ code: "NOT_FOUND" });
      return p;
    }),

  productAddOns: adminQuery
    .input(z.object({ productId: z.number().int().positive() }))
    .query(async ({ input }) => {
      const db = getDb();
      const product = await db.query.products.findFirst({
        where: eq(products.id, input.productId),
        columns: { id: true },
      });
      if (!product) throw new TRPCError({ code: "NOT_FOUND", message: "Product not found." });
      return db.query.productAddOnGroups.findMany({
        where: eq(productAddOnGroups.productId, input.productId),
        orderBy: asc(productAddOnGroups.sortOrder),
        with: {
          options: { orderBy: asc(productAddOnOptions.sortOrder) },
        },
      });
    }),

  createProductAddOnGroup: adminQuery
    .input(z.object({
      productId: z.number().int().positive(),
      name: z.string().trim().min(1).max(160),
      description: z.string().trim().max(2000).optional(),
      selectionType: z.enum(["single", "multiple", "inclusion"]),
      required: z.boolean(),
      minSelections: z.number().int().min(0).max(100),
      maxSelections: z.number().int().min(1).max(100),
      sortOrder: z.number().int().min(0).default(0),
      active: z.boolean().default(true),
    }))
    .mutation(async ({ input }) => {
      if (input.selectionType === "single" && input.maxSelections !== 1) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Single-selection groups can have only one maximum selection." });
      }
      if (input.maxSelections < input.minSelections) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Maximum selections cannot be lower than minimum selections." });
      }
      if (input.required && input.selectionType === "single") {
        // Kept as a configuration rule; options are validated independently.
      }
      const db = getDb();
      const [row] = await db.insert(productAddOnGroups).values({
        ...input,
        description: input.description || null,
      }).$returningId();
      return { id: row.id };
    }),

  updateProductAddOnGroup: adminQuery
    .input(z.object({
      id: z.number().int().positive(),
      name: z.string().trim().min(1).max(160),
      description: z.string().trim().max(2000).nullable(),
      selectionType: z.enum(["single", "multiple", "inclusion"]),
      required: z.boolean(),
      minSelections: z.number().int().min(0).max(100),
      maxSelections: z.number().int().min(1).max(100),
      sortOrder: z.number().int().min(0),
      active: z.boolean(),
    }))
    .mutation(async ({ input }) => {
      if (input.selectionType === "single" && input.maxSelections !== 1) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Single-selection groups can have only one maximum selection." });
      }
      if (input.maxSelections < input.minSelections) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Maximum selections cannot be lower than minimum selections." });
      }
      const db = getDb();
      if (input.required && input.selectionType === "single") {
        const activeOptions = await db.query.productAddOnOptions.findMany({
          where: and(
            eq(productAddOnOptions.groupId, input.id),
            eq(productAddOnOptions.active, true),
          ),
          columns: { id: true },
          limit: 1,
        });
        if (activeOptions.length === 0) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "A required single-selection group must have at least one active option.",
          });
        }
      }
      const { id, ...values } = input;
      const [result] = await db.update(productAddOnGroups).set(values).where(eq(productAddOnGroups.id, id));
      if (result.affectedRows !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "Add-on group not found." });
      return { success: true };
    }),

  deleteProductAddOnGroup: adminQuery
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const [result] = await getDb().delete(productAddOnGroups).where(eq(productAddOnGroups.id, input.id));
      if (result.affectedRows !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "Add-on group not found." });
      return { success: true };
    }),

  reorderProductAddOnGroups: adminQuery
    .input(z.object({ productId: z.number().int().positive(), ids: z.array(z.number().int().positive()) }))
    .mutation(async ({ input }) => {
      const db = getDb();
      await db.transaction(async (tx) => {
        for (let i = 0; i < input.ids.length; i++) {
          await tx.update(productAddOnGroups)
            .set({ sortOrder: i })
            .where(and(eq(productAddOnGroups.id, input.ids[i]), eq(productAddOnGroups.productId, input.productId)));
        }
      });
      return { success: true };
    }),

  createProductAddOnOption: adminQuery
    .input(z.object({
      groupId: z.number().int().positive(),
      name: z.string().trim().min(1).max(160),
      description: z.string().trim().max(2000).optional(),
      image: z.string().trim().max(500).optional(),
      additionalPrice: z.number().min(0).max(100000),
      catalogProductId: z.number().int().positive().nullable().optional(),
      active: z.boolean().default(true),
      sortOrder: z.number().int().min(0).default(0),
    }))
    .mutation(async ({ input }) => {
      const [row] = await getDb().insert(productAddOnOptions).values({
        ...input,
        description: input.description || null,
        image: input.image || null,
        additionalPrice: input.additionalPrice.toFixed(2),
      }).$returningId();
      return { id: row.id };
    }),

  updateProductAddOnOption: adminQuery
    .input(z.object({
      id: z.number().int().positive(),
      name: z.string().trim().min(1).max(160),
      description: z.string().trim().max(2000).nullable(),
      image: z.string().trim().max(500).nullable(),
      additionalPrice: z.number().min(0).max(100000),
      catalogProductId: z.number().int().positive().nullable(),
      active: z.boolean(),
      sortOrder: z.number().int().min(0),
    }))
    .mutation(async ({ input }) => {
      const db = getDb();
      if (!input.active) {
        const current = await db.query.productAddOnOptions.findFirst({
          where: eq(productAddOnOptions.id, input.id),
          with: { group: true },
        });
        if (
          current?.group.required &&
          current.group.selectionType === "single"
        ) {
          const remaining = await db.query.productAddOnOptions.findMany({
            where: and(
              eq(productAddOnOptions.groupId, current.groupId),
              eq(productAddOnOptions.active, true),
              sql`${productAddOnOptions.id} <> ${input.id}`,
            ),
            columns: { id: true },
            limit: 1,
          });
          if (remaining.length === 0) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "A required single-selection group must keep at least one active option.",
            });
          }
        }
      }
      const { id, ...values } = input;
      const [result] = await db.update(productAddOnOptions).set({
        ...values,
        additionalPrice: values.additionalPrice.toFixed(2),
      }).where(eq(productAddOnOptions.id, id));
      if (result.affectedRows !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "Add-on option not found." });
      return { success: true };
    }),

  deleteProductAddOnOption: adminQuery
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const db = getDb();
      const current = await db.query.productAddOnOptions.findFirst({
        where: eq(productAddOnOptions.id, input.id),
        with: { group: true },
      });
      if (!current) throw new TRPCError({ code: "NOT_FOUND", message: "Add-on option not found." });
      if (current.active && current.group.required && current.group.selectionType === "single") {
        const remaining = await db.query.productAddOnOptions.findMany({
          where: and(
            eq(productAddOnOptions.groupId, current.groupId),
            eq(productAddOnOptions.active, true),
            sql`${productAddOnOptions.id} <> ${input.id}`,
          ),
          columns: { id: true },
          limit: 1,
        });
        if (remaining.length === 0) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "A required single-selection group must keep at least one active option.",
          });
        }
      }
      const [result] = await db.delete(productAddOnOptions).where(eq(productAddOnOptions.id, input.id));
      if (result.affectedRows !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "Add-on option not found." });
      return { success: true };
    }),

  reorderProductAddOnOptions: adminQuery
    .input(z.object({ groupId: z.number().int().positive(), ids: z.array(z.number().int().positive()) }))
    .mutation(async ({ input }) => {
      const db = getDb();
      await db.transaction(async (tx) => {
        for (let i = 0; i < input.ids.length; i++) {
          await tx.update(productAddOnOptions)
            .set({ sortOrder: i })
            .where(and(eq(productAddOnOptions.id, input.ids[i]), eq(productAddOnOptions.groupId, input.groupId)));
        }
      });
      return { success: true };
    }),

  saveProduct: adminQuery.input(productInput).mutation(async ({ input }) => {
    const db = getDb();
    const { images = [], ...data } = input;
    const slug = await uniqueSlug(data.name, async (candidate) => {
      const existing = await db.query.products.findFirst({
        where: eq(products.slug, candidate),
        columns: { id: true },
      });
      return Boolean(existing);
    });
    const values = {
      ...data,
      slug,
      price: data.price.toFixed(2),
      salePrice: data.salePrice != null ? data.salePrice.toFixed(2) : null,
      updatedAt: new Date(),
    };
    return db.transaction(async (tx) => {
      const [row] = await tx.insert(products).values(values).$returningId();
      for (let i = 0; i < images.length; i++) {
        await tx.insert(productImages).values({
          productId: row.id,
          url: images[i],
          sortOrder: i,
          isPrimary: i === 0,
        });
      }
      return { success: true, id: row.id };
    });
  }),

  updateProduct: adminQuery
    .input(productInput.extend({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = getDb();
      const { id, images, ...data } = input;
      const slug = await uniqueSlug(data.name, async (candidate) => {
        const existing = await db.query.products.findFirst({
          where: and(
            eq(products.slug, candidate),
            sql`${products.id} <> ${id}`,
          ),
          columns: { id: true },
        });
        return Boolean(existing);
      });
      await db.transaction(async (tx) => {
        const product = await tx.query.products.findFirst({
          where: eq(products.id, id),
          columns: { id: true },
        });
        if (!product) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Product not found.",
          });
        }
        await tx
          .update(products)
          .set({
            ...data,
            slug,
            price: data.price.toFixed(2),
            salePrice:
              data.salePrice != null ? data.salePrice.toFixed(2) : null,
            updatedAt: new Date(),
          })
          .where(eq(products.id, id));
        if (images !== undefined) {
          await tx.delete(productImages).where(eq(productImages.productId, id));
          for (let i = 0; i < images.length; i++) {
            await tx.insert(productImages).values({
              productId: id,
              url: images[i],
              sortOrder: i,
              isPrimary: i === 0,
            });
          }
        }
      });
      return { success: true, id };
    }),

  deleteProduct: adminQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      return getDb().transaction(async (tx) => {
        const product = await tx.query.products.findFirst({
          where: eq(products.id, input.id),
          columns: { id: true },
        });
        if (!product) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Product not found.",
          });
        }
        const orderItemsForProduct = await tx.query.orderItems.findFirst({
          where: eq(orderItems.productId, input.id),
          columns: { id: true },
        });
        if (orderItemsForProduct) {
          await tx
            .update(products)
            .set({ active: false, updatedAt: new Date() })
            .where(eq(products.id, input.id));
          return { success: true, archived: true };
        }
        await tx.delete(products).where(eq(products.id, input.id));
        return { success: true, archived: false };
      });
    }),

  /* -------------------------------- orders ------------------------------- */
  orders: adminQuery
    .input(
      z.object({
        search: z.string().optional(),
        status: z.string().optional(),
      }),
    )
    .query(async ({ input }) => {
      const db = getDb();
      const all = await db.query.orders.findMany({
        orderBy: desc(orders.createdAt),
        with: { customer: true, items: true },
      });
      return all.filter((o) => {
        if (input.status && input.status !== "all" && o.status !== input.status)
          return false;
        if (input.search) {
          const q = input.search.toLowerCase();
          return (
            o.orderNumber.toLowerCase().includes(q) ||
            o.customer?.name.toLowerCase().includes(q) ||
            o.customer?.email.toLowerCase().includes(q)
          );
        }
        return true;
      });
    }),

  order: adminQuery
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const order = await getDb().query.orders.findFirst({
        where: eq(orders.id, input.id),
        with: {
          customer: true,
          items: {
            with: { addOnSelections: { orderBy: asc(orderItemAddOnSelections.sortOrder) } },
          },
        },
      });
      if (!order) throw new TRPCError({ code: "NOT_FOUND" });
      const history = await getDb().query.orderStatusHistory.findMany({
        where: eq(orderStatusHistory.orderId, order.id),
        orderBy: desc(orderStatusHistory.createdAt),
      });
      return { order, history };
    }),

  updateOrderStatus: adminQuery
    .input(
      z.object({
        id: z.number(),
        status: z.enum([
          "pending",
          "confirmed",
          "preparing",
          "ready",
          "shipped",
          "delivered",
          "cancelled",
        ]),
        note: z.string().optional(),
        deliveryFee: z.number().min(0).max(100000).optional(),
      }),
    )
    .mutation(async ({ input }) => {
      const db = getDb();

      let emailDetails: {
        customerEmail: string;
        customerName: string;
        orderNumber: string;
        status: "confirmed" | "shipped";
      } | null = null;

      await db.transaction(async (tx) => {
        const existingOrder = await tx.query.orders.findFirst({
          where: eq(orders.id, input.id),
        });

        if (!existingOrder) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Order not found.",
          });
        }

        const updates: {
          status: typeof input.status;
          updatedAt: Date;
          deliveryFee?: string;
          total?: string;
        } = {
          status: input.status,
          updatedAt: new Date(),
        };

        if (input.deliveryFee !== undefined) {
          updates.deliveryFee = input.deliveryFee.toFixed(2);
          updates.total = (
            Number(existingOrder.subtotal) + input.deliveryFee
          ).toFixed(2);
        }

        const statusChanged = existingOrder.status !== input.status;
        const [updateResult] = await tx
          .update(orders)
          .set(updates)
          .where(
            statusChanged
              ? and(
                  eq(orders.id, input.id),
                  eq(orders.status, existingOrder.status),
                )
              : eq(orders.id, input.id),
          );

        if (statusChanged && updateResult.affectedRows !== 1) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "The order status changed. Refresh and try again.",
          });
        }

        const cancelling =
          existingOrder.status !== "cancelled" && input.status === "cancelled";
        const reinstating =
          existingOrder.status === "cancelled" && input.status !== "cancelled";

        if (cancelling || reinstating) {
          const items = await tx.query.orderItems.findMany({
            where: eq(orderItems.orderId, input.id),
          });
          const quantitiesByProduct = new Map<number, number>();

          for (const item of items) {
            if (item.productId === null) continue;

            quantitiesByProduct.set(
              item.productId,
              (quantitiesByProduct.get(item.productId) ?? 0) + item.quantity,
            );
          }

          for (const [productId, quantity] of quantitiesByProduct) {
            const [stockResult] = await tx
              .update(products)
              .set({
                stock: reinstating
                  ? sql`${products.stock} - ${quantity}`
                  : sql`${products.stock} + ${quantity}`,
              })
              .where(
                reinstating
                  ? and(
                      eq(products.id, productId),
                      gte(products.stock, quantity),
                    )
                  : eq(products.id, productId),
              );

            if (reinstating && stockResult.affectedRows !== 1) {
              throw new TRPCError({
                code: "BAD_REQUEST",
                message: "There is not enough stock to reinstate this order.",
              });
            }
          }
        }

        await tx.insert(orderStatusHistory).values({
          orderId: input.id,
          status: input.status,
          note:
            input.note ??
            (input.deliveryFee !== undefined
              ? `Delivery fee confirmed: ${input.deliveryFee.toFixed(2)}`
              : undefined),
        });

        if (
          statusChanged &&
          (input.status === "confirmed" || input.status === "shipped")
        ) {
          const customer = await tx.query.customers.findFirst({
            where: eq(customers.id, existingOrder.customerId),
          });

          if (customer) {
            emailDetails = {
              customerEmail: customer.email,
              customerName: customer.name,
              orderNumber: existingOrder.orderNumber,
              status: input.status,
            };
          }
        }
      });

      if (emailDetails) {
        try {
          await sendOrderStatusEmail(emailDetails);
        } catch (error) {
          console.error("[admin] Failed to send order status email:", error);
        }
      }

      return { success: true };
    }),

  /* ------------------------------ customers ------------------------------ */
  customers: adminQuery
    .input(z.object({ search: z.string().optional() }))
    .query(async ({ input }) => {
      const db = getDb();
      const all = await db.query.customers.findMany({
        orderBy: desc(customers.createdAt),
        with: { orders: true },
      });
      const q = input.search?.toLowerCase();
      return all
        .filter(
          (c) =>
            !q ||
            c.name.toLowerCase().includes(q) ||
            c.email.toLowerCase().includes(q),
        )
        .map((c) => ({
          ...c,
          orderCount: c.orders.length,
          totalSpent: c.orders
            .filter((o) => o.status !== "cancelled")
            .reduce((s, o) => s + Number(o.total), 0),
          lastOrder: c.orders[0]?.createdAt ?? null,
        }));
    }),

  updateCustomer: adminQuery
    .input(
      z.object({
        id: z.number().int().positive(),
        name: z.string().trim().min(1).max(160),
        email: z.string().trim().email().max(320),
        phone: z.string().trim().max(60).nullable(),
        address: z.string().trim().max(300).nullable(),
        city: z.string().trim().max(120).nullable(),
        country: z.string().trim().max(120).nullable(),
      }),
    )
    .mutation(async ({ input }) => {
      const { id, ...data } = input;
      const customer = await getDb().query.customers.findFirst({
        where: eq(customers.id, id),
        columns: { id: true },
      });
      if (!customer) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Customer not found.",
        });
      }

      await getDb()
        .update(customers)
        .set({
          ...data,
          email: data.email.toLowerCase(),
          phone: data.phone || null,
          address: data.address || null,
          city: data.city || null,
          country: data.country || null,
        })
        .where(eq(customers.id, id));
      return { success: true };
    }),

  deleteCustomer: adminQuery
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const customer = await getDb().query.customers.findFirst({
        where: eq(customers.id, input.id),
        with: { orders: true },
      });
      if (!customer) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Customer not found.",
        });
      }
      if (customer.orders.length > 0) {
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "This customer has order history and cannot be deleted. Edit their details instead.",
        });
      }

      await getDb().delete(customers).where(eq(customers.id, input.id));
      return { success: true };
    }),

  /* -------------------------------- reviews ------------------------------- */
  reviews: adminQuery.query(async () => {
    return getDb().query.reviews.findMany({
      orderBy: desc(reviews.createdAt),
    });
  }),

  approveReview: adminQuery
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const db = getDb();

      const review = await db.query.reviews.findFirst({
        where: eq(reviews.id, input.id),
        columns: { id: true },
      });

      if (!review) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Review not found.",
        });
      }

      await db
        .update(reviews)
        .set({ approved: true })
        .where(eq(reviews.id, input.id));

      return { success: true };
    }),

  rejectReview: adminQuery
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const db = getDb();

      const review = await db.query.reviews.findFirst({
        where: eq(reviews.id, input.id),
        columns: { id: true },
      });

      if (!review) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Review not found.",
        });
      }

      await db.delete(reviews).where(eq(reviews.id, input.id));

      return { success: true };
    }),

  /* ------------------------------- settings ------------------------------ */
  settings: adminQuery.query(async () => {
    const rows = await getDb().select().from(siteSettings);
    return Object.fromEntries(rows.map((r) => [r.key, r.value ?? ""]));
  }),

  saveSettings: adminQuery
    .input(z.record(z.string(), z.string()))
    .mutation(async ({ input }) => {
      const db = getDb();
      for (const [key, value] of Object.entries(input)) {
        await db
          .insert(siteSettings)
          .values({ key, value })
          .onDuplicateKeyUpdate({ set: { value } });
      }
      return { success: true };
    }),
});
