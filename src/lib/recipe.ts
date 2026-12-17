import { createHeadlessEditor } from '@lexical/headless';
import { $createHeadingNode } from '@lexical/rich-text';
import { $createListItemNode, $createListNode } from '@lexical/list';
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
} from 'lexical';
import { NOTE_NODES } from '../editor/nodes';
import type { Note } from '../types';

export const RECIPE_TAG = 'recipe';

export function isRecipeTag(tag: string): boolean {
  return tag.trim().toLowerCase() === RECIPE_TAG;
}

/** Recipes are reusable, so they use "cooked" instead of the done flow. */
export function isRecipeNote(note: Note): boolean {
  return note.tags.some(isRecipeTag);
}

/**
 * True while the temporary "cooked" mark is still current. The mark lasts for
 * the local day it was set; the stored timestamp stays behind afterwards so
 * suggestions can still tell how long it has been since this recipe was cooked.
 */
export function isCookedToday(note: Note, now = Date.now()): boolean {
  if (!note.cookedAt || !isRecipeNote(note)) return false;
  const cooked = new Date(note.cookedAt);
  const today = new Date(now);
  return (
    cooked.getFullYear() === today.getFullYear() &&
    cooked.getMonth() === today.getMonth() &&
    cooked.getDate() === today.getDate()
  );
}

function hint(text: string) {
  const paragraph = $createParagraphNode();
  const node = $createTextNode(text);
  node.setFormat('italic');
  paragraph.append(node);
  return paragraph;
}

/** A servings/time line with the editable values picked out in bold. */
function metaLine() {
  const paragraph = $createParagraphNode();
  const part = (text: string, bold = false) => {
    const node = $createTextNode(text);
    if (bold) node.setFormat('bold');
    paragraph.append(node);
  };
  part('Serves ');
  part('2', true);
  part('  ·  Prep ');
  part('10 min', true);
  part('  ·  Cook ');
  part('20 min', true);
  return paragraph;
}

/**
 * Append the recipe sections to the current editor. Callers either work on an
 * empty root or clear it first, so this never mixes with existing content.
 */
export function $appendRecipeTemplate(): void {
  const root = $getRoot();
  root.append(
    metaLine(),
    $createHeadingNode('h2').append($createTextNode('Photo')),
    hint('Paste or drop a photo of the dish here.'),
    $createHeadingNode('h2').append($createTextNode('Ingredients')),
  );

  const ingredients = $createListNode('check');
  const ingredient = $createListItemNode();
  ingredient.setChecked(false);
  ingredients.append(ingredient);
  root.append(ingredients);

  root.append($createHeadingNode('h2').append($createTextNode('Steps')));
  const steps = $createListNode('number');
  steps.append($createListItemNode());
  root.append(steps);

  root.append(
    $createHeadingNode('h2').append($createTextNode('Tips')),
    hint('Swaps, timings, or what to serve it with.'),
  );
}

interface SerializedNode {
  type?: string;
  text?: string;
  children?: SerializedNode[];
}

function hasContent(node: SerializedNode): boolean {
  if (node.type === 'image') return true;
  if (typeof node.text === 'string' && node.text.trim() !== '') return true;
  return Array.isArray(node.children) && node.children.some(hasContent);
}

/**
 * True only for an empty document or one made of blank paragraphs. Lists,
 * images, headings and anything else count as content so a template never
 * replaces something the user already wrote.
 */
export function isBlankNoteBody(body: string): boolean {
  if (!body.trim()) return true;
  try {
    const parsed = JSON.parse(body) as {
      root?: { children?: SerializedNode[] };
    };
    const children = parsed.root?.children;
    if (!Array.isArray(children) || children.length === 0) return true;
    return children.every(
      (node) => node.type === 'paragraph' && !hasContent(node),
    );
  } catch {
    return false;
  }
}

let template: { body: string; plain: string } | null = null;

/** Serialized recipe template, built once and reused for every note. */
export function buildRecipeTemplate(): { body: string; plain: string } {
  if (template) return template;

  const editor = createHeadlessEditor({
    namespace: 'recipe-template',
    nodes: NOTE_NODES,
    onError: (error) => {
      console.error('Could not build the recipe template', error);
    },
  });

  editor.update(
    () => {
      const root = $getRoot();
      root.clear();
      $appendRecipeTemplate();
    },
    { discrete: true },
  );

  const state = editor.getEditorState();
  template = {
    body: JSON.stringify(state.toJSON()),
    plain: state.read(() => $getRoot().getTextContent()).trim(),
  };
  return template;
}
