import { db } from '../db/db';
import type { NoteUsage } from '../types';

/**
 * Tiny learning layer for the on-device suggestions.
 *
 * Everything here stays in IndexedDB and is intentionally boring: counts,
 * timestamps and fixed-size weekday/hour buckets. The model in `noteModel.ts`
 * turns these signals into tag affinities, time-of-week rhythms, staleness and
 * a "recently used" content vector. There is no network access and no cloud
 * model.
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

const HOURS_PER_DAY = 24;
const DAYS_PER_WEEK = 7;

function zeroBuckets(size: number): number[] {
  return Array.from({ length: size }, () => 0);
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
    hourCounts: zeroBuckets(HOURS_PER_DAY),
    weekdayCounts: zeroBuckets(DAYS_PER_WEEK),
    firstUsedAt: 0,
    lastUsedAt: 0,
    linkClicks: 0,
    lastLinkClickAt: 0,
    linkHourCounts: zeroBuckets(HOURS_PER_DAY),
    linkWeekdayCounts: zeroBuckets(DAYS_PER_WEEK),
    updatedAt: now,
  };
}

/** Patch rows written before the temporal buckets existed. */
function normalizeUsage(usage: NoteUsage): NoteUsage {
  const hours = usage.hourCounts;
  const weekdays = usage.weekdayCounts;
  return {
    ...usage,
    hourCounts:
      Array.isArray(hours) && hours.length === HOURS_PER_DAY
        ? hours
        : zeroBuckets(HOURS_PER_DAY),
    weekdayCounts:
      Array.isArray(weekdays) && weekdays.length === DAYS_PER_WEEK
        ? weekdays
        : zeroBuckets(DAYS_PER_WEEK),
    firstUsedAt:
      usage.firstUsedAt ??
      Math.max(
        usage.lastOpenedAt,
        usage.lastEditedAt,
        usage.lastLinkClickAt ?? 0,
        usage.prioritizedAt,
      ),
    lastUsedAt:
      usage.lastUsedAt ??
      Math.max(
        usage.lastOpenedAt,
        usage.lastEditedAt,
        usage.lastLinkClickAt ?? 0,
        usage.prioritizedAt,
      ),
    linkClicks: usage.linkClicks ?? 0,
    lastLinkClickAt: usage.lastLinkClickAt ?? 0,
    linkHourCounts:
      Array.isArray(usage.linkHourCounts) &&
      usage.linkHourCounts.length === HOURS_PER_DAY
        ? usage.linkHourCounts
        : zeroBuckets(HOURS_PER_DAY),
    linkWeekdayCounts:
      Array.isArray(usage.linkWeekdayCounts) &&
      usage.linkWeekdayCounts.length === DAYS_PER_WEEK
        ? usage.linkWeekdayCounts
        : zeroBuckets(DAYS_PER_WEEK),
  };
}

/**
 * Record *when* the user needed a note. The buckets are bounded (24 + 7
 * numbers), so learning a weekly rhythm costs a few bytes per note instead of
 * an ever-growing event log.
 */
function markUsageTime(usage: NoteUsage, now: number): void {
  const date = new Date(now);
  const hour = date.getHours();
  const weekday = date.getDay();
  usage.hourCounts![hour] = (usage.hourCounts![hour] ?? 0) + 1;
  usage.weekdayCounts![weekday] = (usage.weekdayCounts![weekday] ?? 0) + 1;
  if (!usage.firstUsedAt) usage.firstUsedAt = now;
  usage.lastUsedAt = now;
}

const editThrottle = new Map<string, number>();

export type LearningSignal =
  | 'open'
  | 'edit'
  | 'link'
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
  const usage = existing ? normalizeUsage(existing) : blankUsage(noteId, now);

  switch (signal) {
    case 'open':
      usage.opens += 1;
      usage.lastOpenedAt = now;
      markUsageTime(usage, now);
      break;
    case 'edit':
      usage.edits += 1;
      usage.lastEditedAt = now;
      markUsageTime(usage, now);
      break;
    case 'link':
      // Clicking the saved URL is the real "use" of a link note. Keep a
      // dedicated count and weekday/hour buckets so this link's click habit is
      // not diluted by opening the note to edit it.
      usage.linkClicks = (usage.linkClicks ?? 0) + 1;
      usage.lastLinkClickAt = now;
      {
        const clickDate = new Date(now);
        const clickHours =
          usage.linkHourCounts ?? zeroBuckets(HOURS_PER_DAY);
        const clickWeekdays =
          usage.linkWeekdayCounts ?? zeroBuckets(DAYS_PER_WEEK);
        clickHours[clickDate.getHours()] += 1;
        clickWeekdays[clickDate.getDay()] += 1;
        usage.linkHourCounts = clickHours;
        usage.linkWeekdayCounts = clickWeekdays;
      }
      markUsageTime(usage, now);
      break;
    case 'impression':
      // Impressions happen because the model showed the card, not because the
      // user needed the note, so they deliberately do not shape the rhythm.
      usage.impressions += 1;
      usage.lastImpressionAt = now;
      break;
    case 'dismiss':
      usage.dismissals += 1;
      usage.dismissedUntil = now + DISMISS_MS;
      break;
    case 'prioritize':
      usage.prioritizedAt = now;
      markUsageTime(usage, now);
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

/** A `link` note's saved URL was opened. Learns the weekday/hour habit. */
export function recordLinkClick(noteId: string): void {
  record(noteId, 'link');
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

