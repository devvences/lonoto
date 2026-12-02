import { createHeadlessEditor } from '@lexical/headless';
import { $createLinkNode } from '@lexical/link';
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
} from 'lexical';
import { NOTE_NODES } from '../editor/nodes';
import { $createImageNode } from '../editor/nodes/ImageNode';
import { prepareImage, type CompressedImage } from './image';
import { domainOf, normalizeUrl } from './url';
import type { LinkPreview } from '../types';

/** A note payload built from something the user pasted. */
export interface PastedNote {
  title: string;
  body: string;
  plain: string;
  tags: string[];
  link?: LinkPreview;
}

export interface LinkMetadata {
  url: string;
  title: string;
  description: string;
  siteName: string;
  image?: string;
}

const TITLE_LIMIT = 140;
const META_TIMEOUT = 5000;
const META_PROXY = 'https://api.microlink.io/';

function shortenTitle(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= TITLE_LIMIT) return trimmed;
  return `${trimmed.slice(0, TITLE_LIMIT - 1).trimEnd()}…`;
}

function displayUrl(url: string): string {
  const stripped = url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  return stripped.length > 100 ? `${stripped.slice(0, 99)}…` : stripped;
}

function serializeNote(build: () => void): string {
  const editor = createHeadlessEditor({
    namespace: 'pasted-note',
    nodes: NOTE_NODES,
    onError: (error) => {
      console.error('Could not build the pasted note', error);
    },
  });

  editor.update(
    () => {
      const root = $getRoot();
      root.clear();
      build();
    },
    { discrete: true },
  );

  return JSON.stringify(editor.getEditorState().toJSON());
}

/** Split pasted text into the title and the remaining body text. */
function splitText(text: string): { title: string; body: string } {
  const normalized = text.replace(/\r\n?/g, '\n').trim();
  const lines = normalized.split('\n');
  const firstIndex = lines.findIndex((line) => line.trim() !== '');
  if (firstIndex === -1) return { title: '', body: '' };

  const firstLine = lines[firstIndex].trim();
  const rest = lines.slice(firstIndex + 1).join('\n').trim();
  const title = shortenTitle(firstLine);

  // When the first line was shortened, keep the whole text in the body so no
  // characters are lost.
  return {
    title,
    body: firstLine.length > TITLE_LIMIT ? normalized : rest,
  };
}

export function buildTextNote(text: string): PastedNote {
  const { title, body } = splitText(text);
  const paragraphs = body
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const bodyJson = serializeNote(() => {
    for (const line of paragraphs) {
      $getRoot().append(
        $createParagraphNode().append($createTextNode(line)),
      );
    }
  });

  return {
    title,
    body: bodyJson,
    plain: paragraphs.join('\n'),
    tags: [],
  };
}

export function buildLinkNote(metadata: LinkMetadata): PastedNote {
  const label = metadata.title.trim() || displayUrl(metadata.url);
  const bodyJson = serializeNote(() => {
    const link = $createLinkNode(metadata.url);
    link.append($createTextNode(displayUrl(metadata.url)));
    $getRoot().append($createParagraphNode().append(link));

    if (metadata.description) {
      $getRoot().append(
        $createParagraphNode().append($createTextNode(metadata.description)),
      );
    }
  });

  return {
    title: shortenTitle(label),
    body: bodyJson,
    plain: [label, metadata.description, metadata.siteName, metadata.url]
      .filter(Boolean)
      .join('\n'),
    tags: ['link'],
    link: {
      url: metadata.url,
      title: label.slice(0, 300),
      description: metadata.description,
      siteName: metadata.siteName,
      image: metadata.image,
    },
  };
}

export async function buildImageNote(files: File[]): Promise<PastedNote> {
  const images: CompressedImage[] = [];
  for (const file of files) {
    const prepared = await prepareImage(file);
    if (/^(image|blob|clipboard|untitled|screenshot)$/i.test(prepared.alt)) {
      prepared.alt =
        images.length === 0 ? 'Pasted image' : `Pasted image ${images.length + 1}`;
    }
    images.push(prepared);
  }

  const title =
    images.length === 1
      ? shortenTitle(images[0].alt) || 'Pasted image'
      : 'Pasted images';

  const bodyJson = serializeNote(() => {
    for (const image of images) {
      $getRoot().append($createImageNode(image.src, image.alt));
      $getRoot().append($createParagraphNode());
    }
  });

  return {
    title,
    body: bodyJson,
    plain: images.map((image) => image.alt).filter(Boolean).join('\n'),
    tags: [],
  };
}

