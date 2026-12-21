import {
  alpha,
  Autocomplete,
  Box,
  Card,
  Chip,
  IconButton,
  Stack,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import PushPinRoundedIcon from '@mui/icons-material/PushPinRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DragIndicatorRoundedIcon from '@mui/icons-material/DragIndicatorRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import RestoreRoundedIcon from '@mui/icons-material/RestoreRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';
import LinkRoundedIcon from '@mui/icons-material/LinkRounded';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { Note } from '../types';
import { formatDateTime, formatRelative } from '../lib/time';
import {
  formatDateTagLabel,
  parseDateTag,
} from '../lib/calendar';
import { collectUpcomingReminders, formatReminderWhen, isReminderToday } from '../lib/reminders';
import { isDoneTag, normalizeTags, tagColor } from '../lib/tags';
import { isMovieTag } from '../lib/movie';
import { isCookedToday, isRecipeTag } from '../lib/recipe';
import { normalizeUrl } from '../lib/url';
import { recordLinkClick } from '../lib/learning';
import { linkPreviewsFromBody } from '../lib/linkPreviewNodes';
import NotePreview from './NotePreview';
import TagChip from './TagChip';

export interface NoteDragConfig {
  enabled: boolean;
  dragging: boolean;
  dropPosition: 'before' | 'after' | null;
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onMoveBy: (step: -1 | 1) => void;
}

interface NoteCardProps {
  note: Note;
  isTagSelected: (tag: string) => boolean;
  onOpen: (id: string, focusChecklistIndex?: number) => void;
  onTagClick: (tag: string) => void;
  onCopy: (note: Note) => void;
  onDelete: (note: Note) => void;
  onTogglePin: (note: Note) => void;
  onToggleDone: (note: Note) => void;
  onClearCooked?: (note: Note) => void;
  onAddDate: (note: Note) => void;
  onEditLink?: (note: Note) => void;
  onContentChange: (id: string, body: string, plain: string) => void;
  onTagsChange: (id: string, tags: string[]) => void;
  allTags: string[];
  drag?: NoteDragConfig;
  /** Shared clock so temporary marks expire with the board's other context. */
  now?: number;
  /** Recent paste-created note: pulse its outline so it is easy to spot. */
  highlighted?: boolean;
}

const actionButtonSx = {
  width: { xs: 30, sm: 26 },
  height: { xs: 30, sm: 26 },
  color: 'text.secondary',
  '& svg': { fontSize: 16 },
};

export default function NoteCard({
  note,
  isTagSelected,
  onOpen,
  onTagClick,
  onCopy,
  onDelete,
  onTogglePin,
  onToggleDone,
  onClearCooked,
  onAddDate,
  onEditLink,
  onContentChange,
  onTagsChange,
  allTags,
  drag,
  now = Date.now(),
  highlighted = false,
}: NoteCardProps) {
  const theme = useTheme();
  const dark = theme.palette.mode === 'dark';
  const accent = theme.palette.primary.main;
  // The first tag colors the card background. Pinned cards keep the same tag
  // background and stay distinct through their primary border and elevation.
  const accentTag = note.tags.find((tag) => !isDoneTag(tag));
  const tagAccent = accentTag ? tagColor(accentTag) : null;
  const cardBg = tagAccent
    ? `color-mix(in srgb, ${tagAccent} ${dark ? 32 : 24}%, ${theme.palette.surfaceContainerLowest})`
    : note.pinned
      ? alpha(accent, dark ? 0.1 : 0.05)
      : theme.palette.surfaceContainerLowest;
  const cardBorder = note.pinned
    ? `1px solid ${alpha(accent, 0.36)}`
    : `1px solid ${theme.palette.outlineVariant}`;
  const cardHoverBorder = alpha(accent, 0.5);
  const done = note.tags.some(isDoneTag);
  const movie = note.tags.some(isMovieTag);
  const recipe = note.tags.some(isRecipeTag);
  const cookedAt = recipe ? (note.cookedAt ?? 0) : 0;
  const cookedToday = isCookedToday(note, now);
  const linkPreviews = useMemo(
    () => linkPreviewsFromBody(note.body),
    [note.body],
  );
  const hasPreview = linkPreviews.length > 0;
  // A pasted link note uses the page title as its own title, so the heading
  // would repeat the title the preview block already shows.
  const noteTitle = note.title.trim();
  const normalizedTitle = normalizeUrl(noteTitle);
  const showTitle = !(
    noteTitle !== '' &&
    linkPreviews.some(
      (preview) =>
        preview.url === noteTitle ||
        preview.url === normalizedTitle ||
        preview.title.trim().toLowerCase() === noteTitle.toLowerCase(),
    )
  );
  // The next date on this note, used to format its date chip and to highlight
  // it when the note is happening today or tomorrow.
  const nextDateReminder = useMemo(
    () => collectUpcomingReminders([note])[0] ?? null,
    [note],
  );
  // Today's events are lifted above pinned notes on the board. Label the card
  // so that temporary position is clear, while pinned cards keep their pin.
  const todayEvent =
    nextDateReminder && isReminderToday(nextDateReminder, now)
      ? nextDateReminder
      : null;
  const doneLabel = recipe
    ? cookedToday
      ? `Mark as cooked again · last cooked ${formatRelative(cookedAt)}`
      : 'Mark as cooked · moves it to the end for today'
    : done
      ? 'Restore to board'
      : movie
        ? 'Mark as seen'
        : 'Mark as done';

  const addChipSx = {
    border: '1px solid',
    borderColor: theme.palette.outlineVariant,
    bgcolor: 'transparent',
    color: 'text.secondary',
    fontWeight: 500,
    '& .MuiChip-icon': { color: 'text.secondary' },
    '&:hover': {
      borderColor: alpha(accent, 0.65),
      bgcolor: alpha(accent, 0.08),
      color: 'primary.main',
      '& .MuiChip-icon': { color: 'primary.main' },
    },
  };

  const handleContentChange = useCallback(
    (body: string, plain: string) => onContentChange(note.id, body, plain),
    [note.id, onContentChange],
  );

  const availableTags = useMemo(
    () => allTags.filter((tag) => !note.tags.includes(tag)),
    [allTags, note.tags],
  );

  const [addingTag, setAddingTag] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const tagEditorRef = useRef<HTMLDivElement>(null);
  // Selecting a suggestion or pressing Escape must not also commit the typed
  // prefix from the delayed blur handler. Reset each time the editor opens.
  const skipBlurCommitRef = useRef(false);

  const closeTagEditor = useCallback(() => {
    setAddingTag(false);
    setTagDraft('');
  }, []);

  useEffect(() => {
    if (!addingTag) return;
    tagEditorRef.current?.querySelector('input')?.focus();
  }, [addingTag]);

  const handleTagsChange = useCallback(
    (value: string[]) => onTagsChange(note.id, normalizeTags(value)),
    [note.id, onTagsChange],
  );

  const commitTagDraft = useCallback(() => {
    const draft = tagDraft.trim();
    if (!draft) return;
    handleTagsChange([...note.tags, draft]);
  }, [handleTagsChange, note.tags, tagDraft]);

  // Tapping the card (not a button, chip, link, image or checkbox) opens the
  // note. On phones this is much easier than hunting for the tiny edit icon.
  const handleCardClick = useCallback(
    (event: ReactMouseEvent<HTMLElement>) => {
      if (event.defaultPrevented) return;
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (
        target.closest(
          'button, a, input, textarea, select, [contenteditable="true"], .MuiChip, [role="button"], .note-card-actions, .note-preview-tools, .note-code-expand, .editor-image-wrap, .MuiAutocomplete-root, .MuiAutocomplete-popper',
        )
      ) {
        return;
      }
      // A text selection is not a request to open the note.
      const selection = window.getSelection();
      if (selection && selection.toString().trim()) return;

      // Tapping checklist text opens the editor with the caret already on
      // that item, so fixing a todo takes one tap from the board.
      const item = target.closest<HTMLElement>('.editor-checklist > .editor-li');
      let focusIndex: number | undefined;
      if (item) {
        const card = target.closest<HTMLElement>('.note-card');
        if (card) {
          const lists = Array.from(
            card.querySelectorAll<HTMLElement>('.editor-checklist'),
          );
          const items = lists.flatMap((list) =>
            Array.from(list.querySelectorAll<HTMLElement>(':scope > .editor-li')),
          );
          const index = items.indexOf(item);
          if (index >= 0) focusIndex = index;
        }
      }
      onOpen(note.id, focusIndex);
    },
    [note.id, onOpen],
  );

  return (
    <Card
      component="article"
      onClick={handleCardClick}
      className={`note-card${drag?.dragging ? ' is-dragging' : ''}${
        highlighted ? ' is-just-created' : ''
      }`}
      data-note-id={note.id}
      aria-label={note.title || 'Untitled note'}
      sx={{
        position: 'relative',
        borderRadius: '16px',
        border: cardBorder,
        bgcolor: cardBg,
        backgroundImage: 'none',
        overflow: 'visible',
        boxShadow: note.pinned
          ? dark
            ? '0 2px 6px 2px rgba(0,0,0,0.18), 0 1px 2px rgba(0,0,0,0.30)'
            : '0 2px 6px 2px rgba(60,64,67,0.10), 0 1px 2px rgba(60,64,67,0.18)'
          : dark
            ? '0 1px 2px rgba(0,0,0,0.30), 0 1px 3px 1px rgba(0,0,0,0.15)'
            : '0 1px 2px rgba(60,64,67,0.18), 0 1px 3px 1px rgba(60,64,67,0.08)',
        transition:
          'border-color 140ms ease, box-shadow 140ms ease, background-color 140ms ease',
        '&:hover': {
          borderColor: cardHoverBorder,
          boxShadow: note.pinned
            ? dark
              ? '0 4px 8px 3px rgba(0,0,0,0.2), 0 1px 3px rgba(0,0,0,0.3)'
              : '0 4px 8px 3px rgba(60,64,67,0.12), 0 1px 3px rgba(60,64,67,0.18)'
            : dark
              ? '0 1px 2px rgba(0,0,0,0.3), 0 2px 6px 2px rgba(0,0,0,0.15)'
              : '0 1px 2px rgba(60,64,67,0.18), 0 2px 6px 2px rgba(60,64,67,0.10)',
        },
      }}
    >
      {drag?.dropPosition ? (
        <Box
          aria-hidden
          className="note-drop-indicator"
          sx={{
            position: 'absolute',
            left: -1,
            right: -1,
            height: 3,
            bgcolor: 'primary.main',
            boxShadow: `0 0 0 1px ${alpha(accent, 0.28)}`,
            pointerEvents: 'none',
            zIndex: 2,
            ...(drag.dropPosition === 'before'
              ? { top: -10 }
              : { bottom: -10 }),
          }}
        />
      ) : null}

      <Box sx={{ p: { xs: 2, sm: 2.5 } }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            height: 28,
            mt: { xs: -2, sm: -2.5 },
            mb: 0.6,
          }}
        >
          <Box
            className="note-card-drag-handle"
            role="button"
            tabIndex={drag?.enabled ? 0 : -1}
            aria-label="Drag to reorder this note, or press the up and down arrow keys"
            aria-hidden={drag?.enabled ? undefined : true}
            title={drag?.enabled ? 'Drag to reorder' : undefined}
            onPointerDown={drag?.enabled ? drag.onPointerDown : undefined}
            onKeyDown={
              drag?.enabled
                ? (event) => {
                    if (
                      event.key === 'ArrowUp' ||
                      event.key === 'ArrowDown'
                    ) {
                      event.preventDefault();
                      drag.onMoveBy(event.key === 'ArrowUp' ? -1 : 1);
                    }
                  }
                : undefined
            }
            sx={{
              position: 'relative',
              flex: '0 0 auto',
              width: 15,
              height: 22,
              ml: -0.55,
              display: 'grid',
              placeItems: 'center',
              color: 'text.disabled',
              cursor: 'grab',
              touchAction: 'none',
              userSelect: 'none',
              visibility: drag?.enabled ? 'visible' : 'hidden',
              transition: 'opacity 120ms ease, color 120ms ease',
              '&::before': {
                content: '""',
                position: 'absolute',
                inset: -6,
              },
              '&:hover': { color: 'primary.main' },
              '&:active': { cursor: 'grabbing' },
              '&:focus-visible': {
                outline: `2px solid ${alpha(accent, 0.7)}`,
                outlineOffset: 2,
              },
            }}
          >
            <DragIndicatorRoundedIcon sx={{ fontSize: 16 }} />
          </Box>

          {todayEvent ? (
            <Chip
              size="small"
              icon={<EventOutlinedIcon sx={{ fontSize: 14 }} />}
              label={formatReminderWhen(todayEvent, now)}
              aria-label={`Happening ${formatReminderWhen(todayEvent, now)}`}
              sx={{
                pointerEvents: 'none',
                height: 22,
                maxWidth: '100%',
                fontSize: 11.5,
                fontWeight: 500,
                color: 'primary.main',
                bgcolor: alpha(accent, 0.08),
                border: `1px solid ${alpha(accent, 0.28)}`,
                '& .MuiChip-label': {
                  px: 0.75,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                },
                '& .MuiChip-icon': {
                  ml: 0.75,
                  mr: -0.25,
                  color: 'primary.main',
                },
              }}
            />
          ) : null}

        </Box>

        {showTitle ? (
          <Typography
            component="h2"
            className="note-card-title"
            sx={{
              width: '100%',
              mb: 1,
              color: note.pinned ? 'primary.main' : 'text.primary',
              fontWeight: 500,
              fontSize: { xs: 17.5, sm: 19 },
              lineHeight: 1.35,
              letterSpacing: 0,
              overflowWrap: 'anywhere',
              cursor: 'pointer',
            }}
          >
            {note.title}
          </Typography>
        ) : null}

        <NotePreview
          body={note.body}
          plain={note.plain}
          recipe={recipe}
          onChange={handleContentChange}
          onLinkOpen={() => recordLinkClick(note.id)}
          onMarkDone={() => onToggleDone(note)}
          done={done && !recipe}
          doneLabel={recipe ? 'Mark as cooked' : undefined}
        />

        <Stack
          direction="row"
          flexWrap="wrap"
          alignItems="center"
          gap={0.6}
          sx={{ mt: 1.4 }}
        >
          {note.tags.map((tag) => {
            const dateInfo = parseDateTag(tag);
            const isNextDate =
              nextDateReminder?.info.tag === tag &&
              nextDateReminder.dayOffset <= 1;
            return (
              <TagChip
                key={tag}
                className="note-tag-chip"
                tag={tag}
                label={
                  dateInfo
                    ? dateInfo.periodLabel ?? formatDateTagLabel(dateInfo)
                    : undefined
                }
                emphasis={isNextDate}
                selected={isTagSelected(tag)}
                onClick={(event) => {
                  event.stopPropagation();
                  onTagClick(tag);
                }}
                onDelete={(event) => {
                  event.stopPropagation();
                  handleTagsChange(
                    note.tags.filter((item) => item !== tag),
                  );
                }}
              />
            );
          })}

          {note.tags.includes('link') && !hasPreview && onEditLink ? (
            <Chip
              className="note-tag-add"
              size="small"
              icon={<LinkRoundedIcon sx={{ fontSize: 14 }} />}
              label="Link preview"
              onClick={(event) => {
                event.stopPropagation();
                onEditLink(note);
              }}
              sx={addChipSx}
            />
          ) : null}

          {cookedToday ? (
            <Tooltip
              title={
                onClearCooked
                  ? 'Remove the cooked mark'
                  : `Cooked ${formatRelative(cookedAt)}`
              }
            >
              <Chip
                className="note-cooked-chip"
                size="small"
                icon={<RestaurantRoundedIcon sx={{ fontSize: 14 }} />}
                label={`Cooked ${formatRelative(cookedAt)}`}
                onDelete={
                  onClearCooked
                    ? (event) => {
                        event.stopPropagation();
                        onClearCooked(note);
                      }
                    : undefined
                }
                sx={{
                  color: 'warning.main',
                  bgcolor: alpha(theme.palette.warning.main, 0.14),
                  fontWeight: 500,
                  '& .MuiChip-icon': { color: 'warning.main' },
                  '& .MuiChip-deleteIcon': {
                    color: 'warning.main',
                    opacity: 0.7,
                    '&:hover': { color: 'warning.main', opacity: 1 },
                  },
                }}
              />
            </Tooltip>
          ) : null}

          {addingTag ? (
            <Autocomplete
              ref={tagEditorRef}
              freeSolo
              autoFocus
              openOnFocus
              disableClearable
              forcePopupIcon={false}
              size="small"
              options={availableTags}
              value={undefined}
              inputValue={tagDraft}
              onInputChange={(_, value, reason) => {
                if (reason === 'reset') return;
                setTagDraft(value);
              }}
              onChange={(_, value) => {
                if (typeof value !== 'string') return;
                skipBlurCommitRef.current = true;
                handleTagsChange([...note.tags, value]);
                closeTagEditor();
              }}
              onBlur={() => {
                // Let a click on a suggestion finish before committing the
                // typed draft and collapsing. If the blur was caused by
                // leaving the field, keep the typed tag instead of losing it.
                window.setTimeout(() => {
                  if (skipBlurCommitRef.current) return;
                  commitTagDraft();
                  closeTagEditor();
                }, 0);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  skipBlurCommitRef.current = true;
                  event.preventDefault();
                  closeTagEditor();
                }
              }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  variant="standard"
                  placeholder="Add tag…"
                  slotProps={{
                    htmlInput: {
                      ...params.inputProps,
                      'aria-label': 'Add tag',
                    },
                  }}
                  sx={{
                    '& .MuiInputBase-root': { p: 0 },
                    '& .MuiInputBase-input': {
                      fontSize: 12.5,
                      p: 0,
                      minWidth: 90,
                    },
                    '& .MuiInputBase-input::placeholder': {
                      color: 'text.disabled',
                      opacity: 1,
                    },
                  }}
                />
              )}
              sx={{ width: 160 }}
            />
          ) : (
            <Chip
              className="note-tag-add"
              size="small"
              icon={<AddRoundedIcon sx={{ fontSize: 14 }} />}
              label="Add tag"
              onClick={(event) => {
                event.stopPropagation();
                skipBlurCommitRef.current = false;
                setAddingTag(true);
              }}
              sx={addChipSx}
            />
          )}

          <Tooltip title="Add a date or date & time tag">
            <Chip
              className="note-tag-add"
              size="small"
              icon={<EventOutlinedIcon sx={{ fontSize: 14 }} />}
              label="Date"
              onClick={(event) => {
                event.stopPropagation();
                onAddDate(note);
              }}
              sx={addChipSx}
            />
          </Tooltip>
        </Stack>

        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            mt: 1.1,
          }}
        >
          <Stack
            direction="row"
            alignItems="center"
            spacing={0.6}
            sx={{ color: 'text.secondary', minWidth: 0 }}
          >
            <ScheduleRoundedIcon sx={{ fontSize: 14, flex: '0 0 auto' }} />
            <Tooltip title={formatDateTime(note.updatedAt)}>
              <Typography variant="caption" noWrap sx={{ fontSize: 11.5 }}>
                {formatRelative(note.updatedAt)}
              </Typography>
            </Tooltip>
          </Stack>

          <Box
            className="note-card-actions"
            sx={{
              position: 'absolute',
              top: 1,
              right: 2,
              zIndex: 3,
              display: 'flex',
              alignItems: 'center',
              gap: 0.1,
              height: { xs: 32, sm: 28 },
              px: 0.25,
              flex: '0 0 auto',
              borderRadius: '8px',
              border: '1px solid transparent',
              bgcolor: 'transparent',
              pointerEvents: 'none',
              transition:
                'background-color 140ms ease, border-color 140ms ease, box-shadow 140ms ease',
              // The toolbar sits inside the card's top edge, above the title,
              // so the title still gets the whole card width.
              '@media (hover: hover)': {
                '.note-card:hover &, .note-card:focus-within &': {
                  bgcolor: theme.palette.surfaceContainerHigh,
                  borderColor: 'transparent',
                  boxShadow: dark
                    ? '0 2px 6px rgba(0,0,0,0.45)'
                    : '0 1px 3px rgba(60,64,67,0.24)',
                },
              },
              '@media (hover: none)': {
                bgcolor: theme.palette.surfaceContainerHigh,
                borderColor: 'transparent',
                boxShadow: dark
                  ? '0 2px 6px rgba(0,0,0,0.45)'
                  : '0 1px 3px rgba(60,64,67,0.24)',
              },
            }}
          >
            <Tooltip title="Copy content">
              <IconButton
                aria-label="Copy note content"
                onClick={() => onCopy(note)}
                sx={{
                  ...actionButtonSx,
                  '&:hover': {
                    color: 'primary.main',
                    bgcolor: alpha(theme.palette.primary.main, 0.12),
                  },
                }}
              >
                <ContentCopyRoundedIcon />
              </IconButton>
            </Tooltip>

            <Tooltip title="Edit note">
              <IconButton
                aria-label="Edit note"
                onClick={() => onOpen(note.id)}
                sx={{
                  ...actionButtonSx,
                  '&:hover': {
                    color: 'primary.main',
                    bgcolor: alpha(theme.palette.primary.main, 0.12),
                  },
                }}
              >
                <EditOutlinedIcon />
              </IconButton>
            </Tooltip>

            <Tooltip title={note.pinned ? 'Unpin note' : 'Pin note'}>
              <IconButton
                aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
                onClick={() => onTogglePin(note)}
                className={note.pinned ? 'is-pinned' : undefined}
                sx={{
                  ...actionButtonSx,
                  color: note.pinned ? 'primary.main' : 'text.secondary',
                  '&:hover': {
                    color: 'primary.main',
                    bgcolor: alpha(theme.palette.primary.main, 0.12),
                  },
                }}
              >
                {note.pinned ? (
                  <PushPinRoundedIcon />
                ) : (
                  <PushPinOutlinedIcon sx={{ transform: 'rotate(35deg)' }} />
                )}
              </IconButton>
            </Tooltip>

            {/* The done/seen action stays visible on every card; the other
                actions only fade in on hover. Keeping their layout space
                means this button never shifts under the pointer. */}
            <Tooltip title={doneLabel}>
              <IconButton
                aria-label={doneLabel}
                aria-pressed={recipe ? undefined : done}
                onClick={() => onToggleDone(note)}
                className={`is-done-toggle${done && !recipe ? ' is-done' : ''}`}
                sx={{
                  ...actionButtonSx,
                  color: recipe
                    ? cookedToday
                      ? 'warning.main'
                      : 'text.secondary'
                    : done
                      ? 'success.main'
                      : 'text.secondary',
                  '&:hover': {
                    color: recipe
                      ? cookedToday
                        ? 'warning.main'
                        : 'primary.main'
                      : done
                        ? 'success.main'
                        : 'primary.main',
                    bgcolor: recipe
                      ? alpha(theme.palette.warning.main, 0.12)
                      : done
                        ? alpha(theme.palette.success.main, 0.12)
                        : alpha(theme.palette.primary.main, 0.12),
                  },
                }}
              >
                {recipe ? (
                  <RestaurantRoundedIcon />
                ) : done ? (
                  <RestoreRoundedIcon />
                ) : movie ? (
                  <VisibilityOutlinedIcon />
                ) : (
                  <CheckRoundedIcon />
                )}
              </IconButton>
            </Tooltip>

            <Tooltip title="Delete note">
              <IconButton
                aria-label="Delete note"
                onClick={() => onDelete(note)}
                sx={{
                  ...actionButtonSx,
                  '&:hover': {
                    color: 'error.main',
                    bgcolor: alpha(theme.palette.error.main, 0.12),
                  },
                }}
              >
                <CloseRoundedIcon />
              </IconButton>
            </Tooltip>
          </Box>
        </Box>
      </Box>
    </Card>
  );
}
