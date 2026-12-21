import {
  alpha,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import AlarmRoundedIcon from '@mui/icons-material/AlarmRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import type { AlarmEntry } from '../lib/alarm';
import { formatAlarmTime } from '../lib/alarm';
import { excerpt } from '../lib/text';
import InfoHint from './InfoHint';

interface AlarmDialogProps {
  alarm: AlarmEntry | null;
  /** Other alarms waiting behind this one. */
  remaining: number;
  onStop: () => void;
  onOpen: () => void;
}

/** Rings for a note carrying the `alarm` tag until the user stops it. */
export default function AlarmDialog({
  alarm,
  remaining,
  onStop,
  onOpen,
}: AlarmDialogProps) {
  const theme = useTheme();
  const title = alarm?.note.title.trim() || 'Untitled note';
  const text = alarm ? excerpt(alarm.note, 200) : '';
  const dateLabel = alarm
    ? new Intl.DateTimeFormat(undefined, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(alarm.info.date)
    : '';

  return (
    <Dialog
      open={Boolean(alarm)}
      onClose={onStop}
      fullWidth
      maxWidth="xs"
      aria-labelledby="alarm-title"
    >
      <DialogTitle
        id="alarm-title"
        sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}
      >
        <Box
          sx={{
            display: 'grid',
            placeItems: 'center',
            width: 40,
            height: 40,
            flex: '0 0 auto',
            borderRadius: '50%',
            color: 'onErrorContainer',
            bgcolor: alpha(theme.palette.error.main, 0.16),
            animation: 'alarm-pulse 1.1s ease-in-out infinite',
            '@keyframes alarm-pulse': {
              '0%, 100%': { transform: 'scale(1)' },
              '50%': { transform: 'scale(1.12)' },
            },
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
          }}
        >
          <AlarmRoundedIcon />
        </Box>
        Alarm
      </DialogTitle>
      <DialogContent>
        {alarm ? (
          <Stack spacing={1}>
            <Typography
              sx={{
                fontSize: 30,
                fontWeight: 500,
                letterSpacing: '-0.01em',
                color: 'error.main',
              }}
            >
              {formatAlarmTime(alarm.info)}
            </Typography>
            <Stack direction="row" alignItems="center" spacing={0.25}>
              <Typography variant="body2" color="text.secondary">
                {dateLabel}
              </Typography>
              {!alarm.info.hasTime ? (
                <InfoHint label="About date-only alarms">
                  Date-only alarm rings at 09:00.
                </InfoHint>
              ) : null}
            </Stack>
            <Typography
              variant="h6"
              component="div"
              sx={{ fontWeight: 500, mt: 0.5, overflowWrap: 'anywhere' }}
            >
              {title}
            </Typography>
            {text ? (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ overflowWrap: 'anywhere' }}
              >
                {text}
              </Typography>
            ) : null}
            {remaining > 0 ? (
              <Typography variant="caption" color="text.secondary">
                {remaining === 1
                  ? '1 more alarm is waiting.'
                  : `${remaining} more alarms are waiting.`}
              </Typography>
            ) : null}
          </Stack>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button
          onClick={onOpen}
          startIcon={<OpenInNewRoundedIcon />}
          sx={{ mr: 'auto' }}
        >
          Open note
        </Button>
        <Button variant="contained" color="error" onClick={onStop}>
          Stop
        </Button>
      </DialogActions>
    </Dialog>
  );
}
