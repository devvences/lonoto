import { useEffect } from 'react';
import { normalizeText } from '../lib/text';

const HIGHLIGHT_NAME = 'note-search-match';

/** Card regions whose text is part of the note (not metadata or buttons). */
const SEARCHABLE_SELECTOR = [
  '.note-card .note-card-title',
  '.note-card .note-link-preview',
  '.note-card .note-preview-content',
  '.note-card .note-preview-fallback',
  '.note-card .note-tag-chip',
].join(', ');

/**
 * Build a normalized copy of a text node plus a map from each normalized
 * character back to its original offset. `normalizeText` strips accents and
 * lowercases, both of which can change the string length.
 */
function normalizeWithMap(text: string): {
  normalized: string;
  offsets: number[];
} {
  let normalized = '';
  const offsets: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    const folded = normalizeText(text[index]);
    for (let offset = 0; offset < folded.length; offset += 1) {
      normalized += folded[offset];
      offsets.push(index);
    }
  }
  return { normalized, offsets };
}

function rangesInTextNode(node: Text, tokens: readonly string[]): Range[] {
  const text = node.data;
  if (!text) return [];
  const { normalized, offsets } = normalizeWithMap(text);
  if (!normalized) return [];

  const ranges: Range[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    if (!token) continue;
    let from = 0;
    while (from <= normalized.length - token.length) {
      const at = normalized.indexOf(token, from);
      if (at === -1) break;
      const start = offsets[at];
      const end = offsets[at + token.length - 1] + 1;
      const key = `${start}:${end}`;
      if (!seen.has(key)) {
        seen.add(key);
        const range = document.createRange();
        range.setStart(node, start);
        range.setEnd(node, end);
        ranges.push(range);
      }
      from = at + Math.max(1, token.length);
    }
  }
  return ranges;
}

function collectRanges(tokens: readonly string[]): Range[] {
  const ranges: Range[] = [];
  document
    .querySelectorAll<HTMLElement>(SEARCHABLE_SELECTOR)
    .forEach((root) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        if (node instanceof Text) {
          ranges.push(...rangesInTextNode(node, tokens));
        }
        node = walker.nextNode();
      }
    });
  return ranges;
}

/**
 * Paint search matches over the board without touching the rendered note DOM.
 * The CSS Custom Highlight API fits Lexical's read-only previews: ranges are
 * drawn by the browser and unmount cleanly when the query changes.
 */
export function useSearchHighlights(tokens: readonly string[]): void {
  const key = tokens.join('\u0000');

  useEffect(() => {
    if (
      typeof CSS === 'undefined' ||
      !('highlights' in CSS) ||
      typeof Highlight === 'undefined'
    ) {
      return;
    }
    const registry = CSS.highlights;
    const tokenList = key ? key.split('\u0000') : [];
    let frame = 0;
    let observer: MutationObserver | null = null;
    let timeout = 0;

    const paint = () => {
      registry.delete(HIGHLIGHT_NAME);
      if (tokenList.length === 0) return;
      const ranges = collectRanges(tokenList);
      if (ranges.length > 0) {
        registry.set(HIGHLIGHT_NAME, new Highlight(...ranges));
      }
    };

    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        paint();
      });
    };

    paint();
    // Lexical previews mount a few frames after the board renders, and live
    // query results can arrive later still. Repaint as the cards settle.
    observer = new MutationObserver(schedule);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    timeout = window.setTimeout(() => {
      observer?.disconnect();
      observer = null;
    }, 5000);

    return () => {
      registry.delete(HIGHLIGHT_NAME);
      observer?.disconnect();
      window.clearTimeout(timeout);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [key]);
}
