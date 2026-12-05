import {
  $createListItemNode,
  $createListNode,
  type ListType,
} from '@lexical/list';
import { $createHeadingNode } from '@lexical/rich-text';
import { $createTextNode, $getRoot } from 'lexical';

/**
 * A lightweight, serializable skeleton extracted from a note. The suggestion
 * panel uses it to offer "use this structure" without copying the whole note.
 */
export interface OutlineItem {
  type: 'heading' | 'check' | 'number' | 'bullet';
  text: string;
  /** Heading level when `type` is `heading`. */
  headingTag?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
}

interface SerializedNode {
  type?: string;
  text?: string;
  tag?: string;
  listType?: string;
  children?: SerializedNode[];
}

function plainText(node: SerializedNode): string {
  const parts: string[] = [];
  const walk = (current: SerializedNode) => {
    if (typeof current.text === 'string') parts.push(current.text);
    if (Array.isArray(current.children)) current.children.forEach(walk);
  };
  walk(node);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function normalizeHeadingTag(tag: string | undefined): OutlineItem['headingTag'] {
  return tag === 'h1' ||
    tag === 'h2' ||
    tag === 'h3' ||
    tag === 'h4' ||
    tag === 'h5' ||
    tag === 'h6'
    ? tag
    : 'h3';
}

function normalizeListType(value: string | undefined): ListType | null {
  if (value === 'check') return 'check';
  if (value === 'number') return 'number';
  if (value === 'bullet') return 'bullet';
  return null;
}

/**
 * Read headings and list items from a serialized Lexical body. Paragraphs,
 * images and formatting are intentionally ignored: the goal is a reusable
 * skeleton, not a copy of the source note.
 */
export function extractOutline(body: string, maxItems = 18): OutlineItem[] {
  if (!body.trim()) return [];
  let parsed: { root?: { children?: SerializedNode[] } };
  try {
    parsed = JSON.parse(body) as typeof parsed;
  } catch {
    return [];
  }

  const children = parsed.root?.children;
  if (!Array.isArray(children)) return [];

  const items: OutlineItem[] = [];
  const push = (item: OutlineItem) => {
    if (items.length >= maxItems) return;
    if (!item.text) return;
    items.push(item);
  };

  const walk = (nodes: SerializedNode[]) => {
    for (const node of nodes) {
      if (items.length >= maxItems) return;

      if (node.type === 'heading') {
        push({
          type: 'heading',
          text: plainText(node).slice(0, 160),
          headingTag: normalizeHeadingTag(node.tag),
        });
        continue;
      }

      if (node.type === 'list') {
        const listType = normalizeListType(node.listType);
        if (listType && Array.isArray(node.children)) {
          for (const item of node.children) {
            if (item.type !== 'listitem') continue;
            const text = plainText(item).slice(0, 220);
            if (!text) continue;
            push({
              type: listType === 'check' ? 'check' : listType === 'number' ? 'number' : 'bullet',
              text,
            });
          }
        }
        continue;
      }

      // Look inside quotes and other containers for nested structure.
      if (Array.isArray(node.children)) walk(node.children);
    }
  };

  walk(children);
  return items;
}

/**
 * Insert an extracted outline at the end of the current editor. Checklist
 * items start unchecked so the skeleton is ready to fill in. Call inside a
 * Lexical `editor.update()`.
 */
export function $appendOutline(items: readonly OutlineItem[]): void {
  if (items.length === 0) return;
  const root = $getRoot();

  let currentListType: ListType | null = null;
  let currentList: ReturnType<typeof $createListNode> | null = null;

  for (const item of items) {
    if (item.type === 'heading') {
      currentListType = null;
      currentList = null;
      root.append(
        $createHeadingNode(item.headingTag ?? 'h3').append(
          $createTextNode(item.text),
        ),
      );
      continue;
    }

    const listType: ListType =
      item.type === 'check' ? 'check' : item.type === 'number' ? 'number' : 'bullet';
    if (!currentList || currentListType !== listType) {
      currentList = $createListNode(listType);
      currentListType = listType;
      root.append(currentList);
    }

    const listItem = $createListItemNode();
    if (listType === 'check') listItem.setChecked(false);
    listItem.append($createTextNode(item.text));
    currentList.append(listItem);
  }
}
