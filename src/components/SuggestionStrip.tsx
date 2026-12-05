import {
  Box,
  Chip,
  IconButton,
  Tooltip,
  Typography,
  alpha,
  useTheme,
} from '@mui/material';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import type { Note } from '../types';
import type { BoardSuggestion } from '../lib/noteModel';
import { isDateTag } from '../lib/calendar';
import { excerpt } from '../lib/text';

interface SuggestionStripProps {
  suggestions: BoardSuggestion[];
  onOpen: (note: Note) => void;
  onPrioritize: (note: Note) => void;
  onDismiss: (note: Note) => void;
}

/**
 * "For you" cards above the board. The ranking is learned locally from which
 * notes are opened and edited, so this strip intentionally looks like the
 * Coming up strip rather than a separate dashboard.
 */
export default function SuggestionStrip({
  suggestions,
  onOpen,
  onPrioritize,
  onDismiss,
}: SuggestionStripProps) {
  const theme = useTheme();
  const accent = theme.palette.primary.main;

  if (suggestions.length === 0) return null;

  return (
    <Box
      component="section"
      aria-label="Suggested notes"
      sx={{
        mb: 2,
        p: { xs: 1.5, sm: 1.75 },
        borderRadius: 2.5,
        border: `1px solid ${alpha(accent, 0.2)}`,
        background: `linear-gradient(135deg, ${alpha(
          accent,
          0.085,
        )} 0%, ${alpha(theme.palette.secondary?.main ?? accent, 0.03)} 70%)`,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          mb: 1.25,
          minWidth: 0,
        }}
      >
        <Box
          aria-hidden
          sx={{
            width: 34,
            height: 34,
            flex: '0 0 auto',
            borderRadius: 1.75,
            display: 'grid',
            placeItems: 'center',
            color: 'primary.main',
            bgcolor: alpha(accent, 0.16),
          }}
        >
          <AutoAwesomeOutlinedIcon sx={{ fontSize: 19 }} />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography
            variant="subtitle2"
            sx={{ fontWeight: 800, lineHeight: 1.2 }}
          >
            For you
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Learned on this device · open or pin a note to keep it handy
          </Typography>
        </Box>
        <Chip
          size="small"
          label="Local model"
          variant="outlined"
          sx={{
            flex: '0 0 auto',
            height: 22,
            fontSize: 10.5,
            fontWeight: 700,
            borderColor: alpha(accent, 0.3),
            color: 'text.secondary',
          }}
        />
      </Box>

      <Box
        sx={{
          display: 'flex',
          gap: 1,
          overflowX: 'auto',
          pb: 0.5,
          mx: { xs: -0.5, sm: 0 },
          px: { xs: 0.5, sm: 0 },
          scrollbarWidth: 'thin',
        }}
      >
        {suggestions.map(({ note, reason }) => {
          const title = note.title.trim() || 'Untitled note';
          const text = excerpt(note, 95);
          const topTag = note.tags.find(
            (tag) => tag !== 'done' && !isDateTag(tag),
          );

          return (
            <Box
              key={note.id}
              role="button"
              tabIndex={0}
              aria-label={`Open suggested note ${title}`}
              onClick={() => onOpen(note)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onOpen(note);
                }
              }}
              sx={{
                boxSizing: 'border-box',
                flex: '0 0 auto',
                width: { xs: 245, sm: 270 },
                p: 1.25,
                borderRadius: 2,
                border: `1px solid ${alpha(accent, 0.2)}`,
                bgcolor: 'background.paper',
                cursor: 'pointer',
                transition: 'border-color 120ms ease, box-shadow 120ms ease',
                '&:hover': {
                  borderColor: alpha(accent, 0.6),
                  boxShadow: `0 4px 14px ${alpha(accent, 0.15)}`,
                  '& .suggestion-actions': { opacity: 1 },
                },
                '&:focus-visible': {
                  outline: `2px solid ${accent}`,
                  outlineOffset: 1,
                },
              }}
            >
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.6,
                  mb: 0.35,
                }}
              >
                <Box
                  aria-hidden
                  sx={{
                    width: 7,
                    height: 7,
                    flex: '0 0 auto',
                    borderRadius: '50%',
                    bgcolor: accent,
                  }}
                />
                <Typography
                  variant="caption"
                  sx={{ flex: 1, color: 'primary.main', fontWeight: 700 }}
                  noWrap
                >
                  {reason}
                </Typography>
                <Box
                  className="suggestion-actions"
                  sx={{
                    display: 'flex',
                    flex: '0 0 auto',
                    opacity: 0.8,
                    transition: 'opacity 120ms ease',
                  }}
                >
                  <Tooltip title="Prioritize: pin to the top of the board">
                    <IconButton
                      size="small"
                      aria-label={`Prioritize ${title}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        onPrioritize(note);
                      }}
                      sx={{ width: 24, height: 24 }}
                    >
                      <PushPinOutlinedIcon
                        sx={{ fontSize: 15, transform: 'rotate(35deg)' }}
                      />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Not useful right now">
                    <IconButton
                      size="small"
                      aria-label={`Dismiss ${title}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        onDismiss(note);
                      }}
                      sx={{ width: 24, height: 24 }}
                    >
                      <CloseRoundedIcon sx={{ fontSize: 15 }} />
                    </IconButton>
                  </Tooltip>
                </Box>
              </Box>

              <Typography
                variant="body2"
                sx={{ fontWeight: 700, lineHeight: 1.3 }}
                noWrap
              >
                {title}
              </Typography>
              {text ? (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ display: 'block', mt: 0.2 }}
                  noWrap
                >
                  {text}
                </Typography>
              ) : null}
              {topTag ? (
                <Chip
                  size="small"
                  label={topTag}
                  sx={{
                    mt: 0.75,
                    height: 20,
                    fontSize: 10.5,
                    bgcolor: alpha(accent, 0.1),
                    color: 'text.secondary',
                  }}
                />
              ) : null}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}
