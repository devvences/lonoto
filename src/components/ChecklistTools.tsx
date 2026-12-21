import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Button,
  IconButton,
  Stack,
  TextField,
  Tooltip,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import TaskAltRoundedIcon from '@mui/icons-material/TaskAltRounded';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  $createListItemNode,
  $createListNode,
  $isListItemNode,
  $isListNode,
  type ListNode,
} from '@lexical/list';
import {
  $createTextNode,
  $getRoot,
  $isParagraphNode,
  type EditorState,
} from 'lexical';
import { $checklistProgress } from '../lib/checklist';

interface ChecklistInfo {
  hasChecklist: boolean;
  checklistOnly: boolean;
  checkedCount: number;
  totalCount: number;
  allChecked: boolean;
}

function readInfo(state: EditorState): ChecklistInfo {
  return state.read(() => {
    const root = $getRoot();
    let hasChecklist = false;
    let checkedCount = 0;
    let totalCount = 0;
    let onlyChecklist = true;

    for (const child of root.getChildren()) {
      if ($isListNode(child) && child.getListType() === 'check') {
        hasChecklist = true;
        const progress = $checklistProgress(child);
        checkedCount += progress.checked;
        totalCount += progress.total;
      } else if ($isParagraphNode(child)) {
        // A trailing empty paragraph is just how Lexical pads the document.
        if (child.getTextContent().trim() !== '') onlyChecklist = false;
      } else {
        onlyChecklist = false;
      }
    }

    return {
      hasChecklist,
      checkedCount,
      totalCount,
      allChecked: totalCount > 0 && checkedCount === totalCount,
      checklistOnly: hasChecklist && onlyChecklist,
    };
  });
}

function sameInfo(a: ChecklistInfo, b: ChecklistInfo): boolean {
  return (
    a.hasChecklist === b.hasChecklist &&
    a.checklistOnly === b.checklistOnly &&
    a.checkedCount === b.checkedCount &&
    a.totalCount === b.totalCount &&
    a.allChecked === b.allChecked
  );
}

interface ChecklistToolsProps {
  onChange: (body: string, plain: string) => void;
  onMarkDone?: () => void;
  done?: boolean;
  doneLabel?: string;
  /** Board cards hide checked items by default to keep the card compact. */
  checkedCollapsed?: boolean;
  onToggleChecked?: () => void;
}

/**
 * Inline checklist affordances for the board card. Rendered inside the
 * composer so edits go through the same Lexical state the preview shows.
 * The preview positions the row under the last checklist.
 */
