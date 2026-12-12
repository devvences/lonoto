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
const NOTIFIED_STORAGE_KEY = 'lonoto:reminders:notified';
const ENABLED_STORAGE_KEY = 'lonoto:reminders:notifications';
const PROMPTED_STORAGE_KEY = 'lonoto:reminders:prompted';
/** Evening reminder for everything happening the next day. */
const DAY_BEFORE_HOUR = 18;
/** Morning-of reminder, when the event is far enough away to justify it. */
const MORNING_HOUR = 8;
const MORNING_MINUTE = 30;
/** A timed note gets a final reminder this long before it starts. */
const SOON_LEAD_MS = 30 * 60 * 1000;

export interface DateReminder {
  note: Note;
  info: DateTagInfo;
  /** First instant the entry is relevant. */
  start: number;
  /** Instant after which the entry has passed. */
  end: number;
  /**
   * Start of the local day after the entry's last day. The note is kept in
   * "Coming up" until then and only auto-completes from this instant.
   */
  dayEnd: number;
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
 * Next occurrence of every note that has a date on or after today, one entry
 * per note. Notes in Done, empty notes, and notes whose last dated day has
 * passed are left out. A timed note whose time has passed stays listed until
 * the end of its day so it can be marked done.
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
      // Keep an entry listed through the whole of its last day. A timed note
      // therefore stays visible after its start time and is only completed the
      // next day, when the user has had a chance to mark it done themselves.
      const dayEnd = endOfLocalDay(info.endDate ?? info.date);
      if (dayEnd <= now) continue;
      const candidate: DateReminder = {
        note,
        info,
        start: window.start,
        end: window.end,
        dayEnd,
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

/**
 * True when the reminder covers any part of the current local day. An event
 * that started yesterday and runs into today counts, and so does an all-day
 * entry. This is what lets the board lift today's events above pinned notes.
 */
export function isReminderToday(
  reminder: DateReminder,
  now = Date.now(),
): boolean {
  const today = new Date(now);
  return (
    reminder.start < endOfLocalDay(today) &&
    reminder.dayEnd > startOfLocalDay(today)
  );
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

  // A timed entry that has already started is waiting to be marked done.
  if (reminder.start <= now) return `${day}, now`;
  return `${day}, ${time}`;
}

export type ReminderNotificationKind =
  | 'day-before'
  | 'morning'
  | 'soon'
  | 'due';

export interface ReminderNotification {
  reminder: DateReminder;
  kind: ReminderNotificationKind;
  /** First instant this notification is relevant. */
  dueAt: number;
  /** After this instant it is stale and must not be shown. */
  until: number;
  key: string;
  title: string;
  body: string;
}

function atLocalTime(day: Date, hours: number, minutes = 0): number {
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    hours,
    minutes,
    0,
    0,
  ).getTime();
}

/**
 * Notifications that should be shown now: the evening before, the morning of,
 * half an hour before the start, and once a timed note is due (asking whether
 * to mark it done). Each moment stays relevant for a while so opening the app
 * later in the day still surfaces it, and `note.createdAt` keeps a newly
 * created note from firing a notification for a moment that had already
 * passed.
 */
export function collectReminderNotifications(
  reminders: readonly DateReminder[],
  now = Date.now(),
): ReminderNotification[] {
  const result: ReminderNotification[] = [];

  for (const reminder of reminders) {
    const start = new Date(reminder.start);
    const eventDayStart = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate(),
    ).getTime();
    const createdAt = reminder.note.createdAt;

    const noteTitle = reminder.note.title.trim() || 'Untitled note';
    const noteExcerpt = excerpt(reminder.note, 120);
    const time = reminder.allDay ? 'All day' : formatTimeLabel(start);
    const detail = [time, noteExcerpt].filter(Boolean).join(' · ');

    const push = (
      kind: ReminderNotificationKind,
      dueAt: number,
      until: number,
    ) => {
      const title =
        kind === 'day-before'
          ? `Tomorrow: ${noteTitle}`
          : kind === 'morning'
            ? `Today: ${noteTitle}`
            : kind === 'due'
              ? `${noteTitle} is due now`
              : `${noteTitle} starts soon`;
      const body =
        kind === 'due'
          ? `Mark it as done, or it will be done automatically tomorrow. ${detail}`.trim()
          : detail || `${noteTitle} is coming up.`;
      result.push({
        reminder,
        kind,
        dueAt,
        until,
        key: `${reminderKey(reminder)}|${kind}`,
        title,
        body,
      });
    };

    // Evening before, from 18:00 until midnight.
    const eveningAt = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() - 1,
      DAY_BEFORE_HOUR,
      0,
      0,
      0,
    ).getTime();
    if (
      now >= eveningAt &&
      now < eventDayStart &&
      createdAt <= eveningAt
    ) {
      push('day-before', eveningAt, eventDayStart);
    }

