import {
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
} from 'react';
import {
  Alert,
  alpha,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  Switch,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import NotificationsActiveRoundedIcon from '@mui/icons-material/NotificationsActiveRounded';
import NotificationsOffRoundedIcon from '@mui/icons-material/NotificationsOffRounded';
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined';
import TaskAltOutlinedIcon from '@mui/icons-material/TaskAltOutlined';
import type { Note } from '../types';
import { excerpt } from '../lib/text';
import {
  collectUpcomingReminders,
  formatReminderWhen,
  notificationsSupported,
  reminderNotificationsEnabled,
  reminderPermission,
  setReminderNotificationsEnabled,
  type DateReminder,
  type ReminderPermission,
} from '../lib/reminders';

interface RemindersDialogProps {
  open: boolean;
  onClose: () => void;
  notes: Note[];
  onOpenNote: (id: string) => void;
  onOpenCalendar: () => void;
  notify?: (message: string, severity?: 'success' | 'error' | 'info') => void;
}

interface ReminderGroup {
  key: string;
  label: string;
  items: DateReminder[];
}

function groupReminders(reminders: DateReminder[]): ReminderGroup[] {
  const groups: ReminderGroup[] = [
    { key: 'today', label: 'Today', items: [] },
    { key: 'tomorrow', label: 'Tomorrow', items: [] },
    { key: 'week', label: 'Next 7 days', items: [] },
    { key: 'later', label: 'Later', items: [] },
  ];

  for (const reminder of reminders) {
    const offset = reminder.dayOffset;
    const group =
      offset <= 0
        ? groups[0]
        : offset === 1
          ? groups[1]
          : offset <= 7
            ? groups[2]
            : groups[3];
    group.items.push(reminder);
  }

  return groups.filter((group) => group.items.length > 0);
}

export default function RemindersDialog({
  open,
  onClose,
  notes,
  onOpenNote,
  onOpenCalendar,
  notify,
}: RemindersDialogProps) {
  const theme = useTheme();
  const [now, setNow] = useState(() => Date.now());
  const [permission, setPermission] = useState<ReminderPermission>(
    reminderPermission,
  );
  const [enabled, setEnabled] = useState(reminderNotificationsEnabled);

  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
    setPermission(reminderPermission());
    setEnabled(reminderNotificationsEnabled());
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [open]);

  const reminders = useMemo(
    () => collectUpcomingReminders(notes, now),
    [notes, now],
  );
  const groups = useMemo(() => groupReminders(reminders), [reminders]);

  const handleToggleNotifications = async (
    _event: ChangeEvent<HTMLInputElement>,
    checked: boolean,
  ) => {
    if (!checked) {
      setReminderNotificationsEnabled(false);
      setEnabled(false);
      return;
    }
    if (!notificationsSupported()) {
      setPermission('unsupported');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === 'granted') {
        setReminderNotificationsEnabled(true);
        setEnabled(true);
        notify?.('Browser reminders are on for timed notes.', 'success');
      } else {
        setReminderNotificationsEnabled(false);
        setEnabled(false);
        notify?.(
          'Notifications are blocked. Allow them in the browser settings to use reminders.',
          'info',
        );
      }
    } catch (error) {
      console.error('Could not request notification permission', error);
      notify?.('Could not enable notifications.', 'error');
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <EventOutlinedIcon sx={{ color: 'primary.main' }} />
        <Box sx={{ flex: 1, minWidth: 0 }}>Coming up</Box>
        <IconButton aria-label="Close reminders" size="small" onClick={onClose}>
          <CloseRoundedIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent sx={{ pb: 1 }}>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Dated notes that are still ahead, soonest first. Notes for today and
          tomorrow also appear above the board.
        </Typography>

        {notificationsSupported() ? (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.25,
              p: 1.25,
              mb: 2,
              borderRadius: '16px',
              bgcolor: theme.palette.surfaceContainerLow,
              border: `1px solid ${theme.palette.outlineVariant}`,
            }}
          >
            <Box
              sx={{
                width: 36,
                height: 36,
                borderRadius: '12px',
                flex: '0 0 auto',
                display: 'grid',
                placeItems: 'center',
                color: enabled ? 'onSecondaryContainer' : 'text.secondary',
                bgcolor: enabled
                  ? 'secondaryContainer'
                  : alpha(theme.palette.onSurface, 0.08),
              }}
            >
              {enabled ? (
                <NotificationsActiveRoundedIcon sx={{ fontSize: 20 }} />
              ) : (
                <NotificationsOffRoundedIcon sx={{ fontSize: 20 }} />
              )}
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 500 }}>
                Browser reminders
              </Typography>
              <Typography variant="caption" color="text.secondary">
                The evening before, the morning of, and 30 minutes before a
                timed note, while the app is open.
              </Typography>
            </Box>
            <Tooltip
              title={
                permission === 'denied'
                  ? 'Notifications are blocked in the browser settings.'
                  : enabled
                    ? 'Turn reminders off'
                    : 'Turn reminders on'
              }
            >
              <Switch
                checked={enabled && permission === 'granted'}
                onChange={(event, checked) =>
                  void handleToggleNotifications(event, checked)
                }
                slotProps={{ input: { 'aria-label': 'Browser reminders' } }}
              />
            </Tooltip>
          </Box>
        ) : null}

        {permission === 'denied' ? (
          <Alert severity="warning" variant="outlined" sx={{ mb: 2, borderRadius: '12px' }}>
            Notifications are blocked for this site. Allow them in the browser
            settings if you want reminders.
          </Alert>
        ) : null}

        {groups.length === 0 ? (
          <Box sx={{ textAlign: 'center', py: 5, px: 2 }}>
            <EventOutlinedIcon
              sx={{ fontSize: 40, color: 'text.disabled', mb: 1 }}
            />
            <Typography variant="subtitle2">Nothing coming up</Typography>
            <Typography variant="body2" color="text.secondary">
              Add a date tag to a note, or create one from the calendar.
            </Typography>
            <Button
              sx={{ mt: 1.5 }}
              size="small"
              startIcon={<CalendarMonthOutlinedIcon />}
              onClick={onOpenCalendar}
            >
              Open calendar
            </Button>
          </Box>
        ) : (
          <Stack spacing={2}>
            {groups.map((group) => (
              <Box key={group.key}>
                <Typography
                  variant="overline"
                  color="text.secondary"
                  sx={{ display: 'block', mb: 0.5, lineHeight: 1.4 }}
                >
                  {group.label}
                </Typography>
                <Stack spacing={0.5}>
                  {group.items.map((reminder) => {
                    const title = reminder.note.title.trim() || 'Untitled note';
                    const text = excerpt(reminder.note, 110);
                    return (
                      <Box
                        key={reminder.note.id + reminder.info.tag}
                        component="button"
                        type="button"
                        onClick={() => onOpenNote(reminder.note.id)}
                        sx={{
                          all: 'unset',
                          boxSizing: 'border-box',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 1.25,
                          width: '100%',
                          p: 1,
                          borderRadius: '12px',
                          cursor: 'pointer',
                          '&:hover': {
                            bgcolor: alpha(theme.palette.primary.main, 0.08),
                          },
                          '&:focus-visible': {
                            outline: `2px solid ${theme.palette.primary.main}`,
                            outlineOffset: 1,
                          },
                        }}
                      >
                        <Box
                          sx={{
                            width: 34,
                            height: 34,
                            flex: '0 0 auto',
                            borderRadius: '12px',
                            display: 'grid',
                            placeItems: 'center',
                            bgcolor: 'primaryContainer',
                            color: 'onPrimaryContainer',
                          }}
                        >
                          <EventOutlinedIcon sx={{ fontSize: 18 }} />
                        </Box>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Typography
                            variant="body2"
                            sx={{ fontWeight: 500 }}
                            noWrap
                          >
                            {title}
                          </Typography>
                          {text ? (
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              sx={{ display: 'block' }}
                              noWrap
                            >
                              {text}
                            </Typography>
                          ) : null}
                        </Box>
                        <Chip
                          size="small"
                          label={formatReminderWhen(reminder, now)}
                          sx={{
                            flex: '0 0 auto',
                            fontWeight: 500,
                            bgcolor: 'secondaryContainer',
                            color: 'onSecondaryContainer',
                          }}
                        />
                      </Box>
                    );
                  })}
                </Stack>
              </Box>
            ))}
          </Stack>
        )}

        <Box
          sx={{
            display: 'flex',
            gap: 1,
            alignItems: 'flex-start',
            mt: 2.5,
            p: 1.5,
            borderRadius: '12px',
            bgcolor: theme.palette.surfaceContainerLow,
          }}
        >
          <TaskAltOutlinedIcon
            sx={{ fontSize: 18, color: 'text.secondary', mt: '1px' }}
          />
          <Typography variant="caption" color="text.secondary">
            When a timed note reaches its date and time you get a reminder and
            a “Mark done” prompt; it is moved to Done automatically the next
            day. Notes you write about a date that already passed stay on the
            board.
          </Typography>
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onOpenCalendar} startIcon={<CalendarMonthOutlinedIcon />}>
          Calendar
        </Button>
        <Box sx={{ flex: 1 }} />
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
