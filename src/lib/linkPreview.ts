import type { LinkPreview, Note } from '../types';
import { fetchLinkMetadata } from './paste';
import { domainOf, normalizeUrl } from './url';

const URL_IN_TEXT = /https?:\/\/[^\s<>"'`]+/gi;
const ABBREVIATIONS = /^(e\.g|i\.e|etc|vs|mr|ms|mrs|dr|st)$/i;
/**
 * A bare token is only treated as a domain when its last label is a common
 * top-level domain. Otherwise a note titled "Node.js" or a file name like
 * "setup.py" would be read as a link.
 */
const COMMON_TLDS = new Set([
  'com', 'org', 'net', 'edu', 'gov', 'mil', 'int',
  'io', 'dev', 'app', 'ai', 'co', 'me', 'tv', 'xyz', 'info', 'biz',
  'uk', 'de', 'fr', 'es', 'it', 'nl', 'se', 'no', 'dk', 'fi', 'pl', 'pt',
  'ru', 'us', 'ca', 'au', 'jp', 'cn', 'in', 'br', 'mx', 'ch', 'at', 'be',
  'ie', 'nz', 'za', 'gg', 'ly', 'to', 'shop', 'store', 'site', 'online',
  'cloud', 'page', 'blog', 'news',
]);

/** Turn a bare domain-like token into a URL, or null when it is not one. */
function bareDomainUrl(token: string): string | null {
  const match = /^(?:[\w-]+\.)+([a-z]{2,24})(?::\d+)?(?:[/?#].*)?$/i.exec(
    token,
  );
  if (!match || !COMMON_TLDS.has(match[1].toLowerCase())) return null;
  return normalizeUrl(token);
}

function trimPunctuation(value: string): string {
  return value
    .replace(/^[([{<'"“‘]+/, '')
    .replace(/[)\]}>.,;:!?'"”’]+$/, '');
}

function fromText(text: string): string | null {
  if (!text) return null;

  const direct = text.match(URL_IN_TEXT)?.[0];
  if (direct) {
    const url = normalizeUrl(trimPunctuation(direct));
    if (url && /^https?:/i.test(url)) return url;
  }

  // A note may contain a bare domain such as example.com/docs.
  for (const token of text.split(/\s+/)) {
    const candidate = trimPunctuation(token.trim());
    if (!candidate || !candidate.includes('.') || ABBREVIATIONS.test(candidate)) {
      continue;
    }
    const url = bareDomainUrl(candidate);
    if (url) return url;
  }

  return null;
}

/** Links created with the editor toolbar store the URL on the link node. */
function fromBody(body: string): string | null {
  if (!body) return null;
  try {
    const parsed: unknown = JSON.parse(body);
    let found: string | null = null;
    const walk = (node: unknown) => {
      if (found || !node || typeof node !== 'object') return;
      const record = node as Record<string, unknown>;
      if (typeof record.url === 'string' && /^https?:/i.test(record.url)) {
        found = record.url;
        return;
      }
      if (Array.isArray(record.children)) record.children.forEach(walk);
    };
    walk(parsed);
    return found;
  } catch {
    return null;
  }
}

/** First http(s) URL in a note, whether typed, pasted or added as a link. */
export function extractLinkUrl(
  note: Pick<Note, 'title' | 'plain' | 'body'>,
): string | null {
  return fromBody(note.body) ?? fromText(note.title) ?? fromText(note.plain);
}

/** Every URL stored on a link node, in document order. */
function fromBodyAll(body: string): string[] {
  if (!body) return [];
  try {
    const parsed: unknown = JSON.parse(body);
    const found: string[] = [];
    const walk = (node: unknown) => {
      if (!node || typeof node !== 'object') return;
      const record = node as Record<string, unknown>;
      if (typeof record.url === 'string' && /^https?:/i.test(record.url)) {
        found.push(record.url);
      }
      if (Array.isArray(record.children)) record.children.forEach(walk);
    };
    walk(parsed);
    return found;
  } catch {
    return [];
  }
}

/** URLs typed in a piece of text, including bare domains. */
function fromTextAll(text: string): string[] {
  if (!text) return [];
  const found: string[] = [];

  for (const match of text.match(URL_IN_TEXT) ?? []) {
    const url = normalizeUrl(trimPunctuation(match));
    if (url && /^https?:/i.test(url)) found.push(url);
  }

  for (const token of text.split(/\s+/)) {
    const candidate = trimPunctuation(token.trim());
    if (!candidate || !candidate.includes('.') || ABBREVIATIONS.test(candidate)) {
      continue;
    }
    const url = bareDomainUrl(candidate);
    if (url) found.push(url);
  }

  return found;
}

/**
 * All distinct URLs in a note, in the order they appear in the body and then
 * the title/plain projection. Used when the `link` tag is added so every link
 * in the note gets a persistent preview.
 */
export function extractLinkUrls(
  note: Pick<Note, 'title' | 'plain' | 'body'>,
): string[] {
  const seen = new Set<string>();
  const urls: string[] = [];

  for (const url of [
    ...fromBodyAll(note.body),
    ...fromTextAll(note.title),
    ...fromTextAll(note.plain),
  ]) {
    if (seen.has(url)) continue;
    seen.add(url);
    urls.push(url);
  }

  return urls;
}

/** Run async work over a list with a few requests in flight at a time. */
async function mapWithLimit<T, R>(
  items: readonly T[],
  limit: number,
  run: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (cursor < items.length) {
        const index = cursor;
        cursor += 1;
        results[index] = await run(items[index]);
      }
    },
  );
  await Promise.all(workers);
  return results;
}

/**
 * Read every URL once and keep any preview that already exists. Metadata
 * fetching already falls back to a page screenshot when the site has no
 * Open Graph image, so a preview never ends up without a banner.
 */
export async function fetchLinkPreviews(
  urls: readonly string[],
  existing: readonly LinkPreview[] = [],
): Promise<LinkPreview[]> {
  const byUrl = new Map(existing.map((preview) => [preview.url, preview]));
  const unique = [...new Set(urls)];

  const fresh = await mapWithLimit(
    unique.filter((url) => !byUrl.has(url)),
    4,
    async (url): Promise<LinkPreview> => {
      try {
        const metadata = await fetchLinkMetadata(url);
        return {
          url,
          title: metadata.title,
          description: metadata.description,
          siteName: metadata.siteName || domainOf(url),
          image: metadata.image,
        };
      } catch {
        return {
          url,
          title: '',
          description: '',
          siteName: domainOf(url),
        };
      }
    },
  );

  const freshByUrl = new Map(fresh.map((preview) => [preview.url, preview]));
  return unique
    .map((url) => byUrl.get(url) ?? freshByUrl.get(url))
    .filter((preview): preview is LinkPreview => Boolean(preview));
}

/** Existing previews on a note, including the legacy single `link` field. */
export function noteLinkPreviews(
  note: Pick<Note, 'link' | 'links'> | null | undefined,
): LinkPreview[] {
  if (!note) return [];
  if (note.links && note.links.length > 0) return note.links;
  return note.link ? [note.link] : [];
}

/**
 * True when a note title is just a placeholder for a link: empty, or the URL
 * itself in any of the shapes it can be typed in. A real title such as
 * "Node.js" is not a placeholder even though it looks like a domain.
 */
export function isPlaceholderLinkTitle(
  title: string,
  previews: readonly LinkPreview[],
): boolean {
  const trimmed = title.trim();
  if (!trimmed) return true;
  const normalized = normalizeUrl(trimmed);
  return previews.some(
    (preview) => preview.url === trimmed || preview.url === normalized,
  );
}

/**
 * The page title to use when the note still has a placeholder title (empty or
 * the raw URL). A title the user wrote is never replaced.
 */
export function linkPreviewTitle(
  previews: readonly LinkPreview[],
  currentTitle: string,
): string | null {
  const first = previews[0];
  if (!first || !first.title.trim()) return null;
  return isPlaceholderLinkTitle(currentTitle, previews) ? first.title : null;
}
