// Only for notifications: a click brings OperionOS back and opens the right place. It stores nothing.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const hash = event.notification.data?.hash ?? "#/home";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((tabs) => {
      if (!tabs.length) return self.clients.openWindow(`/${hash}`);
      const tab = tabs.find((item) => item.focused) ?? tabs[0];
      tab.postMessage({ hash });
      return tab.focus();
    }),
  );
});
