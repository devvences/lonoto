import type { Note } from '../types';
import { formatTimeLabel, parseDateTag, type DateTagInfo } from './calendar';
import { isBlankNote } from './text';
import { isDoneTag } from './tags';

/** Ordinary tag that turns a dated note into an alarm. */
export const ALARM_TAG = 'alarm';

/** All-day alarm notes ring at this local hour. */
const ALL_DAY_ALARM_HOUR = 9;
/** How late an alarm may still ring when the app opens after the moment. */
const ALARM_GRACE_MS = 10 * 60 * 1000;
/** Stop a ringing alarm on its own after this long; the dialog stays open. */
const RING_DURATION_MS = 60_000;
const FIRED_STORAGE_KEY = 'lonoto:alarms:fired';
const DAY_MS = 86_400_000;

export function isAlarmTag(tag: string): boolean {
  return tag.trim().toLowerCase() === ALARM_TAG;
}

export function isAlarmNote(note: Note): boolean {
  return note.tags.some(isAlarmTag);
}

/** Short confirmation shown when the alarm tag is added. */
export function alarmTagHint(tags: readonly string[]): string | null {
  if (!tags.some(isAlarmTag)) return null;
  const hasTime = tags.some((tag) => parseDateTag(tag)?.hasTime === true);
  return hasTime
    ? 'Alarm set for its date and time.'
    : 'Alarm added. Give the note a date and time; a date-only alarm rings at 09:00.';
}

export interface AlarmEntry {
  note: Note;
  info: DateTagInfo;
  /** Moment the alarm rings. */
  start: number;
  /** Unique per note/tag/moment, used to ring only once. */
  key: string;
}

/** The moment an alarm tag rings: its time, or 09:00 for an all-day date. */
function alarmMoment(info: DateTagInfo): number {
  if (info.hasTime) return info.date.getTime();
  return new Date(
    info.date.getFullYear(),
    info.date.getMonth(),
    info.date.getDate(),
    ALL_DAY_ALARM_HOUR,
    0,
    0,
    0,
  ).getTime();
}

interface FiredMap {
  [key: string]: number;
}

function readFired(): FiredMap {
  try {
    const raw = localStorage.getItem(FIRED_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const map: FiredMap = {};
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

function writeFired(map: FiredMap): void {
  // Keep the store small: drop anything older than a week.
  const cutoff = Date.now() - 7 * DAY_MS;
  const trimmed: FiredMap = {};
  for (const [key, value] of Object.entries(map)) {
    if (value >= cutoff) trimmed[key] = value;
  }
  try {
    localStorage.setItem(FIRED_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // private mode or quota; the alarm may ring again, which is harmless
  }
}

/**
 * Alarm notes whose moment has arrived, oldest first. Only notes carrying the
 * `alarm` tag count; notes in Done are ignored. `markAlarmsFired` records the
 * result so a one-minute polling loop cannot ring the same alarm twice.
 */
export function collectDueAlarms(
  notes: readonly Note[],
  options: { now?: number; graceMs?: number } = {},
): AlarmEntry[] {
  const now = options.now ?? Date.now();
  const grace = options.graceMs ?? ALARM_GRACE_MS;
  const fired = readFired();
  const due: AlarmEntry[] = [];

  for (const note of notes) {
    if (note.tags.some(isDoneTag) || isBlankNote(note)) continue;
    if (!isAlarmNote(note)) continue;

    for (const tag of note.tags) {
      const info = parseDateTag(tag);
      if (!info) continue;
      const start = alarmMoment(info);
      if (start > now || start < now - grace) continue;
      const key = `${note.id}|${info.tag}|${start}`;
      if (fired[key]) continue;
      due.push({ note, info, start, key });
    }
  }

  return due.sort(
    (a, b) => a.start - b.start || a.key.localeCompare(b.key),
  );
}

/** Remember that these alarms have rung so they are not offered again. */
export function markAlarmsFired(
  alarms: readonly AlarmEntry[],
  now = Date.now(),
): void {
  if (alarms.length === 0) return;
  const fired = readFired();
  for (const alarm of alarms) fired[alarm.key] = now;
  writeFired(fired);
}

/**
 * The next future alarm moment, if any. Used to wake the watcher exactly on
 * time instead of waiting for the next one-minute sweep.
 */
export function nextAlarmMoment(
  notes: readonly Note[],
  now = Date.now(),
): number | null {
  const fired = readFired();
  let best: number | null = null;

  for (const note of notes) {
    if (note.tags.some(isDoneTag) || isBlankNote(note)) continue;
    if (!isAlarmNote(note)) continue;

    for (const tag of note.tags) {
      const info = parseDateTag(tag);
      if (!info) continue;
      const start = alarmMoment(info);
      if (start <= now) continue;
      if (fired[`${note.id}|${info.tag}|${start}`]) continue;
      if (best === null || start < best) best = start;
    }
  }

  return best;
}

/** Time the alarm rings: its own time, or 09:00 for a date-only tag. */
export function formatAlarmTime(info: DateTagInfo): string {
  return formatTimeLabel(new Date(alarmMoment(info)));
}

interface AudioHandle {
  timer: number;
  stopTimer: number;
}

let ringing: AudioHandle | null = null;
let sharedContext: AudioContext | null = null;

function audioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

function getContext(): AudioContext | null {
  if (!sharedContext) sharedContext = audioContext();
  return sharedContext;
}

/**
 * Browsers only let audio start after a user gesture. Calling this from the
 * first tap or key press creates and resumes the shared context, so a later
 * alarm can ring without the page having to ask again.
 */
export function unlockAlarmSound(): void {
  const context = getContext();
  if (context && context.state === 'suspended') {
    void context.resume().catch(() => undefined);
  }
}

/**
 * Play a repeating two-tone alarm for a minute, or until `stopAlarmSound()`.
 * Uses the Web Audio API so no sound file has to be downloaded or cached.
 */
export function playAlarmSound(durationMs = RING_DURATION_MS): void {
  stopAlarmSound();
  const context = getContext();
  if (!context) return;
  void context.resume().catch(() => undefined);

  const beep = (at: number, frequency: number) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'square';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.2, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(at);
    oscillator.stop(at + 0.2);
  };

  const pattern = () => {
    const now = context.currentTime;
    beep(now, 880);
    beep(now + 0.24, 660);
    beep(now + 0.48, 880);
  };

  pattern();
  const timer = window.setInterval(pattern, 1500);
  const stopTimer = window.setTimeout(() => {
    stopAlarmSound();
  }, durationMs);

  try {
    navigator.vibrate?.([350, 150, 350, 150, 350]);
  } catch {
    // vibration is optional
  }

  ringing = { timer, stopTimer };
}

export function stopAlarmSound(): void {
  if (!ringing) return;
  const { timer, stopTimer } = ringing;
  ringing = null;
  window.clearInterval(timer);
  window.clearTimeout(stopTimer);
}
