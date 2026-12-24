import {
  Box,
  Button,
  Checkbox,
  IconButton,
  LinearProgress,
  Stack,
  TextField,
  Tooltip,
  Typography,
  alpha,
  useTheme,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DragIndicatorRoundedIcon from '@mui/icons-material/DragIndicatorRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import KeyboardArrowUpRoundedIcon from '@mui/icons-material/KeyboardArrowUpRounded';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { uid } from '../lib/id';
import type { ChecklistItem } from '../lib/noteTypes';

interface ChecklistEditorProps {
  items: ChecklistItem[];
  onChange: (items: ChecklistItem[]) => void;
  autoFocus?: boolean;
  /** Item index tapped on the board card, so editing starts there. */
  focusIndex?: number | null;
}

const cleanText = (value: string) => value.replace(/\r?\n/g, ' ');

/**
 * Dedicated touch-friendly surface for checklist-only notes. It edits the same
 * serialized check-list body the Lexical editor uses, so board previews,
 * inline ticking and search keep working without loading the rich editor.
 */
export default function ChecklistEditor({
  items,
  onChange,
  autoFocus = false,
  focusIndex = null,
}: ChecklistEditorProps) {
  const theme = useTheme();
  const [draft, setDraft] = useState('');
  const draftRef = useRef('');
  const [focusRequest, setFocusRequest] = useState<{
    id: string;
    select?: boolean;
  } | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const inputRefs = useRef(
    new Map<string, HTMLInputElement | HTMLTextAreaElement>(),
  );
  const itemsRef = useRef(items);
  const addInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(
    null,
  );
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const initialFocusDoneRef = useRef(false);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const commit = useCallback(
    (next: ChecklistItem[]) => {
      itemsRef.current = next;
      onChange(next);
    },
    [onChange],
  );

  useEffect(() => {
    return () => dragCleanupRef.current?.();
  }, []);

  useEffect(() => {
    if (!autoFocus) return;
    const frame = window.requestAnimationFrame(() => {
      addInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [autoFocus]);

  useEffect(() => {
    if (!focusRequest) return;
    const input = inputRefs.current.get(focusRequest.id);
    if (!input) return;
    input.focus();
    if (focusRequest.select) input.select();
    setFocusRequest(null);
  }, [focusRequest, items]);

  useEffect(() => {
    if (initialFocusDoneRef.current || focusIndex === null) return;
    const target = items[focusIndex];
    if (!target) return;
    initialFocusDoneRef.current = true;
    setFocusRequest({ id: target.id });
  }, [focusIndex, items]);

  const updateDraft = (value: string) => {
    draftRef.current = value;
    setDraft(value);
  };

  const updateItem = useCallback(
    (id: string, patch: Partial<ChecklistItem>) => {
      commit(
        itemsRef.current.map((item) =>
          item.id === id ? { ...item, ...patch } : item,
        ),
      );
    },
    [commit],
  );

  const toggleItem = useCallback(
    (id: string) => {
      const toggled = itemsRef.current.map((item) =>
        item.id === id ? { ...item, checked: !item.checked } : item,
      );
      // Match the board and rich editor: completed items settle below open ones.
      const sorted = [
        ...toggled.filter((item) => !item.checked),
        ...toggled.filter((item) => item.checked),
      ];
      commit(sorted);
    },
    [commit],
  );

  const removeItem = useCallback(
    (id: string) => {
      const current = itemsRef.current;
      const index = current.findIndex((item) => item.id === id);
      if (index < 0) return;
      const next = current.filter((item) => item.id !== id);
      commit(next);
      const neighbor = next[Math.min(index, next.length - 1)];
      if (neighbor) {
        setFocusRequest({ id: neighbor.id });
      } else {
        window.requestAnimationFrame(() => addInputRef.current?.focus());
      }
    },
    [commit],
  );

  const moveItem = useCallback(
    (id: string, direction: -1 | 1) => {
      const current = itemsRef.current;
      const index = current.findIndex((item) => item.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return;
      const next = [...current];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      commit(next);
    },
    [commit],
  );

  const addItem = useCallback(
    (
      text: string,
      options: { afterId?: string; focusNew?: boolean } = {},
    ) => {
      const value = cleanText(text).trim();
      const allowEmpty = Boolean(options.afterId && options.focusNew);
      if (!value && !allowEmpty) return false;
      const current = itemsRef.current;
      const item: ChecklistItem = { id: uid(), text: value, checked: false };
      const next = [...current];
      if (options.afterId) {
        const afterIndex = current.findIndex(
          (entry) => entry.id === options.afterId,
        );
        next.splice(afterIndex >= 0 ? afterIndex + 1 : next.length, 0, item);
      } else {
        // Keep new open items above completed ones.
        const firstChecked = next.findIndex((entry) => entry.checked);
        next.splice(firstChecked === -1 ? next.length : firstChecked, 0, item);
      }
      commit(next);
      if (options.focusNew) setFocusRequest({ id: item.id });
      return true;
    },
    [commit],
  );

  const commitDraft = (keepFocus: boolean) => {
    const value = draftRef.current;
    if (!addItem(value)) return;
    draftRef.current = '';
    setDraft('');
    if (keepFocus) {
      window.requestAnimationFrame(() => addInputRef.current?.focus());
    }
  };

  const uncheckAll = () => {
    commit(itemsRef.current.map((item) => ({ ...item, checked: false })));
  };

  const startDrag = (
    event: ReactPointerEvent<HTMLElement>,
    itemId: string,
  ) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    dragCleanupRef.current?.();

    const pointerId = event.pointerId;
    setDraggedId(itemId);
    document.body.classList.add('is-reordering-checklist');

    const finish = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleCancel);
      window.removeEventListener('blur', handleCancel);
      document.body.classList.remove('is-reordering-checklist');
      dragCleanupRef.current = null;
      setDraggedId(null);
    };

    const handleMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      moveEvent.preventDefault();
      const current = itemsRef.current;
      const fromIndex = current.findIndex((item) => item.id === itemId);
      if (fromIndex < 0 || current.length < 2) return;

      const rows = Array.from(
        document.querySelectorAll<HTMLElement>(
          '.checklist-row[data-item-id]',
        ),
      );
      let targetId: string | null = null;
      let insertAfter = false;
      for (const row of rows) {
        const rect = row.getBoundingClientRect();
        if (moveEvent.clientY >= rect.top && moveEvent.clientY <= rect.bottom) {
          targetId = row.dataset.itemId ?? null;
          insertAfter = moveEvent.clientY > rect.top + rect.height / 2;
          break;
        }
      }
      if (!targetId || targetId === itemId) return;
      const targetIndex = current.findIndex((item) => item.id === targetId);
      if (targetIndex < 0) return;
      let insertAt = insertAfter ? targetIndex + 1 : targetIndex;
      if (fromIndex < insertAt) insertAt -= 1;
      if (insertAt === fromIndex) return;

      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(Math.max(0, Math.min(next.length, insertAt)), 0, moved);
      commit(next);

      // Keep long checklists scrollable while dragging near the edge.
      const margin = 72;
      if (moveEvent.clientY < margin) window.scrollBy(0, -14);
      else if (moveEvent.clientY > window.innerHeight - margin) {
        window.scrollBy(0, 14);
      }
    };

    const handleUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) return;
      finish();
    };

    const handleCancel = (cancelEvent: Event) => {
      if (
        cancelEvent instanceof PointerEvent &&
        cancelEvent.pointerId !== pointerId
      ) {
        return;
      }
      finish();
    };

    dragCleanupRef.current = finish;
    window.addEventListener('pointermove', handleMove, { passive: false });
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
    window.addEventListener('blur', handleCancel);
  };

  const completed = items.filter((item) => item.checked).length;
  const total = items.length;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

  return (
    <Box className="checklist-editor">
      <Stack
        direction="row"
        alignItems="center"
        flexWrap="wrap"
        columnGap={1}
        rowGap={0.5}
        sx={{ mb: total > 0 ? 1.25 : 1.5 }}
      >
        <Box sx={{ flex: '1 1 180px', minWidth: 0 }}>
          <Typography
            component="h2"
            sx={{ fontSize: { xs: 17, sm: 18 }, fontWeight: 500 }}
          >
            Checklist
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {total > 0
              ? `${completed} of ${total} completed`
              : 'No items yet'}
          </Typography>
        </Box>
        {completed > 0 ? (
          <Tooltip title="Uncheck every item">
            <Button
              size="small"
              startIcon={<RestartAltRoundedIcon sx={{ fontSize: 18 }} />}
              onClick={uncheckAll}
              sx={{
                flex: '0 0 auto',
                minHeight: 36,
                borderRadius: 999,
                color: 'text.secondary',
              }}
            >
              Uncheck all
            </Button>
          </Tooltip>
        ) : null}
      </Stack>

      {total > 0 ? (
        <LinearProgress
          variant="determinate"
          value={percent}
          aria-label={`${completed} of ${total} checklist items completed`}
          sx={{
            height: 6,
            borderRadius: 999,
            mb: 1.75,
            bgcolor: alpha(theme.palette.primary.main, 0.12),
          }}
        />
      ) : null}

      <Stack component="ul" spacing={1} sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {items.map((item, index) => {
          const inputId = `checklist-item-${item.id}`;
          const dragging = draggedId === item.id;
          return (
            <Box
              component="li"
              key={item.id}
              className={`checklist-row${dragging ? ' is-dragging' : ''}`}
              data-item-id={item.id}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: { xs: 0.25, sm: 0.75 },
                minHeight: { xs: 60, sm: 64 },
                px: { xs: 0.25, sm: 0.75 },
                py: { xs: 0.75, sm: 0.9 },
                border: `1px solid ${theme.palette.outlineVariant}`,
                borderRadius: '16px',
                bgcolor: item.checked
                  ? 'transparent'
                  : theme.palette.surfaceContainerLow,
                opacity: dragging ? 0.55 : 1,
                transition:
                  'background-color 140ms ease, border-color 140ms ease, opacity 140ms ease',
                '&:focus-within': {
                  borderColor: alpha(theme.palette.primary.main, 0.6),
                },
              }}
            >
              <Tooltip title="Drag to reorder (or focus and use arrow keys)">
                <Box
                  component="span"
                  role="button"
                  tabIndex={0}
                  aria-label={`Reorder checklist item ${index + 1}`}
                  className="checklist-drag-handle"
                  onPointerDown={(event) => startDrag(event, item.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                      event.preventDefault();
                      moveItem(item.id, event.key === 'ArrowUp' ? -1 : 1);
                    }
                  }}
                  sx={{
                    width: 30,
                    height: 44,
                    flex: '0 0 auto',
                    display: 'grid',
                    placeItems: 'center',
                    color: 'text.disabled',
                    cursor: 'grab',
                    touchAction: 'none',
                    userSelect: 'none',
                    borderRadius: '10px',
                    '&:hover': { color: 'primary.main' },
                    '&:active': { cursor: 'grabbing' },
                    '&:focus-visible': {
                      outline: `2px solid ${alpha(theme.palette.primary.main, 0.7)}`,
                      outlineOffset: 1,
                    },
                  }}
                >
                  <DragIndicatorRoundedIcon sx={{ fontSize: 20 }} />
                </Box>
              </Tooltip>

              <Checkbox
                checked={item.checked}
                onChange={() => toggleItem(item.id)}
                inputProps={{
                  'aria-label': item.checked
                    ? `Mark “${item.text || 'item'}” as not done`
                    : `Mark “${item.text || 'item'}” as done`,
                }}
                sx={{
                  flex: '0 0 auto',
                  p: 1,
                  color: 'text.secondary',
                  '&.Mui-checked': { color: 'primary.main' },
                }}
              />

              <TextField
                id={inputId}
                multiline
                minRows={1}
                maxRows={6}
                fullWidth
                variant="standard"
                value={item.text}
                placeholder="Checklist item"
                inputRef={(element) => {
                  if (element) inputRefs.current.set(item.id, element);
                  else inputRefs.current.delete(item.id);
                }}
                onChange={(event) =>
                  updateItem(item.id, {
                    text: cleanText(event.target.value),
                  })
                }
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    addItem('', { afterId: item.id, focusNew: true });
                    return;
                  }
                  if (
                    event.key === 'Backspace' &&
                    item.text.length === 0 &&
                    !event.shiftKey
                  ) {
                    event.preventDefault();
                    removeItem(item.id);
                    return;
                  }
                  if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
                    event.preventDefault();
                    moveItem(item.id, event.key === 'ArrowUp' ? -1 : 1);
                  }
                }}
                slotProps={{
                  htmlInput: {
                    'aria-label': `Checklist item ${index + 1}`,
                    enterKeyHint: 'next',
                  },
                }}
                sx={{
                  flex: '1 1 auto',
                  minWidth: 0,
                  '& .MuiInputBase-root': {
                    fontSize: { xs: 16, sm: 16 },
                    lineHeight: 1.45,
                    p: 0,
                  },
                  '& .MuiInputBase-input': {
                    p: { xs: '7px 4px', sm: '6px 4px' },
                    color: item.checked ? 'text.disabled' : 'text.primary',
                    textDecoration: item.checked ? 'line-through' : 'none',
                    WebkitTextFillColor: 'currentColor',
                  },
                  '& .MuiInput-underline:before, & .MuiInput-underline:after, & .MuiInput-underline:hover:not(.Mui-disabled):before':
                    { borderBottom: 'none' },
                }}
              />

              <Stack
                direction="row"
                alignItems="center"
                sx={{ flex: '0 0 auto' }}
              >
                <Tooltip title="Move up">
                  <span>
                    <IconButton
                      size="small"
                      aria-label={`Move item ${index + 1} up`}
                      disabled={index === 0}
                      onClick={() => moveItem(item.id, -1)}
                      sx={{ width: 32, height: 36 }}
                    >
                      <KeyboardArrowUpRoundedIcon sx={{ fontSize: 20 }} />
                    </IconButton>
                  </span>
                </Tooltip>
                <Tooltip title="Move down">
                  <span>
                    <IconButton
                      size="small"
                      aria-label={`Move item ${index + 1} down`}
                      disabled={index === items.length - 1}
                      onClick={() => moveItem(item.id, 1)}
                      sx={{ width: 32, height: 36 }}
                    >
                      <KeyboardArrowDownRoundedIcon sx={{ fontSize: 20 }} />
                    </IconButton>
                  </span>
                </Tooltip>
                <Tooltip title="Delete item">
                  <IconButton
                    size="small"
                    aria-label={`Delete item ${index + 1}`}
                    onClick={() => removeItem(item.id)}
                    sx={{
                      width: 34,
                      height: 36,
                      color: 'text.secondary',
                      '&:hover': { color: 'error.main' },
                    }}
                  >
                    <DeleteOutlineRoundedIcon sx={{ fontSize: 19 }} />
                  </IconButton>
                </Tooltip>
              </Stack>
            </Box>
          );
        })}
      </Stack>

      <Box
        className="checklist-add-row"
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          mt: total > 0 ? 1.5 : 0,
          p: { xs: 0.75, sm: 1 },
          pl: { xs: 1, sm: 1.25 },
          border: '1px dashed',
          borderColor: 'outline',
          borderRadius: '16px',
          bgcolor: alpha(theme.palette.primary.main, 0.03),
        }}
      >
        <AddRoundedIcon
          aria-hidden
          sx={{ fontSize: 22, color: 'text.disabled', flex: '0 0 auto' }}
        />
        <TextField
          variant="standard"
          fullWidth
          placeholder={total === 0 ? 'Add your first item…' : 'Add an item…'}
          value={draft}
          inputRef={addInputRef}
          onChange={(event) => updateDraft(cleanText(event.target.value))}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              commitDraft(true);
            }
          }}
          onBlur={() => {
            if (draftRef.current.trim()) commitDraft(false);
          }}
          slotProps={{
            htmlInput: {
              'aria-label': 'Add checklist item',
              enterKeyHint: 'done',
            },
          }}
          sx={{
            flex: 1,
            minWidth: 0,
            '& .MuiInputBase-root': {
              fontSize: { xs: 16, sm: 15.5 },
            },
            '& .MuiInputBase-input': {
              py: { xs: 0.85, sm: 0.6 },
            },
            '& .MuiInput-underline:before, & .MuiInput-underline:after, & .MuiInput-underline:hover:not(.Mui-disabled):before':
              { borderBottom: 'none' },
          }}
        />
        {draft.trim() ? (
          <Button
            size="small"
            variant="contained"
            onClick={() => commitDraft(true)}
            sx={{ flex: '0 0 auto', minHeight: 38, borderRadius: 999 }}
          >
            Add
          </Button>
        ) : null}
      </Box>

      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: 'block', mt: 1.25, px: 0.5 }}
      >
        Press Enter to add the next item. Drag the grip or use the arrows
        (Alt + ↑/↓ while editing) to reorder.
      </Typography>
    </Box>
  );
}
