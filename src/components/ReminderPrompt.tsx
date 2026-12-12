import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
  alpha,
  useTheme,
} from '@mui/material';
import NotificationsActiveRoundedIcon from '@mui/icons-material/NotificationsActiveRounded';
import { db } from '../db/db';
import {
  collectUpcomingReminders,
  enableReminderNotifications,
  markReminderPromptSeen,
  notificationsSupported,
  reminderPermission,
  reminderPromptSeen,
} from '../lib/reminders';

/**
 * One-time offer to turn on browser reminders, shown once there is something
 * dated to remind about. Notifications stay opt-in; the switch in Settings can
 * always change the choice later.
 */
export default function ReminderPrompt() {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (
      !notificationsSupported() ||
      reminderPermission() !== 'default' ||
      reminderPromptSeen()
    ) {
      return;
    }

    let active = true;
    // Give the board a moment to render before interrupting with a dialog.
    const timer = window.setTimeout(async () => {
      try {
        const notes = await db.notes.toArray();
        if (active && collectUpcomingReminders(notes).length > 0) setOpen(true);
      } catch {
        // A prompt is optional; never block the app on it.
      }
    }, 1500);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const dismiss = () => {
    markReminderPromptSeen();
    setOpen(false);
  };

  const enable = async () => {
    setBusy(true);
    try {
      await enableReminderNotifications();
    } finally {
      markReminderPromptSeen();
      setBusy(false);
      setOpen(false);
    }
  };

  return (
    <Dialog open={open} onClose={dismiss} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <NotificationsActiveRoundedIcon sx={{ color: 'primary.main' }} />
        Browser reminders
      </DialogTitle>
      <DialogContent>
        <Box
          aria-hidden
          sx={{
            width: 52,
            height: 52,
            mb: 2,
            borderRadius: 2,
            display: 'grid',
            placeItems: 'center',
            color: 'primary.main',
            bgcolor: alpha(theme.palette.primary.main, 0.12),
          }}
        >
          <NotificationsActiveRoundedIcon sx={{ fontSize: 28 }} />
        </Box>
        <Typography variant="body2" color="text.secondary">
          Get a notification the evening before, the morning of, 30 minutes
          before a timed note, and when it is due — clicking one opens the note
          on the board. Notifications only appear while the app is open.
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ mt: 1.5, display: 'block' }}>
          You can change this later in Settings.
        </Typography>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={dismiss}>Not now</Button>
        <Button variant="contained" onClick={() => void enable()} disabled={busy}>
          Enable reminders
        </Button>
      </DialogActions>
    </Dialog>
  );
}
