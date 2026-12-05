import { db } from '../db/db';
import type { NoteUsage } from '../types';

/**
 * Tiny learning layer for the on-device suggestions.
 *
 * Everything here stays in IndexedDB and is intentionally boring: counts and
 * timestamps only. The model in `noteModel.ts` turns these signals into tag
 * affinities, recency weights and a "recently used" content vector. There is no
 * network access and no cloud model.
 */

const ENABLED_STORAGE_KEY = 'lonoto:learning:enabled';
export const LEARNING_CHANGED_EVENT = 'lonoto:learning:changed';

/** Edits are recorded at most once per note per this window. */
const EDIT_THROTTLE_MS = 45_000;
/** Dismissing a suggestion hides that note for this long. */
const DISMISS_MS = 14 * 86_400_000;

export function learningEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setLearningEnabled(enabled: boolean): void {
  try {
    if (enabled) localStorage.removeItem(ENABLED_STORAGE_KEY);
    else localStorage.setItem(ENABLED_STORAGE_KEY, '0');
  } catch {
    // private mode: the in-memory default still applies for this session
  }
  window.dispatchEvent(new Event(LEARNING_CHANGED_EVENT));
}

function blankUsage(noteId: string, now = Date.now()): NoteUsage {
  return {
    noteId,
    opens: 0,
    edits: 0,
    impressions: 0,
    dismissals: 0,
    lastOpenedAt: 0,
    lastEditedAt: 0,
    lastImpressionAt: 0,
    dismissedUntil: 0,
    prioritizedAt: 0,
    updatedAt: now,
  };
}

const editThrottle = new Map<string, number>();

export type LearningSignal =
  | 'open'
  | 'edit'
  | 'impression'
  | 'dismiss'
  | 'prioritize';

async function applySignal(
  noteId: string,
  signal: LearningSignal,
): Promise<void> {
  if (!learningEnabled()) return;
  const now = Date.now();
  const existing = await db.usage.get(noteId);
  const usage = existing ?? blankUsage(noteId, now);

  switch (signal) {
    case 'open':
      usage.opens += 1;
      usage.lastOpenedAt = now;
      break;
    case 'edit':
      usage.edits += 1;
      usage.lastEditedAt = now;
      break;
    case 'impression':
      usage.impressions += 1;
      usage.lastImpressionAt = now;
      break;
    case 'dismiss':
      usage.dismissals += 1;
      usage.dismissedUntil = now + DISMISS_MS;
      break;
    case 'prioritize':
      usage.prioritizedAt = now;
      break;
  }

  usage.updatedAt = now;
  await db.usage.put(usage);
}

/** Fire-and-forget: interaction tracking must never block the UI. */
function record(noteId: string, signal: LearningSignal): void {
  void applySignal(noteId, signal).catch((error) => {
    console.warn('Could not record a local learning signal', error);
  });
}

export function recordNoteOpen(noteId: string): void {
  record(noteId, 'open');
}

export function recordNoteEdit(noteId: string): void {
  if (!learningEnabled()) return;
  const now = Date.now();
  const last = editThrottle.get(noteId) ?? 0;
  if (now - last < EDIT_THROTTLE_MS) return;
  editThrottle.set(noteId, now);
  record(noteId, 'edit');
}

export function recordSuggestionDismiss(noteId: string): void {
  record(noteId, 'dismiss');
}

export function recordSuggestionPrioritized(noteId: string): void {
  record(noteId, 'prioritize');
}

// Only count one impression per note per app session. The strip can re-render
// many times while the user works, and repeated writes would add no signal.
const impressedThisSession = new Set<string>();

export function recordSuggestionImpressions(noteIds: readonly string[]): void {
  if (!learningEnabled() || noteIds.length === 0) return;
  const fresh = noteIds.filter((id) => !impressedThisSession.has(id));
  if (fresh.length === 0) return;
  for (const id of fresh) impressedThisSession.add(id);

  void db
    .transaction('rw', db.usage, async () => {
      for (const noteId of fresh) {
        const now = Date.now();
        const usage = (await db.usage.get(noteId)) ?? blankUsage(noteId, now);
        usage.impressions += 1;
        usage.lastImpressionAt = now;
        usage.updatedAt = now;
        await db.usage.put(usage);
      }
    })
    .catch((error) => {
      console.warn('Could not record suggestion impressions', error);
    });
}

/** Forget every learned signal. Notes are untouched. */
export async function forgetLearning(): Promise<void> {
  await db.usage.clear();
  editThrottle.clear();
  impressedThisSession.clear();
  window.dispatchEvent(new Event(LEARNING_CHANGED_EVENT));
}

