import type { Note } from '../types';
import { db } from '../db/db';
import {
  formatTimeLabel,
  isContentlessNote,
  parseDateTag,
  type DateTagInfo,
} from './calendar';
import { isBlankNote, excerpt } from './text';
import { isDoneTag, setDoneTag } from './tags';

const DAY_MS = 86_400_000;
/** How far ahead of a timed note a browser notification is shown. */
const NOTIFICATION_LEAD_MS = 30 * 60 * 1000;
const NOTIFIED_STORAGE_KEY = 'lonoto:reminders:notified';
const ENABLED_STORAGE_KEY = 'lonoto:reminders:notifications';

export interface DateReminder {
  note: Note;
  info: DateTagInfo;
  /** First instant the entry is relevant. */
  start: number;
  /** Instant after which the entry has passed. */
  end: number;
  allDay: boolean;
  /** Local calendar-day distance from today: 0 = today, 1 = tomorrow, … */
  dayOffset: number;
}

function startOfLocalDay(date: Date): number {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    0,
    0,
    0,
    0,
  ).getTime();
}

function endOfLocalDay(date: Date): number {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + 1,
    0,
    0,
    0,
    0,
  ).getTime();
}

function localDayNumber(seconds: number): number {
  const date = new Date(seconds);
  return Math.round(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS,
  );
}

/** Start and end of the moment a tag covers, in milliseconds. */
export function dateTagWindow(info: DateTagInfo): {
  start: number;
  end: number;
  allDay: boolean;
} {
  if (info.isPeriod && info.endDate) {
    if (info.periodHasTime) {
      return {
        start: info.date.getTime(),
        end: info.endDate.getTime(),
        allDay: false,
      };
    }
    return {
      start: startOfLocalDay(info.date),
      end: endOfLocalDay(info.endDate),
      allDay: true,
    };
  }

  if (info.hasTime) {
    return {
      start: info.date.getTime(),
      end: info.date.getTime(),
      allDay: false,
    };
  }

  return {
    start: startOfLocalDay(info.date),
    end: endOfLocalDay(info.date),
    allDay: true,
  };
}

function dateTags(note: Note): DateTagInfo[] {
  const infos: DateTagInfo[] = [];
  for (const tag of note.tags) {
    const info = parseDateTag(tag);
    if (info) infos.push(info);
  }
  return infos;
}

/**
 * Next occurrence of every note that has a date still ahead of `now`, one entry
 * per note. Notes in Done, empty notes, and notes whose dates all passed are
 * left out.
 */
export function collectUpcomingReminders(
  notes: readonly Note[],
  now = Date.now(),
): DateReminder[] {
  const reminders: DateReminder[] = [];

  for (const note of notes) {
    if (note.tags.some(isDoneTag) || isBlankNote(note) || isContentlessNote(note)) {
      continue;
    }

    let best: DateReminder | null = null;
    for (const info of dateTags(note)) {
      const window = dateTagWindow(info);
      if (window.end <= now) continue;
      const candidate: DateReminder = {
        note,
        info,
        start: window.start,
        end: window.end,
        allDay: window.allDay,
        dayOffset: localDayNumber(window.start) - localDayNumber(now),
      };
      if (!best || candidate.start < best.start) best = candidate;
    }

    if (best) reminders.push(best);
  }

  return reminders.sort(
    (a, b) =>
      a.start - b.start ||
      a.note.title.localeCompare(b.note.title) ||
      a.note.id.localeCompare(b.note.id),
  );
}

export function reminderKey(reminder: DateReminder): string {
  return `${reminder.note.id}|${reminder.info.tag}|${reminder.start}`;
}

function shortDay(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
  }).format(date);
}

/** "Today, 17:00", "Tomorrow", "Fri", "12 Dec" and similar. */
export function formatReminderWhen(
  reminder: DateReminder,
  now = Date.now(),
): string {
  const start = new Date(reminder.start);
  const offset = localDayNumber(reminder.start) - localDayNumber(now);
  let day: string;
  if (offset <= 0) {
    day = 'Today';
  } else if (offset === 1) {
    day = 'Tomorrow';
  } else if (offset < 7) {
    day = new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(start);
  } else {
    day = shortDay(start);
  }

  const time = reminder.allDay ? '' : formatTimeLabel(start);
  if (!time) return day;

  // A timed entry that already started but has not ended yet reads better as
  // "Now" than as a time in the past.
  if (reminder.start < now && reminder.end > now) return `${day}, now`;
  return `${day}, ${time}`;
}

/**
 * True when every date tag on the note has passed. The `updatedAt` guard keeps
 * notes written about a past date (a diary entry, or a day picked in the
 * calendar) on the board instead of completing them the moment they are made.
 */