function metaContent(doc: Document, selector: string): string {
  return doc.querySelector(selector)?.getAttribute('content')?.trim() ?? '';
}

function cleanText(value: unknown, limit: number): string {
  return typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, limit)
    : '';
}

/** Turn a possibly relative image reference into an absolute http(s) URL. */
function absoluteHttpUrl(value: string, base?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = base ? new URL(value, base) : new URL(value);
    return /^https?:$/i.test(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function parseHtmlMetadata(
  html: string,
  url: string,
  baseUrl: string,
  fallbackTitle: string,
): LinkMetadata {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const title =
    metaContent(doc, 'meta[property="og:title"]') ||
    metaContent(doc, 'meta[name="twitter:title"]') ||
    doc.querySelector('title')?.textContent?.trim() ||
    fallbackTitle;
  const description =
    metaContent(doc, 'meta[property="og:description"]') ||
    metaContent(doc, 'meta[name="description"]') ||
    metaContent(doc, 'meta[name="twitter:description"]');
  const siteName =
    metaContent(doc, 'meta[property="og:site_name"]') ||
    metaContent(doc, 'meta[name="application-name"]');
  const image =
    metaContent(doc, 'meta[property="og:image:secure_url"]') ||
    metaContent(doc, 'meta[property="og:image"]') ||
    metaContent(doc, 'meta[name="twitter:image"]') ||
    metaContent(doc, 'meta[name="twitter:image:src"]');

  return {
    url,
    title: cleanText(title, 300),
    description: cleanText(description, 500),
    siteName: cleanText(siteName, 120) || domainOf(url),
    image: absoluteHttpUrl(image, baseUrl),
  };
}

async function fetchDirectMetadata(
  url: string,
  fallbackTitle: string,
): Promise<LinkMetadata | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), META_TIMEOUT);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      credentials: 'omit',
      redirect: 'follow',
    });
    const contentType = response.headers.get('content-type') ?? '';
    if (!response.ok || !contentType.includes('html')) return null;
    return parseHtmlMetadata(
      await response.text(),
      url,
      response.url || url,
      fallbackTitle,
    );
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Most sites block cross-origin reads, so the direct fetch usually fails. Fall
 * back to a metadata service that fetches the page server-side and returns the
 * Open Graph fields as JSON.
 */
async function fetchProxyMetadata(
  url: string,
  fallbackTitle: string,
): Promise<LinkMetadata | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), META_TIMEOUT + 2000);
  try {
    const response = await fetch(
      `${META_PROXY}?url=${encodeURIComponent(url)}`,
      { signal: controller.signal, credentials: 'omit' },
    );
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      status?: string;
      data?: {
        title?: unknown;
        description?: unknown;
        publisher?: unknown;
        image?: { url?: unknown } | null;
      };
    };
    if (payload.status !== 'success' || !payload.data) return null;

    const data = payload.data;
    const image =
      data.image && typeof data.image.url === 'string'
        ? absoluteHttpUrl(data.image.url)
        : undefined;

    return {
      url,
      title: cleanText(data.title, 300) || fallbackTitle,
      description: cleanText(data.description, 500),
      siteName: cleanText(data.publisher, 120) || domainOf(url),
      image,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Read Open Graph / standard meta tags for a pasted link. Tries the page
 * directly first (works for CORS-enabled sites) and then a metadata proxy.
 * Callers should keep a URL-only fallback for when both fail.
 */
export async function fetchLinkMetadata(
  url: string,
  fallbackTitle = '',
): Promise<LinkMetadata> {
  const fallback: LinkMetadata = {
    url,
    title: cleanText(fallbackTitle, 300),
    description: '',
    siteName: domainOf(url),
  };

  if (!/^https?:/i.test(url)) return fallback;

  const direct = await fetchDirectMetadata(url, fallback.title);
  if (direct && (direct.title || direct.description || direct.image)) {
    return direct;
  }

  const proxied = await fetchProxyMetadata(url, fallback.title);
  if (proxied && (proxied.title || proxied.description || proxied.image)) {
    return proxied;
  }

  return fallback;
}

export interface PastedAnchor {
  url: string;
  title: string;
}

/** Read the first link from copied HTML, if there is one. */
export function anchorFromHtml(html: string): PastedAnchor | null {
  if (!html) return null;
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const anchor = doc.querySelector('a[href]');
    const href = anchor?.getAttribute('href')?.trim();
    const url = href ? normalizeUrl(href) : null;
    if (!url) return null;
    return { url, title: anchor?.textContent?.trim() ?? '' };
  } catch {
    return null;
  }
}
