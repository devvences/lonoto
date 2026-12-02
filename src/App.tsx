import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Snackbar } from '@mui/material';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useRegisterSW } from 'virtual:pwa-register/react';
import BoardPage from './pages/BoardPage';
import { reloadFromNetwork } from './lib/pwa';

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
          sx={{ borderRadius: 2 }}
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
      <PwaStatus />
    </>
  );
}
