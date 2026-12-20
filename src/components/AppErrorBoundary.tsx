import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Box, Button, Paper, Stack, Typography } from '@mui/material';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import { isChunkLoadError, recoverFromChunkError } from '../lib/chunkRecovery';
import { reloadFromNetwork } from '../lib/pwa';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Catches render errors and failed lazy-route imports so the app shows a
 * recovery screen instead of leaving the root empty (a blank/black page).
 */
export default class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('The app failed to render', error, info.componentStack);
    if (isChunkLoadError(error)) {
      recoverFromChunkError();
    }
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    const staleChunk = isChunkLoadError(error);

    return (
      <Box
        sx={{
          minHeight: '100dvh',
          display: 'grid',
          placeItems: 'center',
          px: 2.5,
          py: 4,
        }}
      >
        <Paper
          elevation={0}
          sx={{
            width: '100%',
            maxWidth: 420,
            p: 3,
            borderRadius: '24px',
            border: 1,
            borderColor: 'outlineVariant',
          }}
        >
          <Stack spacing={1.5}>
            <Typography variant="h5">
              {staleChunk ? 'A new version is ready' : 'Something went wrong'}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {staleChunk
                ? 'The app could not load part of this page because an update was released. Reload to get the latest version. Your notes are saved on this device.'
                : 'The page ran into an unexpected problem. Reloading usually fixes it. Your notes are saved on this device.'}
            </Typography>
            <Stack direction="row" spacing={1} sx={{ pt: 0.5 }}>
              <Button
                variant="contained"
                startIcon={<RefreshRoundedIcon />}
                onClick={() => void reloadFromNetwork()}
              >
                Reload
              </Button>
              <Button
                onClick={() => {
                  window.location.hash = '#/';
                  window.location.reload();
                }}
              >
                Back to board
              </Button>
            </Stack>
          </Stack>
        </Paper>
      </Box>
    );
  }
}
