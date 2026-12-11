import {
  Box,
  Button,
  Divider,
  IconButton,
  Tooltip,
  Typography,
  alpha,
  useTheme,
} from '@mui/material';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import { useEffect, useRef, useState } from 'react';
import type { Note } from '../types';
import type { BoardSuggestion } from '../lib/noteModel';
import { isDateTag } from '../lib/calendar';
import { formatReminderWhen, type DateReminder } from '../lib/reminders';
import { excerpt } from '../lib/text';

interface BoardHighlightsProps {
  reminders: DateReminder[];
  suggestions: BoardSuggestion[];
  onLocateNote: (id: string) => void;
  onOpenAllReminders: () => void;
  onOpenSuggestion: (note: Note) => void;
  onPrioritize: (note: Note) => void;
  onDismiss: (note: Note) => void;
}

function DetailTooltip({
  title,
  meta,
  text,
  extra,
  footer,
}: {
  title: string;
  meta: string;
  text: string;
  extra?: string;
  footer: string;
}) {
  return (
    <Box sx={{ maxWidth: 280, py: 0.25 }}>
      <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
        {title}
      </Typography>
      <Typography variant="caption" color="inherit" sx={{ opacity: 0.8 }}>
        {meta}
      </Typography>
      {text ? (
        <Typography
          variant="caption"
          component="p"
          sx={{ mt: 0.5, opacity: 0.85, lineHeight: 1.4 }}
        >
          {text}
        </Typography>
      ) : null}
      {extra ? (
        <Typography variant="caption" component="p" sx={{ mt: 0.5, opacity: 0.7 }}>
          {extra}
        </Typography>
      ) : null}
      <Typography variant="caption" component="p" sx={{ mt: 0.75, opacity: 0.6 }}>
        {footer}
      </Typography>
    </Box>
  );
}

/**
 * One compact row for everything above the board. "Coming up" is the leading
 * card and keeps the first slots; suggestions follow with a divider. Detail
 * that used to take a second card row (excerpt, tag, reason context) lives in
 * a tooltip instead.
 */