export function shouldAutoCompleteDatedNote(note: Note, now = Date.now()): boolean {
  if (note.tags.some(isDoneTag) || isBlankNote(note) || isContentlessNote(note)) {
    return false;
  }
  const infos = dateTags(note);
  if (infos.length === 0) return false;

  const windows = infos.map(dateTagWindow);
  const latestEnd = Math.max(...windows.map((window) => window.end));
  if (latestEnd > now) return false;
  return note.updatedAt <= latestEnd;
}

let sweepInFlight: Promise<Note[]> | null = null;

/**
 * Move every dated note whose date has passed into Done. Returns the notes that
 * were changed. Safe to call often: notes already carrying `done` are skipped.
 */
export function autoCompleteDatedNotes(options: {
  now?: number;
  excludeIds?: ReadonlySet<string>;
} = {}): Promise<Note[]> {
  if (sweepInFlight) return sweepInFlight;

  const run = async (): Promise<Note[]> => {
    const now = options.now ?? Date.now();
    const notes = await db.notes.toArray();
    const completed = notes.filter(
      (note) =>
        !options.excludeIds?.has(note.id) &&
        shouldAutoCompleteDatedNote(note, now),
    );
    if (completed.length === 0) return [];

    await db.notes.bulkUpdate(
      completed.map((note) => ({
        key: note.id,
        changes: { tags: setDoneTag(note.tags, true) },
      })),
    );
    return completed;
  };

  sweepInFlight = run().finally(() => {
    sweepInFlight = null;
  });
  return sweepInFlight;
}

interface NotifiedMap {
  [key: string]: number;
}

function readNotified(): NotifiedMap {
  try {
    const raw = localStorage.getItem(NOTIFIED_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const entries = Object.entries(parsed as Record<string, unknown>);
    const map: NotifiedMap = {};
    for (const [key, value] of entries) {
      if (typeof value === 'number' && Number.isFinite(value)) map[key] = value;
    }
    return map;
  } catch {
    return {};
  }
}

function writeNotified(map: NotifiedMap): void {
  // Keep the store small: drop anything older than a week.
  const cutoff = Date.now() - 7 * DAY_MS;
  const trimmed: NotifiedMap = {};
  for (const [key, value] of Object.entries(map)) {
    if (value >= cutoff) trimmed[key] = value;
  }
  try {
    localStorage.setItem(NOTIFIED_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // private mode or quota; notifications just repeat next time
  }
}

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export type ReminderPermission = NotificationPermission | 'unsupported';

export function reminderPermission(): ReminderPermission {
  return notificationsSupported() ? Notification.permission : 'unsupported';
}

export function reminderNotificationsEnabled(): boolean {
  if (!notificationsSupported() || Notification.permission !== 'granted') {
    return false;
  }
  try {
    return localStorage.getItem(ENABLED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setReminderNotificationsEnabled(enabled: boolean): void {
  try {
    if (enabled) localStorage.setItem(ENABLED_STORAGE_KEY, '1');
    else localStorage.removeItem(ENABLED_STORAGE_KEY);
  } catch {
    // ignore
  }
}

async function showNotification(
  title: string,
  body: string,
  noteId: string,
): Promise<void> {
  const options: NotificationOptions = {
    body,
    tag: `lonoto-${noteId}`,
    data: { noteId },
    icon: `${import.meta.env.BASE_URL}icons/pwa-192x192.png`,
  };

  // The page-level API lets a click jump straight to the note. Mobile browsers
  // refuse it, so fall back to a service-worker notification there.
  try {
    const notification = new Notification(title, options);
    notification.onclick = () => {
      window.focus();
      window.location.hash = `#/n/${noteId}`;
      notification.close();
    };
    return;
  } catch {
    // fall through to the service worker
  }

  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) {
      await registration.showNotification(title, options);
    }
  } catch {
    // the browser refused; nothing else to do
  }
}

/**
 * Show a browser notification for timed notes starting in the next 30 minutes.
 * Only runs while the app is open, which is the only reliable option without a
 * push server. Each note/tag occurrence is announced once.
 */
export async function notifyUpcomingReminders(
  now = Date.now(),
): Promise<DateReminder[]> {
  if (!reminderNotificationsEnabled()) return [];

  const notes = await db.notes.toArray();
  const candidates = collectUpcomingReminders(notes, now).filter(
    (reminder) =>
      !reminder.allDay &&
      reminder.start >= now &&
      reminder.start - now <= NOTIFICATION_LEAD_MS,
  );
  if (candidates.length === 0) return [];

  const notified = readNotified();
  const fresh = candidates.filter((reminder) => !notified[reminderKey(reminder)]);
  if (fresh.length === 0) return [];

  for (const reminder of fresh) {
    const title = reminder.note.title.trim() || 'Untitled note';
    const detail = formatReminderWhen(reminder, now);
    const noteExcerpt = excerpt(reminder.note, 120);
    await showNotification(
      title,
      noteExcerpt ? `${detail} · ${noteExcerpt}` : `Dated note · ${detail}`,
      reminder.note.id,
    );
    notified[reminderKey(reminder)] = now;
  }
  writeNotified(notified);

  return fresh;
}
