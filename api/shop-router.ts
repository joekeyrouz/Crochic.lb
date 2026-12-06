import { z } from "zod";
import { and, asc, desc, eq, like, or, sql, gte, lte } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { createRouter, publicQuery, authedQuery } from "./middleware";
import { getDb } from "./queries/connection";
import {
  categories,
  adminNotifications,
  customOrderRequests,
  customers,
  newsletterSubscribers,
  orderItems,
  orderItemAddOnSelections,
  orderStatusHistory,
  orders,
  productAddOnGroups,
  productAddOnOptions,
  productImages,
  products,
  reviews,
  siteSettings,
} from "@db/schema";
import { sendNewOrderPush } from "./push";
import { validateAndPriceConfiguredProduct } from "./product-addons";
import {
  customerEmailMatches,
  customerEmailSchema,
} from "./customer-email";

const withImages = {
  images: { orderBy: asc(productImages.sortOrder) },
  category: true,
} as const;

async function getSettingsMap() {
  const rows = await getDb().select().from(siteSettings);
  return Object.fromEntries(rows.map((r) => [r.key, r.value ?? ""]));
}

export const shopRouter = createRouter({
  settings: publicQuery.query(async () => getSettingsMap()),

  categories: publicQuery.query(async () => {
    return getDb().query.categories.findMany({
      where: eq(categories.active, true),
      orderBy: asc(categories.sortOrder),
    });
  }),

  products: publicQuery
    .input(
      z.object({
        category: z.string().optional(),
        search: z.string().optional(),
        minPrice: z.number().optional(),
        maxPrice: z.number().optional(),
        onSale: z.boolean().optional(),
        isNew: z.boolean().optional(),
        inStock: z.boolean().optional(),
        featured: z.boolean().optional(),
        sort: z
          .enum(["newest", "price-asc", "price-desc", "name"])
          .default("newest"),
      }),
    )
    .query(async ({ input }) => {
      const conds = [eq(products.active, true)];
      if (input.category) {
        const cat = await getDb().query.categories.findFirst({
          where: and(
            eq(categories.slug, input.category),
            eq(categories.active, true),
          ),
        });
        if (!cat) return [];
        conds.push(eq(products.categoryId, cat.id));
      }
      if (input.search) {
        const q = `%${input.search}%`;
        conds.push(
          or(
            like(products.name, q),
            like(products.description, q),
            like(products.sku, q),
          )!,
        );
      }
      if (input.minPrice != null)
        conds.push(gte(products.price, String(input.minPrice)));
      if (input.maxPrice != null)
        conds.push(lte(products.price, String(input.maxPrice)));
      if (input.onSale) conds.push(sql`${products.salePrice} IS NOT NULL`);
      if (input.isNew) conds.push(eq(products.isNew, true));
      if (input.inStock) conds.push(gte(products.stock, 1));
      if (input.featured) conds.push(eq(products.featured, true));

      const orderBy =
        input.sort === "price-asc"
          ? asc(products.price)
          : input.sort === "price-desc"
            ? desc(products.price)
            : input.sort === "name"
              ? asc(products.name)
              : desc(products.createdAt);

      return getDb().query.products.findMany({
        where: and(...conds),
        orderBy,
        with: withImages,
      });
    }),

  productBySlug: publicQuery
    .input(z.object({ slug: z.string() }))
    .query(async ({ input }) => {
      const product = await getDb().query.products.findFirst({
        where: and(eq(products.slug, input.slug), eq(products.active, true)),
        with: withImages,
      });
      if (!product)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Product not found",
        });
      const related = await getDb().query.products.findMany({
        where: and(
          eq(products.categoryId, product.categoryId),
          eq(products.active, true),
          sql`${products.id} <> ${product.id}`,
        ),
        limit: 4,
        with: withImages,
      });
      const addOnGroups = await getDb().query.productAddOnGroups.findMany({
        where: and(
          eq(productAddOnGroups.productId, product.id),
          eq(productAddOnGroups.active, true),
        ),
        orderBy: asc(productAddOnGroups.sortOrder),
        with: {
          options: {
            orderBy: asc(productAddOnOptions.sortOrder),
          },
        },
      });
      return {
        product,
        related,
        addOnGroups: addOnGroups
          .map((group) => ({
            ...group,
            options: group.options.filter((option) => option.active),
          }))
          .filter((group) => group.options.length > 0),
      };
    }),

  reviews: publicQuery.query(async () => {
    return getDb().query.reviews.findMany({
      where: eq(reviews.approved, true),
      orderBy: desc(reviews.createdAt),
    });
  }),
  submitReview: authedQuery
    .input(
      z.object({
        orderItemId: z.number().int().positive(),
        rating: z.number().int().min(1).max(5),
        review: z.string().trim().min(3).max(2000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const email = ctx.user.email?.toLowerCase().trim();

      if (!email) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "Your account must have an email address to submit a review.",
        });
      }

      const db = getDb();

      const matchingCustomers = await db.query.customers.findMany({
        where: customerEmailMatches(email),
        columns: { id: true, name: true },
      });

      if (matchingCustomers.length === 0) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "You must purchase this item before reviewing it.",
        });
      }

      const item = await db.query.orderItems.findFirst({
        where: eq(orderItems.id, input.orderItemId),
        with: { order: true },
      });

      if (
        !item ||
        !matchingCustomers.some(
          (customer) => customer.id === item.order.customerId,
        )
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "You are not allowed to review this order item.",
        });
      }

      if (item.order.status !== "delivered") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "You can review an item only after its order is delivered.",
        });
      }

      const customer = matchingCustomers.find(
        (entry) => entry.id === item.order.customerId,
      )!;

      const existingReview = await db.query.reviews.findFirst({
        where: eq(reviews.orderItemId, item.id),
      });

      const reviewData = {
        customerId: customer.id,
        customerName: customer.name,
        rating: input.rating,
        review: input.review,
        approved: false,
      };

      if (existingReview) {
        await db
          .update(reviews)
          .set(reviewData)
          .where(eq(reviews.id, existingReview.id));

        return { success: true, updated: true };
      }

      await db.insert(reviews).values({
        orderItemId: item.id,
        ...reviewData,
      });

      return { success: true, updated: false };
    }),

  subscribe: publicQuery
    .input(z.object({ email: z.string().email() }))
    .mutation(async ({ input }) => {
      await getDb()
        .insert(newsletterSubscribers)
        .values({ email: input.email })
        .onDuplicateKeyUpdate({ set: { email: input.email } });
      return { success: true };
    }),

  validateProductConfiguration: publicQuery
    .input(
      z.object({
        productId: z.number().int().positive(),
        selections: z
          .array(
            z.object({
              groupId: z.number().int().positive(),
              optionId: z.number().int().positive(),
            }),
          )
          .default([]),
      }),
    )
    .mutation(async ({ input }) => {
      const product = await getDb().query.products.findFirst({
        where: and(
          eq(products.id, input.productId),
          eq(products.active, true),
        ),
      });
      if (!product) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Product not found.",
        });
      }
      if (product.stock <= 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This product is sold out.",
        });
      }
      return validateAndPriceConfiguredProduct(product, input.selections);
    }),

  checkout: publicQuery
    .input(
      z.object({
        customer: z.object({
          name: z.string().min(2),
          email: customerEmailSchema,
          phone: z.string().min(5),
          address: z.string().min(3),
          city: z.string().min(2),
          country: z.string().min(2),
          notes: z.string().optional(),
        }),
        items: z
          .array(
            z.object({
              productId: z.number().int().positive(),
              quantity: z.number().int().min(1),
              selections: z
                .array(
                  z.object({
                    groupId: z.number().int().positive(),
                    optionId: z.number().int().positive(),
                  }),
                )
                .default([]),
            }),
          )
          .min(1),
      }),
    )
    .mutation(async ({ input }) => {
      const db = getDb();
      const settings = await getSettingsMap();
      const deliveryEnabled = settings.delivery_enabled === "true";
      const deliveryFee = deliveryEnabled
        ? Number(settings.delivery_fee ?? 0)
        : 0;

      // Server-side trusted pricing & stock validation
      const quantitiesByProduct = new Map<number, number>();
      for (const item of input.items) {
        quantitiesByProduct.set(
          item.productId,
          (quantitiesByProduct.get(item.productId) ?? 0) + item.quantity,
        );
      }
      const ids = [...quantitiesByProduct.keys()];
      const dbProducts = await db.query.products.findMany({
        where: and(
          eq(products.active, true),
          sql`${products.id} IN (${sql.join(
            ids.map((id) => sql`${id}`),
            sql`, `,
          )})`,
        ),
      });
      if (dbProducts.length !== ids.length)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Some items are no longer available.",
        });

      for (const [productId, quantity] of quantitiesByProduct) {
        const product = dbProducts.find((item) => item.id === productId)!;
        if (product.stock < quantity)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `"${product.name}" has only ${product.stock} left in stock.`,
          });
      }

      const lines = await Promise.all(
        input.items.map(async (item) => {
          const p = dbProducts.find((d) => d.id === item.productId)!;
          const configured = await validateAndPriceConfiguredProduct(
            p,
            item.selections,
          );
          return {
            product: p,
            quantity: item.quantity,
            unit: configured.configuredUnitPrice,
            baseUnit: configured.baseUnitPrice,
            selections: configured.snapshots,
            total: configured.configuredUnitPrice * item.quantity,
          };
        }),
      );

      const subtotal = lines.reduce((s, l) => s + l.total, 0);
      const total = subtotal + deliveryFee;
      const orderNumber = `CC-${Date.now().toString(36).toUpperCase()}`;

      const result = await db.transaction(async (tx) => {
        let customer = await tx.query.customers.findFirst({
          where: customerEmailMatches(input.customer.email),
        });
        if (!customer) {
          const [row] = await tx
            .insert(customers)
            .values({
              name: input.customer.name,
              email: input.customer.email,
              phone: input.customer.phone,
              address: input.customer.address,
              city: input.customer.city,
              country: input.customer.country,
            })
            .$returningId();
          customer = await tx.query.customers.findFirst({
            where: eq(customers.id, row.id),
          });
        }

        const [{ id: orderId }] = await tx
          .insert(orders)
          .values({
            orderNumber,
            customerId: customer!.id,
            subtotal: subtotal.toFixed(2),
            deliveryFee: deliveryFee.toFixed(2),
            total: total.toFixed(2),
            paymentMethod: "cod",
            notes: input.customer.notes,
          })
          .$returningId();

        for (const line of lines) {
          const [orderItem] = await tx.insert(orderItems).values({
            orderId,
            productId: line.product.id,
            productName: line.product.name,
            baseUnitPrice: line.baseUnit.toFixed(2),
            unitPrice: line.unit.toFixed(2),
            quantity: line.quantity,
            lineTotal: line.total.toFixed(2),
          }).$returningId();
          for (const selection of line.selections) {
            await tx.insert(orderItemAddOnSelections).values({
              orderItemId: orderItem.id,
              groupId: selection.groupId,
              optionId: selection.optionId,
              groupName: selection.groupName,
              optionName: selection.optionName,
              optionPrice: selection.optionPrice.toFixed(2),
              sortOrder: selection.sortOrder,
            });
          }
        }

        for (const [productId, quantity] of quantitiesByProduct) {
          const [stockUpdate] = await tx
            .update(products)
            .set({ stock: sql`${products.stock} - ${quantity}` })
            .where(
              and(eq(products.id, productId), gte(products.stock, quantity)),
            );
          if (stockUpdate.affectedRows !== 1) {
            throw new TRPCError({
              code: "CONFLICT",
              message:
                "Product stock changed during checkout. Please review your cart.",
            });
          }
        }

        await tx.insert(orderStatusHistory).values({
          orderId,
          status: "pending",
          note: "Order placed — cash on delivery",
        });

        await tx.insert(adminNotifications).values({
          title: "New order received!",
          message: `Order ${orderNumber} from ${input.customer.name} — ${total.toFixed(2)} USD`,
          type: "new_order",
          orderId,
        });
        return { orderId, orderNumber };
      });

      try {
        await sendNewOrderPush(result.orderNumber, input.customer.name, total);
      } catch (error) {
        console.error("Failed to send admin push notifications:", error);
      }

      return {
        success: true as const,
        orderNumber: result.orderNumber,
        orderId: result.orderId,
        total,
        deliveryEnabled,
        deliveryMessage: settings.delivery_message,
      };
    }),

  checkoutCustomRequest: authedQuery
    .input(
      z.object({
        requestId: z.number().int().positive(),
        customer: z.object({
          name: z.string().min(2),
          email: customerEmailSchema,
          phone: z.string().min(5),
          address: z.string().min(3),
          city: z.string().min(2),
          country: z.string().min(2),
          notes: z.string().optional(),
        }),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const db = getDb();
      const settings = await getSettingsMap();
      const deliveryEnabled = settings.delivery_enabled === "true";
      const deliveryFee = deliveryEnabled
        ? Number(settings.delivery_fee ?? 0)
        : 0;

      const email = ctx.user.email?.trim().toLowerCase();
      if (!email || email !== input.customer.email.trim().toLowerCase()) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Your checkout email must match your account email.",
        });
      }

      const result = await db.transaction(async (tx) => {
        const request = await tx.query.customOrderRequests.findFirst({
          where: and(
            eq(customOrderRequests.id, input.requestId),
            eq(customOrderRequests.status, "accepted"),
          ),
        });

        if (!request) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "This custom request is not available for ordering.",
          });
        }

        const customer = await tx.query.customers.findFirst({
          where: eq(customers.id, request.customerId),
        });

        if (!customer || customer.email.trim().toLowerCase() !== email) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "This custom request does not belong to your account.",
          });
        }

        await tx
          .update(customers)
          .set({
            name: input.customer.name,
            phone: input.customer.phone,
            address: input.customer.address,
            city: input.customer.city,
            country: input.customer.country,
          })
          .where(eq(customers.id, customer.id));

        if (request.orderId !== null) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "This custom request has already been ordered.",
          });
        }

        if (request.quotedPrice === null) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "This custom request does not have an approved price.",
          });
        }

        const unit = Number(request.quotedPrice);
        const subtotal = unit * request.quantity;
        const total = subtotal + deliveryFee;
        const orderNumber = `CC-${Date.now().toString(36).toUpperCase()}`;

        const [createdOrder] = await tx
          .insert(orders)
          .values({
            orderNumber,
            customerId: customer.id,
            subtotal: subtotal.toFixed(2),
            deliveryFee: deliveryFee.toFixed(2),
            total: total.toFixed(2),
            paymentMethod: "cod",
            notes: [
              `Custom crochet request #${request.id}`,
              request.description,
              request.preferredColor
                ? `Preferred color: ${request.preferredColor}`
                : "",
              request.preferredSize
                ? `Preferred size: ${request.preferredSize}`
                : "",
              request.estimatedDays
                ? `Estimated completion: ${request.estimatedDays} days`
                : "",
              input.customer.notes ?? "",
            ]
              .filter(Boolean)
              .join("\n\n"),
          })
          .$returningId();

        await tx.insert(orderItems).values({
          orderId: createdOrder.id,
          productId: null,
          customOrderRequestId: request.id,
          productName: `Custom Crochet Request #${request.id}`,
          unitPrice: unit.toFixed(2),
          quantity: request.quantity,
          lineTotal: subtotal.toFixed(2),
        });

        await tx.insert(orderStatusHistory).values({
          orderId: createdOrder.id,
          status: "pending",
          note: "Custom order placed — cash on delivery",
        });

        await tx.insert(adminNotifications).values({
          title: "New custom order received!",
          message: `Order ${orderNumber} — ${input.customer.name} — ${total.toFixed(2)} USD`,
          type: "new_order",
          orderId: createdOrder.id,
        });

        const [updateResult] = await tx
          .update(customOrderRequests)
          .set({
            status: "ordered",
            orderId: createdOrder.id,
          })
          .where(
            and(
              eq(customOrderRequests.id, request.id),
              eq(customOrderRequests.status, "accepted"),
              sql`${customOrderRequests.orderId} IS NULL`,
            ),
          );

        if (updateResult.affectedRows !== 1) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "This custom request has already been ordered.",
          });
        }

        return {
          orderId: createdOrder.id,
          orderNumber,
          total,
        };
      });

      try {
        await sendNewOrderPush(
          result.orderNumber,
          input.customer.name,
          result.total,
        );
      } catch (error) {
        console.error("Failed to send admin push notifications:", error);
      }

      return {
        success: true as const,
        ...result,
        deliveryEnabled,
        deliveryMessage: settings.delivery_message,
      };
    }),

  myOrders: authedQuery.query(async ({ ctx }) => {
    const email = ctx.user.email?.toLowerCase().trim();
    if (!email) return [];

    const db = getDb();
    const userCustomers = await db.query.customers.findMany({
      where: customerEmailMatches(email),
      columns: { id: true },
    });

    if (userCustomers.length === 0) return [];

    const customerIds = userCustomers.map((c) => c.id);

    const userOrders = await db.query.orders.findMany({
      where: sql`${orders.customerId} IN (${sql.join(
        customerIds.map((id) => sql`${id}`),
        sql`, `,
      )})`,
      orderBy: desc(orders.createdAt),
      with: {
        customer: true,
        items: {
          with: {
            addOnSelections: {
              orderBy: asc(orderItemAddOnSelections.sortOrder),
            },
          },
        },
        statusHistory: {
          orderBy: desc(orderStatusHistory.createdAt),
        },
      },
    });
    const orderItemIds = userOrders.flatMap((order) =>
      order.items.map((item) => item.id),
    );

    const orderItemReviews =
      orderItemIds.length > 0
        ? await db.query.reviews.findMany({
            where: sql`${reviews.orderItemId} IN (${sql.join(
              orderItemIds.map((id) => sql`${id}`),
              sql`, `,
            )})`,
          })
        : [];

    const reviewsByOrderItemId = new Map(
      orderItemReviews
        .filter((review) => review.orderItemId !== null)
        .map((review) => [review.orderItemId!, review]),
    );
    const productIds = Array.from(
      new Set(userOrders.flatMap((o) => o.items.map((i) => i.productId))),
    );

    const imagesMap: Record<number, string> = {};
    if (productIds.length > 0) {
      const imgs = await db.query.productImages.findMany({
        where: and(
          sql`${productImages.productId} IN (${sql.join(
            productIds.map((id) => sql`${id}`),
            sql`, `,
          )})`,
          eq(productImages.isPrimary, true),
        ),
      });
      for (const img of imgs) {
        imagesMap[img.productId] = img.url;
      }
    }

    return userOrders.map((order) => ({
      ...order,
      items: order.items.map((item) => ({
        ...item,
        imageUrl:
          item.productId === null ? null : (imagesMap[item.productId] ?? null),
        review: reviewsByOrderItemId.get(item.id) ?? null,
      })),
    }));
  }),
});
