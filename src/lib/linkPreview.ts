import type { LinkPreview, Note } from '../types';
import { db } from '../db/db';
import { fetchLinkMetadata } from './paste';
import { domainOf, normalizeUrl } from './url';

const URL_IN_TEXT = /https?:\/\/[^\s<>"'`]+/gi;
const ABBREVIATIONS = /^(e\.g|i\.e|etc|vs|mr|ms|mrs|dr|st)$/i;

/** Fetches already started or finished in this page session. */
const attempted = new Set<string>();
const inflight = new Map<string, Promise<void>>();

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
    const url = normalizeUrl(candidate);
    if (url && /^https?:/i.test(url)) return url;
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

function hasPreview(link: Note['link'], url: string): boolean {
  return Boolean(link && link.url === url);
}

/**
 * True when a note is tagged `link` but its preview has not been fetched yet
 * (or the URL in the note changed).
 */
export function needsLinkPreview(note: Note): boolean {
  if (!note.tags.includes('link')) return false;
  const url = extractLinkUrl(note);
  if (!url || hasPreview(note.link, url)) return false;
  return !attempted.has(`${note.id}:${url}`);
}

/**
 * Fill in the rich preview for a note tagged `link` by reading the first URL
 * from its title, body or link nodes. Safe to call repeatedly: each note and
 * URL is fetched at most once per page session, unless `force` is set.
 */
export function ensureLinkPreview(
  noteId: string,
  options: { force?: boolean } = {},
): Promise<void> {
  const running = inflight.get(noteId);
  if (running) return running;

  const task = (async () => {
    const note = await db.notes.get(noteId);
    if (!note || !note.tags.includes('link')) return;

    const url = extractLinkUrl(note);
    if (!url) return;
    if (!options.force && hasPreview(note.link, url)) return;

    const key = `${noteId}:${url}`;
    if (!options.force && attempted.has(key)) return;
    attempted.add(key);

    const metadata = await fetchLinkMetadata(url);

    // Keep the note untouched while offline so a later visit can retry.
    if (
      !navigator.onLine &&
      !metadata.title &&
      !metadata.description &&
      !metadata.image
    ) {
      attempted.delete(key);
      return;
    }

    const latest = await db.notes.get(noteId);
    if (!latest || !latest.tags.includes('link')) return;
    if (extractLinkUrl(latest) !== url) return;

    const preview: LinkPreview = {
      url,
      title: metadata.title,
      description: metadata.description,
      siteName: metadata.siteName || domainOf(url),
      image: metadata.image,
    };

    await db.notes.update(noteId, { link: preview, updatedAt: Date.now() });
  })()
    .catch((error) => {
      console.error('Could not build the link preview', error);
    })
    .finally(() => {
      inflight.delete(noteId);
    });

  inflight.set(noteId, task);
  return task;
}
