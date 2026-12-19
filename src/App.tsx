import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Snackbar } from '@mui/material';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useRegisterSW } from 'virtual:pwa-register/react';
import BoardPage from './pages/BoardPage';
import { db } from './db/db';
import { reloadFromNetwork } from './lib/pwa';
import { consumeShareTarget, importSharedContent } from './lib/shareTarget';
import {
  collectDueAlarms,
  markAlarmsFired,
  nextAlarmMoment,
  playAlarmSound,
  stopAlarmSound,
  unlockAlarmSound,
  type AlarmEntry,
} from './lib/alarm';
import {
  autoCompleteDatedNotes,
  collectDueNotePrompts,
  markDatedNoteDone,
  markDueNotePromptSeen,
  notifyUpcomingReminders,
  type DueNotePrompt,
} from './lib/reminders';
import AlarmDialog from './components/AlarmDialog';

const EditorPage = lazy(() => import('./pages/EditorPage'));
const CalendarPage = lazy(() => import('./pages/CalendarPage'));

function PageFallback() {
  return (
    <Box
      sx={{
        minHeight: '100dvh',
        display: 'grid',
        placeItems: 'center',
      }}
    >
      <CircularProgress />
    </Box>
  );
}

function PwaStatus() {
  const [registration, setRegistration] =
    useState<ServiceWorkerRegistration | null>(null);
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registered) {
      setRegistration(registered ?? null);
    },
  });

  // Check for a new deployment when the app returns to the foreground, and
  // periodically while it stays open. Without this a long-lived tab only sees
  // an update after a full reload.
  useEffect(() => {
    if (!registration) return;
    const check = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      // A waiting worker may already be installed (for example the user
      // dismissed the prompt earlier), so surface it again instead of waiting
      // for another `updatefound` event.
      if (registration.waiting) setNeedRefresh(true);
      void registration.update().catch(() => undefined);
    };
    const timer = window.setInterval(check, 30 * 60 * 1000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    check();
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [registration, setNeedRefresh]);

  const handleReload = useCallback(() => {
    setNeedRefresh(false);
    void updateServiceWorker(true);

    // Some browsers can leave a waiting worker stuck and never fire the
    // controller change that normally reloads the page. If that happens, drop
    // the registration and caches so the next load comes straight from the
    // network. Skip this while offline so the cached app keeps working.
    window.setTimeout(() => {
      if (!navigator.onLine) return;
      void reloadFromNetwork();
    }, 3000);
  }, [setNeedRefresh, updateServiceWorker]);

  return (
    <>
      <Snackbar
        open={offlineReady}
        autoHideDuration={4500}
        onClose={() => setOfflineReady(false)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ mb: 7 }}
      >
        <Alert
          severity="success"
          variant="filled"
          onClose={() => setOfflineReady(false)}
          sx={{ borderRadius: '8px' }}
        >
          Ready to work offline. The app is cached on this device.
        </Alert>
      </Snackbar>

      <Snackbar
        open={needRefresh}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ mb: 7 }}
        message="A new version is available."
        action={
          <>
            <Button
              color="inherit"
              size="small"
              onClick={() => setNeedRefresh(false)}
            >
              Later
            </Button>
            <Button
              color="inherit"
              size="small"
              onClick={handleReload}
            >
              Reload
            </Button>
          </>
        }
      />
    </>
  );
}

/**
 * Handles content sent by the Android share sheet. The PWA manifest declares a
 * share target that reopens the app with `title`, `text` and `url` parameters.
 */
