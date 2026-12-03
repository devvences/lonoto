import { useEffect } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $isListItemNode } from '@lexical/list';
import { mergeRegister } from '@lexical/utils';
import {
  $getNearestNodeFromDOMNode,
  COMMAND_PRIORITY_HIGH,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_SPACE_COMMAND,
} from 'lexical';
import {
  $documentChecklistProgress,
  $moveChecklistItem,
  $selectedChecklistItem,
  $toggleChecklistItem,
  type ChecklistProgress,
} from '../../lib/checklist';

/** The check-list item under a pointer event, when it hits the checkbox. */
function checklistItemFromClick(
  target: EventTarget | null,
  event: MouseEvent,
): HTMLElement | null {
  if (!(target instanceof HTMLElement) || target.tagName !== 'LI') return null;
  const parent = target.parentElement;
  if (!parent?.classList.contains('editor-checklist')) return null;

  // Ignore parent items that only contain a nested list.
  const firstChild = target.firstElementChild;
  if (
    firstChild &&
    (firstChild.tagName === 'UL' || firstChild.tagName === 'OL')
  ) {
    return null;
  }

  const rect = target.getBoundingClientRect();
  const before = window.getComputedStyle(target, '::before');
  const boxWidth = Number.parseFloat(before.width) || 0;
  const boxLeft = Number.parseFloat(before.left) || 0;
  const pointerType = (event as PointerEvent).pointerType;
  const pad = pointerType === 'touch' ? 32 : 0;
  const start = rect.left + boxLeft - pad;
  const end = rect.left + boxLeft + boxWidth + pad;
  return event.clientX >= start && event.clientX <= end ? target : null;
}

/** The check-list item that currently has keyboard focus. */
function focusedChecklistItem(): HTMLElement | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active.tagName !== 'LI') return null;
  return active.parentElement?.classList.contains('editor-checklist')
    ? active
    : null;
}

interface ChecklistBehaviorPluginProps {
  onProgress?: (progress: ChecklistProgress) => void;
}

/**
 * Check-list improvements on top of Lexical's built-in plugin: toggling an item
 * keeps unchecked items above checked ones, and Alt + Arrow keys reorder the
 * current item.
 */
export default function ChecklistBehaviorPlugin({
  onProgress,
}: ChecklistBehaviorPluginProps) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    const toggleItem = (dom: HTMLElement) => {
      let key: string | null = null;
      dom.focus();
      editor.update(
        () => {
          const node = $getNearestNodeFromDOMNode(dom);
          if (!$isListItemNode(node)) return;
          key = node.getKey();
          $toggleChecklistItem(node);
        },
        {
          discrete: true,
          onUpdate: () => {
            if (!key) return;
            const element = editor.getElementByKey(key);
            if (element instanceof HTMLElement) element.focus();
          },
        },
      );
    };

    const handleClick = (event: MouseEvent) => {
      const item = checklistItemFromClick(event.target, event);
      if (!item) return;
      // Lexical listens on the bubble phase; run first and handle it ourselves
      // so the toggle and the reorder happen in a single update.
      event.preventDefault();
      event.stopImmediatePropagation();
      toggleItem(item);
    };

    const handleSpace = (event: KeyboardEvent): boolean => {
      const item = focusedChecklistItem();
      if (!item) return false;
      event.preventDefault();
      toggleItem(item);
      return true;
    };

    const moveSelected = (direction: -1 | 1): boolean => {
      let moved = false;
      editor.update(() => {
        const item = $selectedChecklistItem();
        if (item) moved = $moveChecklistItem(item, direction);
      });
      return moved;
    };

    const handleMove = (direction: -1 | 1) => (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return false;
      }
      const moved = moveSelected(direction);
      if (moved) event.preventDefault();
      return moved;
    };

    return mergeRegister(
      editor.registerRootListener((rootElement, previousRootElement) => {
        previousRootElement?.removeEventListener('click', handleClick, true);
        rootElement?.addEventListener('click', handleClick, true);
      }),
      editor.registerCommand(
        KEY_SPACE_COMMAND,
        handleSpace,
        COMMAND_PRIORITY_HIGH,
      ),
      editor.registerCommand(
        KEY_ARROW_UP_COMMAND,
        handleMove(-1),
        COMMAND_PRIORITY_HIGH,
      ),
      editor.registerCommand(
        KEY_ARROW_DOWN_COMMAND,
        handleMove(1),
        COMMAND_PRIORITY_HIGH,
      ),
    );
  }, [editor]);

  useEffect(() => {
    if (!onProgress) return;
    const report = (state = editor.getEditorState()) => {
      onProgress(state.read(() => $documentChecklistProgress()));
    };
    report();
    return editor.registerUpdateListener(({ editorState }) => report(editorState));
  }, [editor, onProgress]);

  return null;
}
