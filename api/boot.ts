import { Hono } from "hono";
//import { bodyLimit } from "hono/body-limit";
import type { HttpBindings } from "@hono/node-server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter } from "./router";
import { createContext } from "./context";
import { env } from "./lib/env";
import { createGoogleCallbackHandler, createGoogleLoginHandler } from "./auth";
import { getProductImage, uploadProductImage } from "./product-images";
import {
  discardCustomRequestImage,
  uploadCustomRequestImage,
} from "./custom-request-images";
import {
  discardCustomGalleryImage,
  getAdminCustomGalleryImage,
  getPublishedCustomGalleryImage,
  uploadCustomGalleryImage,
} from "./custom-gallery-images";
import { Paths } from "@contracts/constants";

const app = new Hono<{ Bindings: HttpBindings }>();

//app.use(bodyLimit({ maxSize: 50 * 1024 * 1024 }));
app.get(Paths.googleLogin, createGoogleLoginHandler());
app.get(Paths.googleCallback, createGoogleCallbackHandler());
app.post("/api/admin/product-images", uploadProductImage);
app.post("/api/custom-request-images", uploadCustomRequestImage);
app.delete("/api/custom-request-images", discardCustomRequestImage);
app.post("/api/admin/custom-gallery-images", uploadCustomGalleryImage);
app.delete("/api/admin/custom-gallery-images", discardCustomGalleryImage);
app.get("/api/admin/custom-gallery-images/:id", getAdminCustomGalleryImage);
app.get("/api/custom-gallery-images/:id", getPublishedCustomGalleryImage);
app.get("/api/product-images/:filename", getProductImage);
app.use("/api/trpc/*", async (c) => {
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req: c.req.raw,
    router: appRouter,
    createContext,
  });
});
app.all("/api/*", (c) => c.json({ error: "Not Found" }, 404));

export default app;

if (env.isProduction) {
  const { serve } = await import("@hono/node-server");
  const { serveStaticFiles } = await import("./lib/vite");
  serveStaticFiles(app);

  const port = parseInt(process.env.PORT || "3000");
  serve({ fetch: app.fetch, port }, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}