function ShareTargetStatus() {
  const [toast, setToast] = useState<{
    message: string;
    severity: 'success' | 'error';
  } | null>(null);

  useEffect(() => {
    const shared = consumeShareTarget();
    if (!shared) return;
    let active = true;
    void importSharedContent(shared)
      .then((note) => {
        if (!active) return;
        setToast({
          message: note.tags.includes('link')
            ? 'Note created from the shared link.'
            : 'Note created from the shared content.',
          severity: 'success',
        });
        if (note.tags.includes('link')) {
          window.dispatchEvent(
            new CustomEvent('lonoto:link-preview', {
              detail: { noteId: note.id },
            }),
          );
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      })
      .catch((error) => {
        console.error('Could not create a note from shared content', error);
        if (active) {
          setToast({
            message: 'Could not create a note from the shared content.',
            severity: 'error',
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <Snackbar
      open={Boolean(toast)}
      autoHideDuration={4500}
      onClose={() => setToast(null)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      sx={{ mb: 7 }}
    >
      <Alert
        severity={toast?.severity ?? 'success'}
        variant="filled"
        onClose={() => setToast(null)}
        sx={{ borderRadius: '8px' }}
      >
        {toast?.message}
      </Alert>
    </Snackbar>
  );
}

/**
 * Watches dated notes while the app is open: timed notes get a browser
 * reminder when they start plus an in-app "Mark done?" prompt, and notes
 * auto-complete on the day after their last dated day. The note currently open
 * in the editor is skipped so its pending save cannot race with the sweep.
 */
function DatedNoteWatcher() {
  const [toast, setToast] = useState<string | null>(null);
  const [duePrompt, setDuePrompt] = useState<DueNotePrompt | null>(null);
  const duePromptRef = useRef<DueNotePrompt | null>(null);
  const [alarms, setAlarms] = useState<AlarmEntry[]>([]);
  const alarmsRef = useRef<AlarmEntry[]>([]);

  // Unlock audio on the first interaction so an alarm that arrives later can
  // actually make a sound without waiting for another tap.
  useEffect(() => {
    const unlock = () => unlockAlarmSound();
    document.addEventListener('pointerdown', unlock, { once: true });
    document.addEventListener('keydown', unlock, { once: true });
    return () => {
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    let active = true;
    let busy = false;

    const run = async () => {
      if (busy) return;
      busy = true;
      try {
        const now = Date.now();
        const excluded = new Set<string>();
        const match = /^#\/n\/([^/?#]+)/.exec(window.location.hash);
        if (match) excluded.add(decodeURIComponent(match[1]));

        const completed = await autoCompleteDatedNotes({
          excludeIds: excluded,
          now,
        });
        if (active && completed.length > 0) {
          const first = completed[0];
          setToast(
            completed.length === 1
              ? `“${first.title.trim() || 'Untitled note'}” was moved to Done.`
              : `${completed.length} dated notes were moved to Done.`,
          );
        }
        await notifyUpcomingReminders(now);

        // Read after the sweep so notes it just completed are skipped.
        const notes = await db.notes.toArray();

        // Alarm notes ring at their moment. Only the active watcher marks an
        // alarm as fired, so React's development double-mount cannot swallow
        // the first ring.
        const dueAlarms = collectDueAlarms(notes, { now });
        if (active && dueAlarms.length > 0) {
          markAlarmsFired(dueAlarms, now);
          alarmsRef.current = [...alarmsRef.current, ...dueAlarms];
          setAlarms(alarmsRef.current);
        }

        // Ask before completing a timed note. The prompt is shown once per
        // note/day; the note still auto-completes the next day.
        const prompts = collectDueNotePrompts(notes, {
          now,
          excludeIds: excluded,
        });
        if (
          active &&
          !duePromptRef.current &&
          alarmsRef.current.length === 0 &&
          prompts.length > 0
        ) {
          const next = prompts[0];
          markDueNotePromptSeen(next.key);
          duePromptRef.current = next;
          setDuePrompt(next);
        }
      } catch (error) {
        console.error('Could not check dated notes', error);
      } finally {
        busy = false;
      }
    };

    // Alarms need to ring on time, not at the next minute mark. While the
    // next one is close, a one-shot timer wakes the watcher exactly then; the
    // regular sweep picks up anything further out.
    let alarmTimer: number | null = null;
    const scheduleNextAlarm = async () => {
      if (alarmTimer !== null) {
        window.clearTimeout(alarmTimer);
        alarmTimer = null;
      }
      try {
        const notes = await db.notes.toArray();
        if (!active) return;
        const next = nextAlarmMoment(notes);
        if (next === null) return;
        const delay = next - Date.now();
        if (delay <= 0 || delay > 2 * 60_000) return;
        alarmTimer = window.setTimeout(() => {
          alarmTimer = null;
          void run();
        }, delay + 200);
      } catch {
        // The one-minute sweep will try again.
      }
    };

    const tick = () => {
      void run().then(scheduleNextAlarm);
    };

    void tick();
    const timer = window.setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    window.addEventListener('online', tick);

    return () => {
      active = false;
      window.clearInterval(timer);
      if (alarmTimer !== null) window.clearTimeout(alarmTimer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
      window.removeEventListener('online', tick);
    };
  }, []);

  const closeDuePrompt = useCallback(() => {
    duePromptRef.current = null;
    setDuePrompt(null);
  }, []);

  const handleDueDone = useCallback(async () => {
    const prompt = duePromptRef.current;
    if (!prompt) return;
    try {
      await markDatedNoteDone(prompt.note.id);
      closeDuePrompt();
      setToast(`“${prompt.title}” was moved to Done.`);
    } catch (error) {
      console.error('Could not mark the note as done', error);
      setToast('Could not update that note.');
    }
  }, [closeDuePrompt]);

  const currentAlarm = alarms[0] ?? null;
  const currentAlarmKey = currentAlarm?.key ?? null;

  // Ring while an alarm is on screen, and stop as soon as it is dismissed or
  // replaced by the next queued alarm.
  useEffect(() => {
    if (!currentAlarmKey) return;
    playAlarmSound();
    return () => stopAlarmSound();
  }, [currentAlarmKey]);

  const handleStopAlarm = useCallback(() => {
    stopAlarmSound();
    alarmsRef.current = alarmsRef.current.slice(1);
    setAlarms(alarmsRef.current);
  }, []);

  const handleOpenAlarm = useCallback(() => {
    const alarm = alarmsRef.current[0];
    handleStopAlarm();
    if (alarm) {
      window.location.hash = `#/n/${encodeURIComponent(alarm.note.id)}`;
    }
  }, [handleStopAlarm]);

  return (
    <>
      <AlarmDialog
        alarm={currentAlarm}
        remaining={Math.max(0, alarms.length - 1)}
        onStop={handleStopAlarm}
        onOpen={handleOpenAlarm}
      />
      <Snackbar
        open={Boolean(duePrompt)}
        autoHideDuration={15000}
        onClose={closeDuePrompt}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ mb: 7 }}
      >
        <Alert
          severity="warning"
          variant="filled"
          onClose={closeDuePrompt}
          action={
            <>
              <Button
                color="inherit"
                size="small"
                onClick={() => void handleDueDone()}
              >
                Mark done
              </Button>
              <Button color="inherit" size="small" onClick={closeDuePrompt}>
                Later
              </Button>
            </>
          }
          sx={{ borderRadius: '8px' }}
        >
          {duePrompt ? `“${duePrompt.title}” is due. Mark it as done?` : ''}
        </Alert>
      </Snackbar>

      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={6000}
        onClose={() => setToast(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ mb: 7 }}
      >
        <Alert
          severity="info"
          variant="filled"
          onClose={() => setToast(null)}
          sx={{ borderRadius: '8px' }}
        >
          {toast}
        </Alert>
      </Snackbar>
    </>
  );
}

export default function App() {
  return (
    <>
      <HashRouter>
        <Routes>
          <Route path="/" element={<BoardPage />} />
          <Route
            path="/calendar"
            element={
              <Suspense fallback={<PageFallback />}>
                <CalendarPage />
              </Suspense>
            }
          />
          <Route
            path="/n/:id"
            element={
              <Suspense fallback={<PageFallback />}>
                <EditorPage />
              </Suspense>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </HashRouter>
      <DatedNoteWatcher />
      <ShareTargetStatus />
      <PwaStatus />
    </>
  );
}