    // Morning of the event. A timed note starting right after 08:30 is covered
    // by the final "soon" reminder instead, so it is not announced twice.
    const morningAt = atLocalTime(start, MORNING_HOUR, MORNING_MINUTE);
    // The morning reminder stops when the final 30-minute reminder takes over.
    const morningUntil = reminder.allDay
      ? reminder.end
      : reminder.start - SOON_LEAD_MS;
    const morningIsUseful =
      reminder.allDay || reminder.start - morningAt >= 2 * 60 * 60 * 1000;
    if (
      morningIsUseful &&
      now >= morningAt &&
      now < morningUntil &&
      createdAt <= morningAt
    ) {
      push('morning', morningAt, morningUntil);
    }

    // Final heads-up before a timed event.
    if (!reminder.allDay) {
      const soonAt = reminder.start - SOON_LEAD_MS;
      if (now >= soonAt && now < reminder.start && createdAt <= soonAt) {
        push('soon', soonAt, reminder.start);
      }

      // The event has started. Ask the user whether it is done instead of
      // completing it immediately; the note auto-completes the next day.
      if (
        now >= reminder.start &&
        now < reminder.dayEnd &&
        localDayNumber(reminder.start) === localDayNumber(now) &&
        createdAt <= reminder.start
      ) {
        push('due', reminder.start, reminder.dayEnd);
      }
    }
  }

  return result.sort((a, b) => a.dueAt - b.dueAt);
}

/**
 * First instant a dated note may move to Done: the start of the day after its
 * last dated day. Timed notes therefore stay on the board for the rest of
 * their day, even after the time has passed.
 */
export function datedNoteAutoDoneAt(note: Note): number | null {
  const infos = dateTags(note);
  if (infos.length === 0) return null;
  return Math.max(
    ...infos.map((info) => endOfLocalDay(info.endDate ?? info.date)),
  );
}

/**
 * True once the day after the note's last dated day has begun. The `updatedAt`
 * guard keeps notes written about a past date (a diary entry, or a day picked
 * in the calendar) on the board instead of completing them the moment they are
 * made.
 */
