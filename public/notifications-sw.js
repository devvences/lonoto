/*
 * Extra service-worker listeners loaded by Workbox's generated worker via
 * `importScripts`. Keeping them in a standalone script means the generated
 * precache/runtime worker stays untouched.
 *
 * Reminder notifications carry `data.noteId`. Clicking one focuses an open
 * client (or opens a new one) on the board with `?focus=<id>`, which the board
 * consumes to scroll to and highlight the note.
 */
self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  const data = (notification && notification.data) || {};
  const noteId = typeof data.noteId === 'string' ? data.noteId : '';

  if (notification) notification.close();

  const scope = new URL(self.registration.scope);
  const target = new URL(scope.href);
  if (noteId) target.hash = `/?focus=${encodeURIComponent(noteId)}`;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      const existing = windows.find((client) =>
        client.url.startsWith(scope.href),
      );

      if (existing) {
        await existing.focus();
        if (existing.url !== target.href) {
          try {
            await existing.navigate(target.href);
          } catch {
            // Some browsers refuse navigate(); focusing is still useful.
          }
        }
        return;
      }

      await self.clients.openWindow(target.href);
    })(),
  );
});
