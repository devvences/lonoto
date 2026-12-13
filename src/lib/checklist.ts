import {
  $isListItemNode,
  $isListNode,
  type ListItemNode,
  type ListNode,
} from '@lexical/list';
import { $findMatchingParent } from '@lexical/utils';
import { $getRoot, $getSelection, $isRangeSelection } from 'lexical';

export interface ChecklistProgress {
  total: number;
  checked: number;
}

/** Count the items of a check list, including nested check lists. */
export function $checklistProgress(list: ListNode): ChecklistProgress {
  let total = 0;
  let checked = 0;

  for (const item of list.getChildren()) {
    if (!$isListItemNode(item)) continue;
    total += 1;
    if (item.getChecked()) checked += 1;

    for (const child of item.getChildren()) {
      if ($isListNode(child) && child.getListType() === 'check') {
        const nested = $checklistProgress(child);
        total += nested.total;
        checked += nested.checked;
      }
    }
  }

  return { total, checked };
}

/** Count every check list in the document. */
export function $documentChecklistProgress(): ChecklistProgress {
  let total = 0;
  let checked = 0;

  for (const child of $getRoot().getChildren()) {
    if ($isListNode(child) && child.getListType() === 'check') {
      const progress = $checklistProgress(child);
      total += progress.total;
      checked += progress.checked;
    }
  }

  return { total, checked };
}

/**
 * Keep unchecked items above checked ones while preserving the order inside
 * each group. Only moves nodes when the list is actually out of order, so
 * checking the last item does not create a pointless history entry.
 */
export function $sortChecklistItems(list: ListNode): void {
  const items = list.getChildren().filter($isListItemNode);
  const sorted = [
    ...items.filter((item) => !item.getChecked()),
    ...items.filter((item) => item.getChecked()),
  ];
  if (sorted.every((item, index) => item === items[index])) return;
  for (const item of sorted) list.append(item);
}

/**
 * Toggle an item and, when it belongs to a check list, move it to the right
 * group: checked items drop below unchecked ones, unchecked items rise above
 * checked ones.
 */
export function $toggleChecklistItem(item: ListItemNode): void {
  const parent = item.getParent();
  const list =
    $isListNode(parent) && parent.getListType() === 'check' ? parent : null;
  item.toggleChecked();
  if (list) $sortChecklistItems(list);
}

/** The check-list item containing the current caret, if there is one. */
export function $selectedChecklistItem(): ListItemNode | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return null;
  const item = $findMatchingParent(
    selection.anchor.getNode(),
    $isListItemNode,
  );
  if (!item) return null;
  const parent = item.getParent();
  return $isListNode(parent) && parent.getListType() === 'check' ? item : null;
}

/** Move the selected item one place up (-1) or down (1) inside its list. */
export function $moveChecklistItem(
  item: ListItemNode,
  direction: -1 | 1,
): boolean {
  const parent = item.getParent();
  if (!$isListNode(parent) || parent.getListType() !== 'check') return false;

  const items = parent.getChildren().filter($isListItemNode);
  const index = items.indexOf(item);
  const target = items[index + direction];
  if (index === -1 || !target) return false;

  if (direction < 0) target.insertBefore(item);
  else target.insertAfter(item);
  return true;
}

/**
 * Every check-list item in document order, including nested check lists. The
 * board uses the same order when it records which item was tapped, so the
 * editor can put the caret on that exact item.
 */
export function $collectChecklistItems(): ListItemNode[] {
  const items: ListItemNode[] = [];

  const walk = (list: ListNode) => {
    for (const child of list.getChildren()) {
      if (!$isListItemNode(child)) continue;
      items.push(child);
      for (const nested of child.getChildren()) {
        if ($isListNode(nested) && nested.getListType() === 'check') {
          walk(nested);
        }
      }
    }
  };

  for (const child of $getRoot().getChildren()) {
    if ($isListNode(child) && child.getListType() === 'check') walk(child);
  }
  return items;
}
