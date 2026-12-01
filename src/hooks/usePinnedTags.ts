import { useCallback, useEffect, useState } from 'react';
import { normalizeTags } from '../lib/tags';

const STORAGE_KEY = 'my-workspace:pinned-tags';

function readPinnedTags(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return normalizeTags(
      parsed.filter((value): value is string => typeof value === 'string'),
    );
  } catch {
    // localStorage can be unavailable in private modes.
    return [];
  }
}

function writePinnedTags(tags: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tags));
  } catch {
    // ignore
  }
}

/**
 * Favourite tags shown first in the tag dock. Kept in localStorage because
 * they are a per-device preference rather than note data.
 */
export function usePinnedTags() {
  const [pinnedTags, setPinnedTags] = useState<string[]>(readPinnedTags);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) setPinnedTags(readPinnedTags());
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const togglePinnedTag = useCallback((tag: string) => {
    setPinnedTags((current) => {
      const next = current.includes(tag)
        ? current.filter((item) => item !== tag)
        : [...current, tag];
      writePinnedTags(next);
      return next;
    });
  }, []);

  return { pinnedTags, togglePinnedTag };
}
