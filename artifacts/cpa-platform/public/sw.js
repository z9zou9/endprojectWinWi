self.addEventListener("push", function (event) {
  if (!event.data) return;

  let data;
  try {
    data = event.data.json();
  } catch {
    data = { title: "WinWi", body: event.data.text() };
  }

  const title = data.title || "WinWi";
  const options = {
    body: data.body || "",
    icon: data.icon || "/logos/winwi-logo.svg",
    badge: data.badge || "/favicon.svg",
    tag: data.tag || "winwi-notification",
    data: { url: data.url || "/notifications" },
    vibrate: [200, 100, 200],
    requireInteraction: false,
  };

  event.waitUntil(
    self.registration.showNotification(title, options).then(function () {
      return clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (clientList) {
        for (const client of clientList) {
          client.postMessage({ type: "PLAY_NOTIFICATION_SOUND" });
        }
      });
    })
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  const url = event.notification.data?.url || "/notifications";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (clientList) {
      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && "focus" in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(url);
      }
    })
  );
});
