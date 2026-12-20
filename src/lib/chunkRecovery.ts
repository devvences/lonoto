import { reloadFromNetwork } from './pwa';

const RELOAD_GUARD_KEY = 'my-workspace:chunk-reload-at';
const RELOAD_GUARD_MS = 15_000;

/**
 * Detect the browser errors thrown when a lazily loaded route chunk is
 * missing, which usually means the app shell came from an old cache while a
 * newer deployment replaced the hashed asset files.
 */
export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : String(error ?? '');
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Loading chunk [\w-]+ failed|Unable to preload CSS|Failed to load module script/i.test(
    message,
  );
}

/**
 * Drop stale caches and load the page again. Returns false when a recovery
 * reload already happened moments ago, so a genuinely broken deployment does
 * not trap the browser in a reload loop.
 */
export function recoverFromChunkError(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) ?? '0');
    if (last && Date.now() - last < RELOAD_GUARD_MS) return false;
    sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // sessionStorage can be unavailable in private modes; still try once.
  }
  void reloadFromNetwork();
  return true;
}