export default function BoardHighlights({
  reminders,
  suggestions,
  onLocateNote,
  onOpenAllReminders,
  onOpenSuggestion,
  onPrioritize,
  onDismiss,
}: BoardHighlightsProps) {
  const theme = useTheme();
  const primary = theme.palette.primary.main;
  const accent = alpha(primary, 0.24);

  // Suggestions wrap into a grid that shows two rows at a time. "More" adds
  // another two rows instead of making the whole strip scroll sideways.
  const suggestionGridRef = useRef<HTMLDivElement | null>(null);
  const [columns, setColumns] = useState(1);
  const [extraPages, setExtraPages] = useState(0);

  useEffect(() => {
    const grid = suggestionGridRef.current;
    if (!grid) return;
    const measure = () => {
      const tracks = getComputedStyle(grid).gridTemplateColumns
        .split(' ')
        .filter(Boolean);
      setColumns(Math.max(1, tracks.length));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [suggestions.length]);

  const rowsPerPage = 2;
  const pageSize = Math.max(1, columns) * rowsPerPage;
  const visibleSuggestions = suggestions.slice(0, pageSize * (1 + extraPages));
  const remainingSuggestions = suggestions.length - visibleSuggestions.length;

  // A note with two dates in the window is still one card; keep its next one.
  const seen = new Set<string>();
  const soon = reminders
    .filter((reminder) => reminder.dayOffset <= 1)
    .filter((reminder) => {
      if (seen.has(reminder.note.id)) return false;
      seen.add(reminder.note.id);
      return true;
    });

  if (soon.length === 0 && suggestions.length === 0) return null;

  const todayCount = soon.filter((reminder) => reminder.dayOffset <= 0).length;
  const tomorrowCount = soon.length - todayCount;
  const summary = [
    todayCount > 0 ? `${todayCount} today` : '',
    tomorrowCount > 0 ? `${tomorrowCount} tomorrow` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const cardSx = {
    boxSizing: 'border-box',
    flex: '0 0 auto',
    px: 1,
    py: 0.7,
    borderRadius: 1.75,
    border: `1px solid ${accent}`,
    bgcolor: 'background.paper',
    cursor: 'pointer',
    transition: 'border-color 120ms ease, box-shadow 120ms ease',
    '&:hover': {
      borderColor: alpha(primary, 0.6),
      boxShadow: `0 3px 10px ${alpha(primary, 0.14)}`,
    },
    '&:focus-visible': {
      outline: `2px solid ${primary}`,
      outlineOffset: 1,
    },
  } as const;

  return (
    <Box
      component="section"
      aria-label="Coming up and suggested notes"
      sx={{
        mb: 2,
        px: { xs: 1, sm: 1.25 },
        py: 1,
        borderRadius: 2,
        border: `1px solid ${alpha(primary, 0.18)}`,
        background: `linear-gradient(135deg, ${alpha(primary, 0.06)} 0%, ${alpha(
          theme.palette.secondary?.main ?? primary,
          0.02,
        )} 70%)`,
      }}
    >
      {soon.length > 0 ? (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'stretch',
            gap: 0.75,
            overflowX: 'auto',
            scrollbarWidth: 'thin',
          }}
        >
          <Box
            component="button"
            type="button"
            onClick={onOpenAllReminders}
            aria-label={`Coming up: ${summary}. View all dated notes.`}
            sx={{
              ...cardSx,
              width: { xs: 116, sm: 128 },
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              gap: 0.15,
              textAlign: 'left',
              borderStyle: 'dashed',
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <EventOutlinedIcon
                sx={{ fontSize: 15, color: 'primary.main', flex: '0 0 auto' }}
              />
              <Typography
                variant="caption"
                sx={{ fontWeight: 800, lineHeight: 1.1 }}
                noWrap
              >
                Coming up
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ lineHeight: 1.1 }}
                noWrap
              >
                {summary}
              </Typography>
              <ArrowForwardRoundedIcon
                sx={{ fontSize: 12, ml: 'auto', color: 'text.secondary' }}
              />
            </Box>
          </Box>

          {soon.map((reminder) => {
            const title = reminder.note.title.trim() || 'Untitled note';
            const text = excerpt(reminder.note, 120);
            const today = reminder.dayOffset <= 0;
            const accentColor = today
              ? theme.palette.warning.main
              : theme.palette.primary.main;

            return (
              <Tooltip
                key={reminder.note.id}
                arrow
                placement="top"
                title={
                  <DetailTooltip
                    title={title}
                    meta={formatReminderWhen(reminder)}
                    text={text}
                    footer="Click to find it on the board"
                  />
                }
              >
                <Box
                  component="button"
                  type="button"
                  onClick={() => onLocateNote(reminder.note.id)}
                  aria-label={`Find ${title} on the board, ${formatReminderWhen(reminder)}`}
                  sx={{
                    all: 'unset',
                    ...cardSx,
                    width: { xs: 170, sm: 188 },
                    border: `1px solid ${alpha(accentColor, 0.3)}`,
                    '&:hover': {
                      borderColor: accentColor,
                      boxShadow: `0 3px 10px ${alpha(accentColor, 0.16)}`,
                    },
                  }}
                >
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 0.5,
                      minWidth: 0,
                    }}
                  >
                    <Box
                      aria-hidden
                      sx={{
                        width: 6,
                        height: 6,
                        flex: '0 0 auto',
                        borderRadius: '50%',
                        bgcolor: accentColor,
                      }}
                    />
                    <Typography
                      variant="caption"
                      sx={{
                        color: accentColor,
                        fontWeight: 700,
                        lineHeight: 1.1,
                      }}
                      noWrap
                    >
                      {formatReminderWhen(reminder)}
                    </Typography>
                  </Box>
                  <Typography
                    variant="body2"
                    sx={{ fontWeight: 700, lineHeight: 1.25, mt: 0.15 }}
                    noWrap
                  >
                    {title}
                  </Typography>
                </Box>
              </Tooltip>
            );
          })}
        </Box>
      ) : null}

      {soon.length > 0 && suggestions.length > 0 ? (
        <Divider sx={{ my: 1, borderColor: alpha(primary, 0.14) }} />
      ) : null}

      {suggestions.length > 0 ? (
        <Box>
          <Box
            ref={suggestionGridRef}
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(188px, 1fr))',
              gap: 0.75,
              alignItems: 'stretch',
            }}
          >
            {visibleSuggestions.map(({ note, reason }) => {
              const title = note.title.trim() || 'Untitled note';
              const text = excerpt(note, 120);
              const topTag = note.tags.find(
                (tag) => tag !== 'done' && !isDateTag(tag),
              );

              return (
                <Box
                  key={note.id}
                  sx={{
                    position: 'relative',
                    display: 'flex',
                    minWidth: 0,
                  }}
                >
                  <Tooltip
                    arrow
                    placement="top"
                    title={
                      <DetailTooltip
                        title={title}
                        meta={reason}
                        text={text}
                        extra={topTag ? `Tag: ${topTag}` : undefined}
                        footer="Click to find it on the board · use the icons to pin or dismiss"
                      />
                    }
                  >
                    <Box
                      role="button"
                      tabIndex={0}
                      onClick={() => onOpenSuggestion(note)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          onOpenSuggestion(note);
                        }
                      }}
                      aria-label={`Find suggested note ${title} on the board`}
                      sx={{
                        ...cardSx,
                        width: '100%',
                        pr: 5,
                        '&:hover .suggestion-actions': { opacity: 1 },
                      }}
                    >
                      <Box
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 0.4,
                          minWidth: 0,
                        }}
                      >
                        <AutoAwesomeOutlinedIcon
                          sx={{
                            fontSize: 12,
                            color: 'primary.main',
                            flex: '0 0 auto',
                          }}
                        />
                        <Typography
                          variant="caption"
                          sx={{
                            color: 'primary.main',
                            fontWeight: 700,
                            lineHeight: 1.1,
                          }}
                          noWrap
                        >
                          {reason}
                        </Typography>
                      </Box>
                      <Typography
                        variant="body2"
                        sx={{ fontWeight: 700, lineHeight: 1.25, mt: 0.15 }}
                        noWrap
                      >
                        {title}
                      </Typography>
                    </Box>
                  </Tooltip>
                  <Box
                    className="suggestion-actions"
                    sx={{
                      position: 'absolute',
                      top: '50%',
                      right: 4,
                      transform: 'translateY(-50%)',
                      display: 'flex',
                      alignItems: 'center',
                      opacity: 0.55,
                      transition: 'opacity 120ms ease',
                    }}
                  >
                    <Tooltip title="Prioritize: pin to the top of the board" arrow>
                      <IconButton
                        size="small"
                        aria-label={`Prioritize ${title}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          onPrioritize(note);
                        }}
                        sx={{ width: 20, height: 20 }}
                      >
                        <PushPinOutlinedIcon
                          sx={{ fontSize: 13, transform: 'rotate(35deg)' }}
                        />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Not useful right now" arrow>
                      <IconButton
                        size="small"
                        aria-label={`Dismiss ${title}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          onDismiss(note);
                        }}
                        sx={{ width: 20, height: 20 }}
                      >
                        <CloseRoundedIcon sx={{ fontSize: 13 }} />
                      </IconButton>
                    </Tooltip>
                  </Box>
                </Box>
              );
            })}
          </Box>

          {remainingSuggestions > 0 ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 0.75 }}>
              <Button
                size="small"
                onClick={() => setExtraPages((value) => value + 1)}
                endIcon={<ExpandMoreRoundedIcon />}
                aria-label={`Load more suggestions, ${remainingSuggestions} remaining`}
                sx={{
                  textTransform: 'none',
                  color: 'text.secondary',
                  fontSize: 12.5,
                }}
              >
                More suggestions
              </Button>
            </Box>
          ) : null}
        </Box>
      ) : null}
    </Box>
  );
}
