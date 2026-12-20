import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import AppErrorBoundary from './components/AppErrorBoundary';
import { recoverFromChunkError } from './lib/chunkRecovery';
import { ThemeModeProvider } from './theme-mode';
import './styles.css';

// A missing hashed route chunk means this page is running against an outdated
// app shell. Recover with a fresh copy instead of failing the lazy import.
window.addEventListener('vite:preloadError', () => {
  recoverFromChunkError();
});

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element not found');

createRoot(rootElement).render(
  <StrictMode>
    <ThemeModeProvider>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </ThemeModeProvider>
  </StrictMode>,
);
