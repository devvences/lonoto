/**
 * The service-worker scope(s) this page belongs to. Used to keep the cache
 * cleanup below from touching other apps hosted on the same origin (for
 * example other GitHub Pages project sites).
 */
async function ownScopes(): Promise<string[]> {
  const scopes = new Set<string>();

  if ('serviceWorker' in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    for (const registration of registrations) {
      if (window.location.href.startsWith(registration.scope)) {
        scopes.add(registration.scope);
      }
    }
  }

  // No registration (or the browser hides it): fall back to the directory the
  // app is served from, which is the scope VitePWA registers.
  if (scopes.size === 0) {
    scopes.add(new URL('.', document.baseURI).href);
  }

  return [...scopes];
}

/**
 * Drop the service worker and its cached app shell, then reload from the
 * network. Notes live in IndexedDB, so this only refreshes the app itself.
 */
export async function reloadFromNetwork(): Promise<void> {
  try {
    const scopes = await ownScopes();

    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations
          .filter((registration) => scopes.includes(registration.scope))
          .map((registration) => registration.unregister()),
      );
    }

    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            (key) =>
              key.startsWith('workbox-') &&
              scopes.some((scope) => key.endsWith(scope)),
          )
          .map((key) => caches.delete(key)),
      );
    }
  } finally {
    // Add a unique query parameter so a stale copy of index.html in the HTTP
    // cache cannot point the next load at removed hashed assets.
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('_r', String(Date.now()));
      window.location.replace(url.toString());
    } catch {
      window.location.reload();
    }
  }
}
