import type { Note } from '../types';
import { normalizeUrl } from './url';

const URL_IN_TEXT = /https?:\/\/[^\s<>"'`]+/gi;
const ABBREVIATIONS = /^(e\.g|i\.e|etc|vs|mr|ms|mrs|dr|st)$/i;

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
