import type { Note } from '../types';
import { createNote } from '../db/db';
import { ensureLinkPreview } from './linkPreview';
import { buildLinkNote, buildTextNote } from './paste';
import { domainOf, normalizeUrl } from './url';

const SHARE_KEYS = ['title', 'text', 'url'] as const;
const URL_IN_TEXT = /https?:\/\/[^\s<>"'`]+/i;

export interface SharedContent {
  title: string;
  text: string;
  url: string;
}

function param(params: URLSearchParams, key: string): string {
  return (params.get(key) ?? '').trim();
}

/**
 * Reads the Android share-sheet parameters from the URL and removes them from
 * the address bar so a reload does not create the note again. Returns null when
 * the page was not opened by a share.
 */
export function consumeShareTarget(): SharedContent | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const shared: SharedContent = {
    title: param(params, 'title'),
    text: param(params, 'text'),
    url: param(params, 'url'),
  };
  if (!shared.title && !shared.text && !shared.url) return null;

  for (const key of SHARE_KEYS) params.delete(key);
  const query = params.toString();
  window.history.replaceState(
    window.history.state,
    '',
    `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`,
  );
  return shared;
}

/** First http(s) URL in a shared text, without trailing punctuation. */
function urlFromText(text: string): string | null {
  const match = text.match(URL_IN_TEXT)?.[0];
  if (!match) return null;
  const cleaned = match.replace(/[)\]}>.,;:!?'"”’]+$/, '');
  return /^https?:/i.test(cleaned) ? cleaned : null;
}

/**
 * A link to preview. The `url` parameter is what most apps send; when only text
 * is provided it counts as a link if the whole text is one, which matches how
 * pasted text is treated.
 */
function sharedLink(shared: SharedContent): string | null {
  const direct = normalizeUrl(shared.url);
  if (direct && /^https?:/i.test(direct)) return direct;

  const wholeText = normalizeUrl(shared.text.replace(/\s+/g, ' ').trim());
  if (wholeText && /^https?:/i.test(wholeText)) {
    return urlFromText(shared.text) ?? wholeText;
  }
  return null;
}

/**
 * Creates a note from content sent by another app through the share sheet.
 * Links become normal `link` notes and are enriched in the background; other
 * content becomes a text note.
 */
export async function importSharedContent(shared: SharedContent): Promise<Note> {
  const linkUrl = sharedLink(shared);

  if (linkUrl) {
    const note = await createNote(
      buildLinkNote({
        url: linkUrl,
        title: shared.title,
        description: '',
        siteName: domainOf(linkUrl),
      }),
    );
    // The fallback preview above already points at the URL, so force the
    // metadata fetch that a pasted note would have started immediately.
    void ensureLinkPreview(note.id, { force: true });
    return note;
  }

  const { title, text } = shared;
  const content =
    title && text && !text.includes(title)
      ? `${title}\n\n${text}`
      : text || title;
  return createNote(buildTextNote(content));
}
