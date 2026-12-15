import { createHeadlessEditor } from '@lexical/headless';
import {
  $createParagraphNode,
  $getRoot,
  $isParagraphNode,
  type ParagraphNode,
} from 'lexical';
import { normalizeUrl } from './url';
import { NOTE_NODES } from '../editor/nodes';
import {
  $createLinkPreviewNode,
  $isLinkPreviewNode,
  type LinkPreviewInit,
  type LinkPreviewStatus,
} from '../editor/nodes/LinkPreviewNode';
import type { LinkPreview } from '../types';

const EMPTY_BODY = JSON.stringify({
  root: {
    children: [
      {
        children: [],
        direction: null,
        format: '',
        indent: 0,
        type: 'paragraph',
        version: 1,
        textFormat: 0,
        textStyle: '',
      },
    ],
    direction: null,
    format: '',
    indent: 0,
    type: 'root',
    version: 1,
  },
});

/** Lexical refuses to load an editor state whose root has no children. */
function hasContent(body: string): boolean {
  if (!body.trim()) return false;
  try {
    const parsed = JSON.parse(body) as {
      root?: { children?: unknown[] };
    };
    return Array.isArray(parsed.root?.children)
      ? parsed.root.children.length > 0
      : false;
  } catch {
    return false;
  }
}

interface SerializedPreviewNode {
  type?: string;
  url?: string;
  title?: string;
  description?: string;
  siteName?: string;
  image?: string;
  status?: LinkPreviewStatus;
}

function readPreviewNodes(
  body: string,
): SerializedPreviewNode[] {
  if (!body.trim()) return [];
  try {
    const parsed = JSON.parse(body) as {
      root?: { children?: SerializedPreviewNode[] };
    };
    const children = parsed.root?.children;
    if (!Array.isArray(children)) return [];
    return children.filter((node) => node.type === 'linkPreview');
  } catch {
    return [];
  }
}

/** URLs that already have a preview block in the body. */
export function linkPreviewUrls(body: string): string[] {
  return readPreviewNodes(body)
    .map((node) => node.url)
    .filter((url): url is string => Boolean(url));
}

/** Preview blocks whose metadata still has to be read. */
export function pendingLinkPreviewUrls(body: string): string[] {
  return readPreviewNodes(body)
    .filter((node) => (node.status ?? 'ready') === 'loading')
    .map((node) => node.url)
    .filter((url): url is string => Boolean(url));
}

export function linkPreviewsFromBody(body: string): LinkPreview[] {
  return readPreviewNodes(body).map((node) => ({
    url: node.url ?? '',
    title: node.title ?? '',
    description: node.description ?? '',
    siteName: node.siteName ?? '',
    image: node.image,
  }));
}

function headlessEditor() {
  return createHeadlessEditor({
    namespace: 'link-previews',
    nodes: NOTE_NODES,
    onError: (error) => {
      console.error('Could not edit the link previews', error);
    },
  });
}

function serialize(
  editor: ReturnType<typeof headlessEditor>,
): { body: string; plain: string } {
  const state = editor.getEditorState();
  return {
    body: JSON.stringify(state.toJSON()),
    plain: state.read(() => $getRoot().getTextContent()).trim(),
  };
}

function load(editor: ReturnType<typeof headlessEditor>, body: string): void {
  const source = hasContent(body) ? body : EMPTY_BODY;
  try {
    editor.setEditorState(editor.parseEditorState(source));
  } catch {
    editor.update(
      () => {
        const root = $getRoot();
        if (root.getChildrenSize() === 0) root.append($createParagraphNode());
      },
      { discrete: true },
    );
  }
}

/**
 * Append preview blocks for URLs that do not have one yet, keeping the note
 * body intact. Used when the `link` tag is added and when another link is
 * added to a link note.
 */
export function appendLinkPreviews(
  body: string,
  previews: readonly LinkPreviewInit[],
): { body: string; plain: string; added: string[] } {
  const existing = new Set(linkPreviewUrls(body));
  const fresh = previews.filter((preview) => {
    if (!preview.url || existing.has(preview.url)) return false;
    existing.add(preview.url);
    return true;
  });

  if (fresh.length === 0) {
    return { body, plain: '', added: [] };
  }

  const editor = headlessEditor();
  load(editor, body);
  editor.update(
    () => {
      const root = $getRoot();
      for (const preview of fresh) {
        root.append($createLinkPreviewNode(preview));
      }
      // Leave a place to keep writing after the last preview.
      root.append($createParagraphNode());
    },
    { discrete: true },
  );

  return { ...serialize(editor), added: fresh.map((p) => p.url) };
}

/**
 * Fill in the metadata for preview blocks that are still loading. Edited or
 * ready previews are left untouched so a fetch cannot overwrite the user's
 * own text. Other edits made to the note meanwhile are preserved as well.
 */
export function updateLinkPreviewNodes(
  body: string,
  previews: readonly LinkPreview[],
  status: LinkPreviewStatus = 'ready',
): { body: string; plain: string; updated: number } {
  const byUrl = new Map(previews.map((preview) => [preview.url, preview]));
  if (byUrl.size === 0) return { body, plain: '', updated: 0 };

  const editor = headlessEditor();
  load(editor, body);
  let updated = 0;
  editor.update(
    () => {
      const root = $getRoot();
      for (const node of root.getChildren()) {
        if (!$isLinkPreviewNode(node)) continue;
        if (node.getStatus() !== 'loading') continue;
        const preview = byUrl.get(node.getUrl());
        if (!preview) continue;
        node.setPreview(preview, status);
        updated += 1;
      }
    },
    { discrete: true },
  );

  if (updated === 0) return { body, plain: '', updated };
  return { ...serialize(editor), updated };
}

/** Mark preview blocks as failed so the editor offers a retry instead of spinning. */
export function markLinkPreviewsFailed(
  body: string,
  urls: readonly string[],
): { body: string; plain: string } {
  const wanted = new Set(urls);
  const editor = headlessEditor();
  load(editor, body);
  editor.update(
    () => {
      for (const node of $getRoot().getChildren()) {
        if (!$isLinkPreviewNode(node)) continue;
        if (node.getStatus() !== 'loading') continue;
        if (wanted.has(node.getUrl())) node.markError();
      }
    },
    { discrete: true },
  );
  return serialize(editor);
}
