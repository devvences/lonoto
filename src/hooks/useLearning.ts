import { useEffect, useState } from 'react';
import {
  LEARNING_CHANGED_EVENT,
  learningEnabled,
} from '../lib/learning';

/** Reactive view of the on-device suggestions setting. */
export function useLearningEnabled(): boolean {
  const [enabled, setEnabled] = useState(learningEnabled);

  useEffect(() => {
    const sync = () => setEnabled(learningEnabled());
    window.addEventListener(LEARNING_CHANGED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(LEARNING_CHANGED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return enabled;
}
