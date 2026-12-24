import { uid } from './id';
import { normalizeTags } from './tags';

export const CHECKLIST_TAG = 'checklist';
export const IMAGE_TAG = 'image';

export function isTypeTag(tag: string): boolean {
  const key = tag.trim().toLowerCase();
  return key === CHECKLIST_TAG || key === IMAGE_TAG;
}

interface SerializedNode {
  type?: string;
  text?: string;
  checked?: boolean;
  listType?: string;
  children?: SerializedNode[];
  src?: string;
  format?: unknown;
  style?: unknown;
  [key: string]: unknown;
}

export interface ChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

function parseRoot(body: string): SerializedNode[] | null {
  if (!body.trim()) return null;
  try {
    const parsed = JSON.parse(body) as { root?: SerializedNode };
    const children = parsed?.root?.children;
    return Array.isArray(children) ? children : null;
  } catch {
    return null;
  }
}

function textContent(node: SerializedNode): string {
  if (typeof node.text === 'string') return node.text;
  if (!Array.isArray(node.children)) return '';
  return node.children.map(textContent).join('');
}

function contentFlags(children: SerializedNode[]): {
  checklist: boolean;
  image: boolean;
} {
  let checklist = false;
  let image = false;
  const visit = (node: SerializedNode) => {
    if (node.type === 'list' && node.listType === 'check') checklist = true;
    if (node.type === 'image' && typeof node.src === 'string' && node.src) {
      image = true;
    }
    if (Array.isArray(node.children)) node.children.forEach(visit);
  };
  children.forEach(visit);
  return { checklist, image };
}

/**
 * Type tags derived from the note's actual content. They are kept in sync as
 * the body changes, so filtering the board by `checklist` or `image` works
 * without asking the user to remember a second tag.
 */
export function typeTagsForBody(body: string): string[] {
  const children = parseRoot(body);
  if (!children) return [];
  const flags = contentFlags(children);
  const tags: string[] = [];
  if (flags.checklist) tags.push(CHECKLIST_TAG);
  if (flags.image) tags.push(IMAGE_TAG);
  return tags;
}

export function sameTags(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((tag, index) => tag === b[index]);
}

/**
 * Add whichever type tags are missing, keeping every existing tag and its
 * order. Used for one-time migration, samples and imported backups.
 */
export function addMissingTypeTags(
  tags: readonly string[],
  body: string,
): string[] {
  const existing = normalizeTags(tags);
  const missing = typeTagsForBody(body).filter(
    (tag) => !existing.includes(tag),
  );
  return missing.length > 0 ? normalizeTags([...existing, ...missing]) : existing;
}

/**
 * Reconcile content-derived type tags with the edited body. Existing tags
 * keep their order; type tags are appended only when the content has them.
 */
export function syncTypeTags(
  tags: readonly string[],
  body: string,
): string[] {
  const expected = new Set(typeTagsForBody(body));
  const kept = normalizeTags(tags).filter(
    (tag) => !isTypeTag(tag) || expected.has(tag),
  );
  return normalizeTags([...kept, ...expected]);
}

/**
 * A checklist-only note stored in Lexical's normal JSON format, as a flat list
 * of plain items. Rich/inline formatting or nested lists return null so those
 * notes stay on the full Lexical editor instead of being flattened.
 */
export function parseChecklistOnly(body: string): ChecklistItem[] | null {
  const children = parseRoot(body);
  if (!children) return null;

  let sawChecklist = false;
  const items: ChecklistItem[] = [];

  for (const child of children) {
    if (child.type === 'paragraph') {
      // Lexical adds an empty trailing paragraph or blank spacer paragraphs.
      if (textContent(child).trim() === '') continue;
      return null;
    }
    if (child.type !== 'list' || child.listType !== 'check') return null;

    sawChecklist = true;
    const listItems = Array.isArray(child.children) ? child.children : [];
    for (const listItem of listItems) {
      if (listItem.type !== 'listitem') return null;
      const inline = Array.isArray(listItem.children) ? listItem.children : [];
      let text = '';
      for (const node of inline) {
        if (node.type !== 'text' || typeof node.text !== 'string') return null;
        if (
          (typeof node.format === 'number' && node.format !== 0) ||
          (typeof node.style === 'string' && node.style !== '')
        ) {
          return null;
        }
        text += node.text;
      }
      items.push({
        id: uid(),
        text,
        checked: listItem.checked === true,
      });
    }
  }

  return sawChecklist ? items : null;
}

/** Serialize checklist items into the same body format the Lexical editor uses. */
export function serializeChecklistBody(items: readonly ChecklistItem[]): string {
  const listItems = items.map((item, index) => ({
    children: item.text
      ? [
          {
            detail: 0,
            format: 0,
            mode: 'normal',
            style: '',
            text: item.text,
            type: 'text',
            version: 1,
          },
        ]
      : [],
    direction: null,
    format: '',
    indent: 0,
    type: 'listitem',
    version: 1,
    checked: item.checked,
    value: index + 1,
  }));

  return JSON.stringify({
    root: {
      children: [
        {
          children: listItems,
          direction: null,
          format: '',
          indent: 0,
          type: 'list',
          version: 1,
          listType: 'check',
          start: 1,
          tag: 'ul',
        },
      ],
      direction: null,
      format: '',
      indent: 0,
      type: 'root',
      version: 1,
    },
  });
}

export function checklistPlain(items: readonly ChecklistItem[]): string {
  return items
    .map((item) => item.text.trim())
    .filter(Boolean)
    .join('\n');
}
