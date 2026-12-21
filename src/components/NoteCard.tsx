import {
  alpha,
  Autocomplete,
  Box,
  Card,
  Chip,
  Divider,
  IconButton,
  ListItemIcon,
  Menu,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import PushPinRoundedIcon from '@mui/icons-material/PushPinRounded';
import DragIndicatorRoundedIcon from '@mui/icons-material/DragIndicatorRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import RestoreRoundedIcon from '@mui/icons-material/RestoreRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';
import LinkRoundedIcon from '@mui/icons-material/LinkRounded';
import MoreHorizRoundedIcon from '@mui/icons-material/MoreHorizRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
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
  const todayEventLabel = todayEvent
    ? formatReminderWhen(todayEvent, now)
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

  const statusChipSx = {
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
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const tagEditorRef = useRef<HTMLDivElement>(null);
  // Selecting a suggestion or pressing Escape must not also commit the typed
  // prefix from the delayed blur handler. Reset each time the editor opens.
  const skipBlurCommitRef = useRef(false);

  const closeTagEditor = useCallback(() => {
    setAddingTag(false);
    setTagDraft('');
  }, []);

  const handleMenuAction =
    (action: () => void) => (event: ReactMouseEvent<HTMLLIElement>) => {
      event.stopPropagation();
      setMenuAnchor(null);
      action();
    };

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
          'button, a, input, textarea, select, [contenteditable="true"], .MuiChip, [role="button"], .note-preview-tools, .note-code-expand, .editor-image-wrap, .MuiAutocomplete-root, .MuiAutocomplete-popper',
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

      {drag?.enabled ? (
        <Box
          className="note-card-drag-handle"
          role="button"
          tabIndex={0}
          aria-label="Drag to reorder this note, or press the up and down arrow keys"
          title="Drag to reorder"
          onPointerDown={drag.onPointerDown}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
              event.preventDefault();
              drag.onMoveBy(event.key === 'ArrowUp' ? -1 : 1);
            }
          }}
          sx={{
            position: 'absolute',
            top: { xs: 15, sm: 19 },
            left: { xs: 0, sm: 2 },
            zIndex: 2,
            width: 15,
            height: 24,
            display: 'grid',
            placeItems: 'center',
            color: 'text.disabled',
            cursor: 'grab',
            touchAction: 'none',
            userSelect: 'none',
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
      ) : null}

      <Box sx={{ p: { xs: 2, sm: 2.5 } }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 0.5,
          }}
        >
          {showTitle ? (
            <Typography
              component="h2"
              className="note-card-title"
              sx={{
                flex: 1,
                minWidth: 0,
                mb: todayEvent || note.pinned ? 0.5 : 1,
                color: 'text.primary',
                fontWeight: 500,
                fontSize: { xs: 18, sm: 20 },
                lineHeight: 1.35,
                letterSpacing: 0,
                overflowWrap: 'anywhere',
                cursor: 'pointer',
              }}
            >
              {note.title}
            </Typography>
          ) : (
            <Box sx={{ flex: 1, minWidth: 0 }} />
          )}
          <Tooltip title={doneLabel}>
            <IconButton
              aria-label={doneLabel}
              aria-pressed={recipe ? undefined : done}
              onClick={(event) => {
                event.stopPropagation();
                onToggleDone(note);
              }}
              sx={{
                ...actionButtonSx,
                width: 30,
                height: 30,
                flex: '0 0 auto',
                mt: -0.75,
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
          <IconButton
            aria-label="Note options"
            aria-haspopup="menu"
            aria-expanded={Boolean(menuAnchor)}
            onClick={(event) => {
              event.stopPropagation();
              setMenuAnchor(event.currentTarget);
            }}
            sx={{
              ...actionButtonSx,
              width: 30,
              height: 30,
              flex: '0 0 auto',
              mt: -0.75,
              mr: -1,
              color: 'text.secondary',
              '&:hover': {
                color: 'text.primary',
                bgcolor: alpha(theme.palette.onSurface, 0.08),
              },
            }}
          >
            <MoreHorizRoundedIcon sx={{ fontSize: 20 }} />
          </IconButton>
        </Box>

        {todayEvent || note.pinned ? (
          <Stack
            direction="row"
            flexWrap="wrap"
            alignItems="center"
            gap={0.6}
            sx={{ mb: 1 }}
          >
            {todayEvent ? (
              <Chip
                size="small"
                icon={<EventOutlinedIcon sx={{ fontSize: 14 }} />}
                label={todayEventLabel}
                aria-label={`Happening ${todayEventLabel}`}
                sx={statusChipSx}
              />
            ) : null}
            {note.pinned ? (
              <Chip
                size="small"
                icon={<PushPinRoundedIcon sx={{ fontSize: 14 }} />}
                label="Pinned"
                aria-label="Pinned note"
                sx={statusChipSx}
              />
            ) : null}
          </Stack>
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

        {note.tags.length > 0 || cookedToday || addingTag ? (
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
                />
              );
            })}

            {cookedToday ? (
              <Tooltip title={formatDateTime(cookedAt)}>
                <Chip
                  className="note-cooked-chip"
                  size="small"
                  icon={<RestaurantRoundedIcon sx={{ fontSize: 14 }} />}
                  label={`Cooked ${formatRelative(cookedAt)}`}
                  sx={{
                    pointerEvents: 'none',
                    color: 'warning.main',
                    bgcolor: alpha(theme.palette.warning.main, 0.14),
                    fontWeight: 500,
                    '& .MuiChip-icon': { color: 'warning.main' },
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
            ) : null}
          </Stack>
        ) : null}

        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
            mt: 1.1,
          }}
        >
          <Stack
            direction="row"
            alignItems="center"
            spacing={0.4}
            sx={{ color: 'text.secondary', minWidth: 0 }}
          >
            <ScheduleRoundedIcon sx={{ fontSize: 14, flex: '0 0 auto' }} />
            <Tooltip title={formatDateTime(note.updatedAt)}>
              <Typography
                component="span"
                variant="caption"
                noWrap
                sx={{ fontSize: 11.5 }}
              >
                {formatRelative(note.updatedAt)}
              </Typography>
            </Tooltip>
          </Stack>
        </Box>
      </Box>

      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={() => setMenuAnchor(null)}
        disableRestoreFocus
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: {
            sx: {
              mt: 0.5,
              minWidth: 200,
              borderRadius: '12px',
              border: `1px solid ${theme.palette.outlineVariant}`,
              boxShadow: dark
                ? '0 4px 12px 2px rgba(0,0,0,0.35), 0 1px 3px rgba(0,0,0,0.4)'
                : '0 4px 12px 2px rgba(60,64,67,0.16), 0 1px 3px rgba(60,64,67,0.24)',
              '& .MuiMenuItem-root': { fontSize: 14, py: 0.75 },
              '& .MuiListItemIcon-root': {
                minWidth: 32,
                color: 'text.secondary',
              },
            },
          },
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <MenuItem onClick={handleMenuAction(() => onToggleDone(note))}>
          <ListItemIcon>
            {recipe ? (
              <RestaurantRoundedIcon fontSize="small" />
            ) : done ? (
              <RestoreRoundedIcon fontSize="small" />
            ) : movie ? (
              <VisibilityOutlinedIcon fontSize="small" />
            ) : (
              <CheckRoundedIcon fontSize="small" />
            )}
          </ListItemIcon>
          {doneLabel}
        </MenuItem>
        <MenuItem onClick={handleMenuAction(() => onTogglePin(note))}>
          <ListItemIcon>
            {note.pinned ? (
              <PushPinRoundedIcon fontSize="small" />
            ) : (
              <PushPinOutlinedIcon
                fontSize="small"
                sx={{ transform: 'rotate(35deg)' }}
              />
            )}
          </ListItemIcon>
          {note.pinned ? 'Unpin note' : 'Pin note'}
        </MenuItem>
        <MenuItem
          onClick={handleMenuAction(() => {
            skipBlurCommitRef.current = false;
            setAddingTag(true);
          })}
        >
          <ListItemIcon>
            <AddRoundedIcon fontSize="small" />
          </ListItemIcon>
          Add tag
        </MenuItem>
        <MenuItem onClick={handleMenuAction(() => onAddDate(note))}>
          <ListItemIcon>
            <EventOutlinedIcon fontSize="small" />
          </ListItemIcon>
          Add date
        </MenuItem>
        <MenuItem onClick={handleMenuAction(() => onCopy(note))}>
          <ListItemIcon>
            <ContentCopyRoundedIcon fontSize="small" />
          </ListItemIcon>
          Copy content
        </MenuItem>
        {note.tags.includes('link') && !hasPreview && onEditLink ? (
          <MenuItem
            onClick={handleMenuAction(() => onEditLink(note))}
          >
            <ListItemIcon>
              <LinkRoundedIcon fontSize="small" />
            </ListItemIcon>
            Add link preview
          </MenuItem>
        ) : null}
        {cookedToday && onClearCooked ? (
          <MenuItem
            onClick={handleMenuAction(() => onClearCooked(note))}
          >
            <ListItemIcon>
              <RestaurantRoundedIcon fontSize="small" />
            </ListItemIcon>
            Clear cooked mark
          </MenuItem>
        ) : null}
        <Divider sx={{ my: 0.5 }} />
        <MenuItem
          onClick={handleMenuAction(() => onDelete(note))}
          sx={{
            color: 'error.main',
            '& .MuiListItemIcon-root': { color: 'error.main' },
          }}
        >
          <ListItemIcon>
            <DeleteOutlineRoundedIcon fontSize="small" />
          </ListItemIcon>
          Delete note
        </MenuItem>
      </Menu>
    </Card>
  );
}
