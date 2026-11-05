import { authRouter } from "./auth-router";
import { shopRouter } from "./shop-router";
import { adminRouter } from "./admin-router";
import { createRouter, publicQuery } from "./middleware";
import { customRequestRouter } from "./custom-request-router";

export const appRouter = createRouter({
  ping: publicQuery.query(() => ({ ok: true, ts: Date.now() })),
  auth: authRouter,
  shop: shopRouter,
  admin: adminRouter,
  customRequest: customRequestRouter,
});

export type AppRouter = typeof appRouter;
