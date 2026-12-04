import { Box, Button, Typography, alpha, useTheme } from '@mui/material';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import type { DateReminder } from '../lib/reminders';
import { formatReminderWhen } from '../lib/reminders';
import { excerpt } from '../lib/text';

interface UpcomingStripProps {
  reminders: DateReminder[];
  onOpenNote: (id: string) => void;
  onOpenAll: () => void;
}

/**
 * A compact board-level section for what is happening today and tomorrow.
 * The full list (including later dates) lives in the reminders dialog.
 */
export default function UpcomingStrip({
  reminders,
  onOpenNote,
  onOpenAll,
}: UpcomingStripProps) {
  const theme = useTheme();
  // A note with two dates in the window is still one card; keep its next one.
  const seen = new Set<string>();
  const soon = reminders
    .filter((reminder) => reminder.dayOffset <= 1)
    .filter((reminder) => {
      if (seen.has(reminder.note.id)) return false;
      seen.add(reminder.note.id);
      return true;
    });
  if (soon.length === 0) return null;

  const todayCount = soon.filter((reminder) => reminder.dayOffset <= 0).length;
  const tomorrowCount = soon.length - todayCount;
  const summary = [
    todayCount > 0 ? `${todayCount} today` : '',
    tomorrowCount > 0 ? `${tomorrowCount} tomorrow` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Box
      component="section"
      aria-label="Coming up"
      sx={{
        mb: 2,
        p: { xs: 1.5, sm: 1.75 },
        borderRadius: 2.5,
        border: `1px solid ${alpha(theme.palette.primary.main, 0.24)}`,
        background: `linear-gradient(135deg, ${alpha(
          theme.palette.primary.main,
          0.1,
        )} 0%, ${alpha(theme.palette.primary.main, 0.02)} 70%)`,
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
            bgcolor: alpha(theme.palette.primary.main, 0.16),
          }}
        >
          <EventOutlinedIcon sx={{ fontSize: 20 }} />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography
            variant="subtitle2"
            sx={{ fontWeight: 800, lineHeight: 1.2 }}
          >
            Coming up
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {summary}
          </Typography>
        </Box>
        <Button
          size="small"
          endIcon={<ArrowForwardRoundedIcon sx={{ fontSize: 16 }} />}
          onClick={onOpenAll}
          sx={{ flex: '0 0 auto', whiteSpace: 'nowrap' }}
        >
          View all
        </Button>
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
        {soon.map((reminder) => {
          const title = reminder.note.title.trim() || 'Untitled note';
          const text = excerpt(reminder.note, 90);
          const today = reminder.dayOffset <= 0;
          const accent = today
            ? theme.palette.warning.main
            : theme.palette.primary.main;

          return (
            <Box
              key={`${reminder.note.id}-${reminder.info.tag}`}
              component="button"
              type="button"
              onClick={() => onOpenNote(reminder.note.id)}
              sx={{
                all: 'unset',
                boxSizing: 'border-box',
                flex: '0 0 auto',
                width: { xs: 235, sm: 260 },
                p: 1.25,
                borderRadius: 2,
                border: `1px solid ${alpha(accent, 0.28)}`,
                bgcolor: 'background.paper',
                cursor: 'pointer',
                transition: 'border-color 120ms ease, box-shadow 120ms ease',
                '&:hover': {
                  borderColor: accent,
                  boxShadow: `0 4px 14px ${alpha(accent, 0.18)}`,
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
                  mb: 0.4,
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
                  sx={{ fontWeight: 700, color: accent }}
                  noWrap
                >
                  {formatReminderWhen(reminder)}
                </Typography>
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
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}