export default function ChecklistTools({
  onChange,
  onMarkDone,
  done = false,
  doneLabel = 'Mark as done',
  checkedCollapsed = false,
  onToggleChecked,
}: ChecklistToolsProps) {
  const [editor] = useLexicalComposerContext();
  const [info, setInfo] = useState<ChecklistInfo>(() =>
    readInfo(editor.getEditorState()),
  );
  const [draft, setDraft] = useState('');
  // The ref mirrors the input so a blur followed by a click (which would
  // otherwise both fire with the same closure) only adds the item once.
  const draftRef = useRef('');
  const inputRef = useRef<HTMLInputElement>(null);

  const updateDraft = (value: string) => {
    draftRef.current = value;
    setDraft(value);
  };

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      const next = readInfo(editorState);
      setInfo((previous) => (sameInfo(previous, next) ? previous : next));
    });
  }, [editor]);

  const commit = useCallback(() => {
    const state = editor.getEditorState();
    const body = JSON.stringify(state.toJSON());
    const plain = state.read(() => $getRoot().getTextContent()).trim();
    onChange(body, plain);
  }, [editor, onChange]);

  const addItem = useCallback(
    (focusNext = true) => {
      const text = draftRef.current.trim();
      if (!text) return;
      draftRef.current = '';

      editor.update(
        () => {
          const root = $getRoot();
          let target: ListNode | null = null;
          for (const child of root.getChildren()) {
            if ($isListNode(child) && child.getListType() === 'check') {
              target = child;
            }
          }
          // A note without a checklist gets one as soon as the first item is
          // typed, so adding a checklist never needs a trip to the editor.
          if (!target) {
            target = $createListNode('check');
            root.append(target);
          }

          const item = $createListItemNode();
          item.append($createTextNode(text));
          item.setChecked(false);
          target.append(item);
        },
        { discrete: true, onUpdate: commit },
      );

      setDraft('');
      if (focusNext) inputRef.current?.focus();
    },
    [commit, editor],
  );

  const uncheckAll = useCallback(() => {
    editor.update(
      () => {
        const root = $getRoot();
        const reset = (list: ListNode) => {
          for (const item of list.getChildren()) {
            if (!$isListItemNode(item)) continue;
            item.setChecked(false);
            for (const nested of item.getChildren()) {
              if ($isListNode(nested) && nested.getListType() === 'check') {
                reset(nested);
              }
            }
          }
        };

        for (const child of root.getChildren()) {
          if ($isListNode(child) && child.getListType() === 'check') {
            reset(child);
          }
        }
      },
      { discrete: true, onUpdate: commit },
    );
  }, [commit, editor]);

  // A checklist can only be extended when the note already has one. The
  // editor remains the place to introduce the first checklist.
  if (!info.hasChecklist) return null;

  return (
    <Stack
      direction="row"
      alignItems="center"
      flexWrap="wrap"
      columnGap={1}
      rowGap={0.5}
      onClick={(event) => event.stopPropagation()}
      sx={{ minHeight: { xs: 38, sm: 30 } }}
    >
      <AddRoundedIcon
        aria-hidden
        sx={{ fontSize: 18, color: 'text.disabled', flex: '0 0 auto' }}
      />
      <TextField
        inputRef={inputRef}
        variant="standard"
        placeholder={
          info.hasChecklist ? 'Add item…' : 'Add a checklist item…'
        }
        value={draft}
        onChange={(event) => updateDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            addItem();
          }
        }}
        // Mobile keyboards often close by blurring the field. Keep what was
        // typed instead of silently dropping it.
        onBlur={() => {
          if (draft.trim()) addItem(false);
        }}
        slotProps={{
          htmlInput: {
            'aria-label': info.hasChecklist
              ? 'Add checklist item'
              : 'Add a checklist item',
            enterKeyHint: 'done',
          },
        }}
        sx={{
          flex: '1 1 120px',
          minWidth: 110,
          '& .MuiInputBase-root': { fontSize: { xs: 15, sm: 15 } },
          '& .MuiInputBase-input': {
            py: { xs: 0.75, sm: 0.25 },
          },
          '& .MuiInputBase-input::placeholder': {
            color: 'text.disabled',
            opacity: 1,
          },
          '& .MuiInput-underline:before': {
            borderBottomColor: 'divider',
          },
        }}
      />
      {draft.trim() ? (
        <Tooltip title="Add item">
          <span>
            <IconButton
              aria-label="Add checklist item"
              size="small"
              onClick={() => addItem()}
              sx={{
                color: 'text.secondary',
                '&:hover': { color: 'primary.main' },
              }}
            >
              <AddRoundedIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </span>
        </Tooltip>
      ) : null}

      {info.checkedCount > 0 && onToggleChecked ? (
        <Tooltip
          title={
            checkedCollapsed
              ? 'Show completed checklist items'
              : 'Hide completed checklist items'
          }
        >
          <Button
            size="small"
            startIcon={
              checkedCollapsed ? (
                <ExpandMoreRoundedIcon sx={{ fontSize: 18 }} />
              ) : (
                <ExpandLessRoundedIcon sx={{ fontSize: 18 }} />
              )
            }
            onClick={onToggleChecked}
            sx={{
              flex: '0 0 auto',
              minWidth: 0,
              px: 0.75,
              fontSize: 12,
              whiteSpace: 'nowrap',
              color: 'text.secondary',
              '&:hover': { color: 'primary.main' },
            }}
          >
            {checkedCollapsed
              ? `Show ${info.checkedCount} completed`
              : 'Hide completed'}
          </Button>
        </Tooltip>
      ) : null}

      {info.allChecked && !done && onMarkDone ? (
        <Tooltip title="Every checklist item is checked">
          <Button
            size="small"
            startIcon={<TaskAltRoundedIcon sx={{ fontSize: 16 }} />}
            onClick={onMarkDone}
            sx={{
              flex: '0 0 auto',
              minWidth: 0,
              px: 0.75,
              fontSize: 12,
              whiteSpace: 'nowrap',
              color: 'success.main',
              '&:hover': { color: 'success.dark' },
            }}
          >
            {doneLabel}
          </Button>
        </Tooltip>
      ) : null}

      {info.checkedCount > 0 ? (
        <Tooltip title="Uncheck every checklist item">
          <Button
            size="small"
            startIcon={<RestartAltRoundedIcon sx={{ fontSize: 16 }} />}
            onClick={uncheckAll}
            sx={{
              flex: '0 0 auto',
              minWidth: 0,
              px: 0.75,
              fontSize: 12,
              whiteSpace: 'nowrap',
              color: 'text.secondary',
              '&:hover': { color: 'primary.main' },
            }}
          >
            Uncheck all
          </Button>
        </Tooltip>
      ) : null}
    </Stack>
  );
}