export function shouldAutoCompleteDatedNote(note: Note, now = Date.now()): boolean {
  if (note.tags.some(isDoneTag) || isBlankNote(note) || isContentlessNote(note)) {
    return false;
  }
  const autoDoneAt = datedNoteAutoDoneAt(note);
  if (autoDoneAt === null || autoDoneAt > now) return false;
  return note.updatedAt <= autoDoneAt;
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

/** Mark a note as done from a due reminder without changing its saved text. */
export async function markDatedNoteDone(noteId: string): Promise<void> {
  const note = await db.notes.get(noteId);
  if (!note) return;
  await db.notes.update(noteId, { tags: setDoneTag(note.tags, true) });
}

const DUE_PROMPT_STORAGE_KEY = 'lonoto:reminders:due-prompts';

export interface DueNotePrompt {
  note: Note;
  reminder: DateReminder;
  title: string;
  key: string;
}

function readDuePrompts(): NotifiedMap {
  try {
    const raw = localStorage.getItem(DUE_PROMPT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const map: NotifiedMap = {};
    for (const [key, value] of Object.entries(
      parsed as Record<string, unknown>,
    )) {
      if (typeof value === 'number' && Number.isFinite(value)) map[key] = value;
    }
    return map;
  } catch {
    return {};
  }
}

function writeDuePrompts(map: NotifiedMap): void {
  const cutoff = Date.now() - 7 * DAY_MS;
  const trimmed: NotifiedMap = {};
  for (const [key, value] of Object.entries(map)) {
    if (value >= cutoff) trimmed[key] = value;
  }
  try {
    localStorage.setItem(DUE_PROMPT_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // private mode or quota; the prompt may repeat, which is harmless
  }
}

/**
 * Timed notes that have started today and not been marked done yet. The caller
 * shows one prompt with a "Mark done" action; `markDueNotePromptSeen` keeps the
 * same note from being offered again on the same day.
 */
export function collectDueNotePrompts(
  notes: readonly Note[],
  options: { now?: number; excludeIds?: ReadonlySet<string> } = {},
): DueNotePrompt[] {
  const now = options.now ?? Date.now();
  const prompted = readDuePrompts();
  const prompts: DueNotePrompt[] = [];

  for (const reminder of collectUpcomingReminders(notes, now)) {
    // All-day notes have no moment to ask about; they simply complete the
    // next day.
    if (reminder.allDay) continue;
    if (options.excludeIds?.has(reminder.note.id)) continue;
    if (reminder.start > now || reminder.dayEnd <= now) continue;
    if (localDayNumber(reminder.start) !== localDayNumber(now)) continue;
    if (reminder.note.createdAt > reminder.start) continue;

    const key = `${reminderKey(reminder)}|due-prompt`;
    if (prompted[key]) continue;

    prompts.push({
      note: reminder.note,
      reminder,
      title: reminder.note.title.trim() || 'Untitled note',
      key,
    });
  }

  return prompts;
}

export function markDueNotePromptSeen(key: string): void {
  const prompted = readDuePrompts();
  prompted[key] = Date.now();
  writeDuePrompts(prompted);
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

/** True once the first-run prompt has been answered or reminders enabled. */
export function reminderPromptSeen(): boolean {
  try {
    return localStorage.getItem(PROMPTED_STORAGE_KEY) === '1';
  } catch {
    return true;
  }
}

export function markReminderPromptSeen(): void {
  try {
    localStorage.setItem(PROMPTED_STORAGE_KEY, '1');
  } catch {
    // ignore
  }
}

/**
 * Ask for notification permission when needed and switch reminders on if the
 * browser agrees. Returns the resulting permission so callers can explain what
 * happened.
 */
export async function enableReminderNotifications(): Promise<ReminderPermission> {
  if (!notificationsSupported()) return 'unsupported';
  let result = Notification.permission;
  if (result === 'default') {
    try {
      result = await Notification.requestPermission();
    } catch {
      // Keep the default permission; the caller can ask again later.
    }
  }
  if (result === 'granted') {
    setReminderNotificationsEnabled(true);
    markReminderPromptSeen();
  }
  return result;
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

  // The page-level API lets a click open the board at the note. Mobile browsers
  // refuse it, so fall back to a service-worker notification there.
  try {
    const notification = new Notification(title, options);
    notification.onclick = () => {
      window.focus();
      // Open the board (not the editor) with a one-shot focus parameter. The
      // board clears it and scrolls/highlights the note.
      window.location.hash = `/?focus=${encodeURIComponent(noteId)}`;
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
 * Show browser notifications for the reminders that are due: the evening
 * before, the morning of, 30 minutes before a timed note, and when a timed note
 * reaches its time. Only runs while the app is open, which is the only reliable
 * option without a push server. Each note/tag/kind is announced once.
 */
export async function notifyUpcomingReminders(
  now = Date.now(),
): Promise<ReminderNotification[]> {
  if (!reminderNotificationsEnabled()) return [];

  const notes = await db.notes.toArray();
  const reminders = collectUpcomingReminders(notes, now);
  const candidates = collectReminderNotifications(reminders, now);
  if (candidates.length === 0) return [];

  const notified = readNotified();
  const fresh = candidates.filter((item) => !notified[item.key]);
  if (fresh.length === 0) return [];

  for (const item of fresh) {
    await showNotification(
      item.title,
      item.body,
      item.reminder.note.id,
    );
    notified[item.key] = now;
  }
  writeNotified(notified);

  return fresh;
}
