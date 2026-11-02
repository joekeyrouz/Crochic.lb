self.addEventListener("push", (event) => {
  let data = {};

  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {
      title: "CroChic notification",
      body: event.data?.text() || "You have a new update.",
    };
  }

  event.waitUntil(
    self.registration.showNotification(data.title || "CroChic", {
      body: data.body || "You have a new notification.",
      icon: "/images/logo.jpg",
      badge: "/images/logo.jpg",
      data: {
        url: data.url || "/admin",
      },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const url = event.notification.data?.url || "/admin";

  event.waitUntil(
    clients
      .matchAll({
        type: "window",
        includeUncontrolled: true,
      })
      .then((windowClients) => {
        for (const client of windowClients) {
          if ("focus" in client) {
            client.navigate(url);
            return client.focus();
          }
        }

        return clients.openWindow(url);
      }),
  );
});
