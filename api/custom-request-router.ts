import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { createRouter, authedQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { customers, customOrderRequests } from "@db/schema";
import { getPrivateImageUrl } from "./lib/r2";

export const customRequestRouter = createRouter({
  submit: authedQuery
    .input(
      z.object({
        description: z.string().trim().min(10).max(5000),
        preferredColor: z.string().max(120).optional(),
        preferredSize: z.string().max(120).optional(),
        quantity: z.number().int().min(1).max(20).default(1),
        photoKey: z.string().min(1).max(500),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const email = ctx.user.email?.trim().toLowerCase();

      if (!email) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Your account needs an email address.",
        });
      }

      const expectedPrefix = `custom-requests/users/${ctx.user.id}/`;

      if (
        !input.photoKey.startsWith(expectedPrefix) ||
        input.photoKey.includes("..")
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Invalid inspiration image.",
        });
      }

      const db = getDb();

      let customer = await db.query.customers.findFirst({
        where: eq(customers.email, email),
      });

      if (!customer) {
        const [created] = await db
          .insert(customers)
          .values({
            name: ctx.user.name || email,
            email,
          })
          .$returningId();

        customer = await db.query.customers.findFirst({
          where: eq(customers.id, created.id),
        });
      }

      if (!customer) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Could not create your customer profile.",
        });
      }

      const [createdRequest] = await db
        .insert(customOrderRequests)
        .values({
          customerId: customer.id,
          description: input.description,
          preferredColor: input.preferredColor || null,
          preferredSize: input.preferredSize || null,
          quantity: input.quantity,
          photoKey: input.photoKey,
        })
        .$returningId();

      return { success: true, id: createdRequest.id };
    }),

  myRequests: authedQuery.query(async ({ ctx }) => {
    const email = ctx.user.email?.trim().toLowerCase();

    if (!email) return [];

    const customer = await getDb().query.customers.findFirst({
      where: eq(customers.email, email),
    });

    if (!customer) return [];

    const requests = await getDb().query.customOrderRequests.findMany({
      where: eq(customOrderRequests.customerId, customer.id),
      orderBy: desc(customOrderRequests.createdAt),
    });

    return Promise.all(
      requests.map(async (request) => ({
        ...request,
        photoUrl: await getPrivateImageUrl(request.photoKey),
      })),
    );
  }),
});
