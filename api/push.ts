import webpush from "web-push";
import { env } from "./lib/env";
import { getDb } from "./queries/connection";
import { adminPushSubscriptions } from "@db/schema";
import { eq } from "drizzle-orm";

webpush.setVapidDetails(
  "mailto:admin@crochic.lb",
  env.vapidPublicKey,
  env.vapidPrivateKey,
);

export async function sendNewOrderPush(
  orderNumber: string,
  customerName: string,
  total: number,
) {
  const db = getDb();

  const subscriptions = await db.select().from(adminPushSubscriptions);

  const payload = JSON.stringify({
    title: "New order received!",
    body: `Order ${orderNumber} from ${customerName} — ${total.toFixed(2)} USD`,
    url: "/admin",
  });

  await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: {
              p256dh: subscription.p256dh,
              auth: subscription.auth,
            },
          },
          payload,
        );
      } catch (error: unknown) {
        console.error("Push notification failed:", error);

        if (
          typeof error === "object" &&
          error !== null &&
          "statusCode" in error &&
          (error.statusCode === 404 || error.statusCode === 410)
        ) {
          await db
            .delete(adminPushSubscriptions)
            .where(eq(adminPushSubscriptions.id, subscription.id));
        }
      }
    }),
  );
}
