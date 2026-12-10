import type { Note, NoteUsage } from '../types';
import { isContentlessNote, isDateTag } from './calendar';
import { extractOutline, type OutlineItem } from './outline';
import { isRecipeNote } from './recipe';
import { isDoneTag } from './tags';
import { normalizeText } from './text';

/**
 * On-device note model.
 *
 * This is deliberately small and dependency-free instead of a full TensorFlow
 * bundle:
 *
 * - notes are turned into TF-IDF vectors (title, tags and body text),
 * - interactions from `learning.ts` become tag affinities and recency weights,
 * - recently opened/edited notes are blended into a "recent interests" vector,
 * - fixed weekday/hour buckets become per-tag rhythms, so the board can predict
 *   "movies on Friday evening" or "work on Monday morning",
 * - staleness and each note's own cadence decide what is due to resurface,
 * - notes are ranked by cosine similarity + learned usage + time context
 *   instead of a cloud service.
 *
 * Everything runs in the page, so the model works offline and no note ever
 * leaves the browser.
 */

const DAY_MS = 86_400_000;

const STOPWORDS = new Set(
  (
    'a an and are as at be been but by can could did do does for from had has ' +
    'have he her him his how i if in into is it its just like me more most my ' +
    'no not now of on one only or other our out over said same she should so ' +
    'some than that the their them then there these they this those to too up ' +
    'use very was we were what when where which while who will with would you ' +
    'your'
  ).split(' '),
);

export interface DraftNote {
  id?: string;
  title: string;
  plain: string;
  tags: string[];
}

export interface TagSuggestion {
  tag: string;
  score: number;
  reason: string;
}

export interface TitleSuggestion {
  title: string;
  sourceNoteId?: string;
  reason: string;
}

export interface RelatedNoteSuggestion {
  note: Note;
  score: number;
  reason: string;
  sharedTags: string[];
  outline: OutlineItem[];
}

export interface DraftSuggestions {
  tags: TagSuggestion[];
  title: TitleSuggestion | null;
  related: RelatedNoteSuggestion[];
  /** True when the note is still empty apart from maybe a date tag. */
  blank: boolean;
}

export interface BoardSuggestion {
  note: Note;
  score: number;
  reason: string;
}

/**
 * When a tag is typically needed, aggregated from the bounded weekday/hour
 * buckets stored on each note. `total` is the number of meaningful signals
 * (opens/edits/prioritizations) behind the shape.
 */
export interface TagRhythm {
  hours: number[];
  weekdays: number[];
  total: number;
  lastUsedAt: number;
  /** Notes carrying this tag that contributed at least one signal. */
  usedNotes: number;
}

export interface ModelProfile {
  notes: Note[];
  byId: Map<string, Note>;
  usage: Map<string, NoteUsage>;
  vectors: Map<string, Map<string, number>>;
  idf: Map<string, number>;
  tagWeights: Map<string, number>;
  tagCounts: Map<string, number>;
  cooccurrence: Map<string, Map<string, number>>;
  recentVector: Map<string, number>;
  tagRhythms: Map<string, TagRhythm>;
  /** Current local weekday (0 = Sunday) and hour, used for "why now". */
  weekday: number;
  hour: number;
  signalCount: number;
  now: number;
}

type Counts = Map<string, number>;

function tokenize(value: string): string[] {
  const normalized = normalizeText(value);
  const words =
    normalized.match(/[\p{L}\p{N}][\p{L}\p{N}'+#.-]{0,30}/gu) ?? [];
  return words.filter((word) => word.length > 1 && !STOPWORDS.has(word));
}

function termCounts(title: string, plain: string, tags: readonly string[]): Counts {
  const counts: Counts = new Map();
  const add = (text: string, weight: number) => {
    for (const token of tokenize(text)) {
      counts.set(token, (counts.get(token) ?? 0) + weight);
    }
  };
  add(title, 3);
  add(tags.join(' '), 2.5);
  add(plain, 1);
  return counts;
}

function normalizeVector(vector: Counts): Counts {
  let norm = 0;
  for (const value of vector.values()) norm += value * value;
  norm = Math.sqrt(norm);
  if (norm === 0) return vector;
  for (const [key, value] of vector) vector.set(key, value / norm);
  return vector;
}

function cosine(a: Counts | undefined, b: Counts | undefined): number {
  if (!a || !b || a.size === 0 || b.size === 0) return 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [key, value] of small) {
    const other = large.get(key);
    if (other) dot += value * other;
  }
  return dot;
}

function usableTags(note: Note): string[] {
  return note.tags.filter(
    (tag) => !isDoneTag(tag) && !isDateTag(tag),
  );
}

function tagAffinity(profile: ModelProfile, tags: readonly string[]): number {
  if (tags.length === 0) return 0;
  let sum = 0;
  let count = 0;
  for (const tag of tags) {
    if (isDoneTag(tag) || isDateTag(tag)) continue;
    sum += profile.tagWeights.get(tag) ?? 0;
    count += 1;
  }
  return count === 0 ? 0 : sum / count;
}

function usageStrength(usage: NoteUsage | undefined, now: number): number {
  if (!usage) return 0;
  const opens = Math.log1p(usage.opens);
  const edits = Math.log1p(usage.edits);
  const linkClicks = Math.log1p(usage.linkClicks ?? 0);
  const impressions = Math.log1p(usage.impressions);
  const priority = usage.prioritizedAt > 0 ? 1.4 : 0;
  const lastSeen = Math.max(
    usage.lastOpenedAt,
    usage.lastEditedAt,
    usage.lastLinkClickAt ?? 0,
  );
  const recency = lastSeen
    ? Math.exp(-Math.max(0, now - lastSeen) / (30 * DAY_MS))
    : 0.35;
  return (
    (1.7 * opens +
      2.1 * edits +
      1.9 * linkClicks +
      0.25 * impressions +
      priority) *
    (0.55 + 0.45 * recency)
  );
}

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function zeroBuckets(size: number): number[] {
  return Array.from({ length: size }, () => 0);
}

function sumCounts(counts: readonly number[] | undefined): number {
  if (!counts) return 0;
  let total = 0;
  for (const value of counts) total += value;
  return total;
}

/** Usage at the current hour plus its immediate neighbours. */
function hourWindow(counts: readonly number[], hour: number, radius = 1): number {
  if (counts.length === 0) return 0;
  let total = 0;
  for (let offset = -radius; offset <= radius; offset += 1) {
    total += counts[(hour + offset + counts.length) % counts.length] ?? 0;
  }
  return total;
}

function partWord(hour: number): string {
  if (hour >= 5 && hour < 12) return 'mornings';
  if (hour >= 12 && hour < 17) return 'afternoons';
  if (hour >= 17 && hour < 22) return 'evenings';
  return 'nights';
}

/** Compact label for the suggestion cards ("Movie time · Friday evenings"). */
function tagTimeLabel(tag: string): string {
  return tag ? `${tag[0].toUpperCase()}${tag.slice(1)} time` : 'Time';
}

/** Latest meaningful interaction; impressions do not count as use. */
function usageLastUsed(usage: NoteUsage | undefined): number {
  if (!usage) return 0;
  return Math.max(
    usage.lastUsedAt ?? 0,
    usage.lastOpenedAt,
    usage.lastEditedAt,
    usage.lastLinkClickAt ?? 0,
    usage.prioritizedAt,
  );
}

function formatGap(days: number): string {
  if (days < 14) return `${Math.max(1, Math.round(days))} days`;
  const weeks = Math.max(2, Math.round(days / 7));
  if (weeks < 9) return `${weeks} weeks`;
  const months = Math.max(2, Math.round(days / 30));
  return `${months} months`;
}

interface TimeMatch {
  strength: number;
  reason: string;
}

/**
 * Does this tag normally get used on the current weekday / at the current
 * hour? A lift over the uniform baseline (1/7 of uses per weekday, 3/24 per
 * three-hour window) is turned into a confidence-weighted score.
 */
export function tagTemporalMatch(
  profile: ModelProfile,
  tag: string,
): TimeMatch | null {
  const rhythm = profile.tagRhythms.get(tag);
  if (!rhythm || rhythm.total < 4) return null;

  const expectedDay = rhythm.total / 7;
  const expectedHour = (rhythm.total * 3) / 24;
  const dayLift = (rhythm.weekdays[profile.weekday] ?? 0) / expectedDay;
  const hourLift = hourWindow(rhythm.hours, profile.hour) / expectedHour;

  const dayStrength = clamp01((dayLift - 1.2) / 1.8);
  const hourStrength = clamp01((hourLift - 1.2) / 2.3);
  if (dayStrength < 0.12 && hourStrength < 0.2) return null;

  // A handful of signals should not sound confident; require more evidence.
  const confidence = clamp01((rhythm.total - 3) / 6);
  const strength = (dayStrength * 0.72 + hourStrength * 0.28) * confidence;
  if (strength < 0.05) return null;

  const day = WEEKDAYS[profile.weekday];
  const time = partWord(profile.hour);
  let reason: string;
  if (dayStrength >= 0.28) {
    reason =
      hourStrength >= 0.35
        ? `${tagTimeLabel(tag)} · ${day} ${time}`
        : `${tagTimeLabel(tag)} · ${day}s`;
  } else {
    reason = `${tagTimeLabel(tag)} · ${time}`;
  }
  return { strength, reason };
}

/** Best time-of-week match across the note's tags. */
function noteTemporalMatch(
  profile: ModelProfile,
  note: Note,
): TimeMatch | null {
  let best: TimeMatch | null = null;
  for (const tag of usableTags(note)) {
    const match = tagTemporalMatch(profile, tag);
    if (match && (!best || match.strength > best.strength)) best = match;
  }
  return best;
}

/**
 * A link note's own click rhythm. Saved links are consumed by opening the URL,
 * so repeated clicks on the same weekday/hour are a sharper signal than the
 * mixed rhythm of every note carrying the `link` tag. Only links that have
 * actually been clicked several times can produce a match.
 */
function linkTemporalMatch(
  profile: ModelProfile,
  note: Note,
): TimeMatch | null {
  if (!note.tags.includes('link')) return null;
  const usage = profile.usage.get(note.id);
  if (!usage) return null;
  const clicks = usage.linkClicks ?? 0;
  if (clicks < 3) return null;

  const hours = usage.linkHourCounts;
  const weekdays = usage.linkWeekdayCounts;
  if (
    !Array.isArray(hours) ||
    hours.length !== 24 ||
    !Array.isArray(weekdays) ||
    weekdays.length !== 7
  ) {
    return null;
  }

  const total = sumCounts(weekdays);
  if (total < 3) return null;

  const expectedDay = total / 7;
  const expectedHour = (total * 3) / 24;
  const dayLift = (weekdays[profile.weekday] ?? 0) / expectedDay;
  const hourLift = hourWindow(hours, profile.hour) / expectedHour;

  const dayStrength = clamp01((dayLift - 1.2) / 1.8);
  const hourStrength = clamp01((hourLift - 1.2) / 2.3);
  if (dayStrength < 0.12 && hourStrength < 0.2) return null;

  // Three clicks is a hint; around seven makes the habit credible.
  const confidence = clamp01((clicks - 2) / 5);
  const strength = (dayStrength * 0.58 + hourStrength * 0.42) * confidence;
  if (strength < 0.06) return null;

  const day = WEEKDAYS[profile.weekday];
  const time = partWord(profile.hour);
  let reason: string;
  if (dayStrength >= 0.28) {
    reason =
      hourStrength >= 0.35
        ? `You usually click this · ${day} ${time}`
        : `You usually click this · ${day}s`;
  } else {
    reason = `You usually click this · ${time}`;
  }
  return { strength, reason };
}

interface ResurfaceMatch {
  strength: number;
  reason: string;
}

/**
 * Recipes are reusable, so their clock is the last time they were cooked, not
 * the last time the note was opened. New recipes get a longer grace period so
 * they are not suggested before the user has had a chance to try them.
 */
function recipeResurfaceMatch(
  profile: ModelProfile,
  note: Note,
): ResurfaceMatch | null {
  if (!isRecipeNote(note)) return null;

  const lastCooked = note.cookedAt ?? 0;
  const reference = lastCooked || Math.max(note.createdAt, note.updatedAt);
  const gapDays = Math.max(0, profile.now - reference) / DAY_MS;
  const minimumDays = lastCooked ? 7 : 30;
  if (gapDays < minimumDays) return null;

  const overdue = clamp01(
    (gapDays - minimumDays) / (lastCooked ? 35 : 75),
  );
  const strength = lastCooked
    ? 0.24 + overdue * 0.62
    : 0.12 + overdue * 0.4;

  return {
    strength,
    reason: lastCooked
      ? `Not cooked in ${formatGap(gapDays)}`
      : `Not cooked yet · saved ${formatGap(gapDays)} ago`,
  };
}

/**
 * How "due" is this note?
 *
 * - compares the time since last use with the note's own cadence,
 * - rewards notes that used to matter but have gone quiet,
 * - lets a regularly used shelf (recipes, movies, …) resurface a note that was
 *   never opened at all.
 */
function resurfaceMatch(
  profile: ModelProfile,
  note: Note,
): ResurfaceMatch | null {
  // Cooking is the meaningful "use" for a recipe, so always describe its gap
  // in cooking terms instead of falling back to generic note staleness.
  const recipe = recipeResurfaceMatch(profile, note);
  if (recipe) return recipe;
  if (isRecipeNote(note)) return null;

  const usage = profile.usage.get(note.id);
  const lastUsed = usageLastUsed(usage);
  const lastTouched = Math.max(lastUsed, note.updatedAt);
  const gapDays = Math.max(0, profile.now - lastTouched) / DAY_MS;
  if (gapDays < 7) return null;

  const uses =
    (usage?.opens ?? 0) +
    (usage?.edits ?? 0) +
    (usage?.linkClicks ?? 0) +
    (usage?.prioritizedAt ? 1 : 0);

  // Own rhythm: a note opened twice a week is more overdue after 10 days than
  // one opened twice a year.
  let overdue = 0;
  const firstUsed = usage?.firstUsedAt ?? 0;
  if (uses >= 2 && firstUsed > 0 && lastUsed > firstUsed) {
    const spanDays = Math.max(2, (lastUsed - firstUsed) / DAY_MS);
    const expectedGapDays = Math.max(0.75, spanDays / Math.max(1, uses - 1));
    overdue = clamp01(
      (gapDays - expectedGapDays) / (expectedGapDays * 1.5),
    );
  }

  const importance = clamp01(Math.log1p(uses) / Math.log(10));
  const longUnused = clamp01((gapDays - 10) / 25);
  const historyStrength = uses > 0 ? overdue * 0.55 + importance * longUnused * 0.45 : 0;

  // Whole-shelf staleness: the user still uses this kind of note often, but
  // this particular one has been sitting untouched.
  let shelfTag = '';
  let shelfActivity = 0;
  for (const tag of usableTags(note)) {
    const rhythm = profile.tagRhythms.get(tag);
    if (!rhythm) continue;
    const activity = clamp01((rhythm.total - 3) / 9);
    if (activity > shelfActivity) {
      shelfActivity = activity;
      shelfTag = tag;
    }
  }
  const noteAgeDays = Math.max(0, profile.now - note.createdAt) / DAY_MS;
  const shelfStrength =
    shelfActivity > 0 && noteAgeDays > 10
      ? shelfActivity * clamp01((gapDays - 10) / 28)
      : 0;
  // Never-opened notes still matter if they have been waiting for a month.
  // Keep this deliberately gentle: it fills spare slots, not the top ones.
  const backlogStrength =
    uses === 0 && noteAgeDays > 30
      ? clamp01((noteAgeDays - 30) / 90) * 0.5
      : 0;

  const strength = Math.max(
    historyStrength,
    shelfStrength * 0.75,
    backlogStrength,
  );
  if (strength < 0.08) return null;

  let reason: string;
  if (backlogStrength > historyStrength && backlogStrength >= shelfStrength * 0.75) {
    reason = `Not used in ${formatGap(gapDays)}`;
  } else if (historyStrength >= shelfStrength * 0.75) {
    if (gapDays >= 21) reason = `Not used in ${formatGap(gapDays)}`;
    else if (uses >= 3) reason = 'Worth revisiting';
    else reason = `Unused for ${formatGap(gapDays)}`;
  } else if (shelfTag) {
    reason = `Due again · not used in ${formatGap(gapDays)}`;
  } else {
    reason = `Not used in ${formatGap(gapDays)}`;
  }
  return { strength, reason };
}

/** Helper used by tests and diagnostics to explain the current time context. */
export function timeContext(now: number): { weekday: number; hour: number } {
  const date = new Date(now);
  return { weekday: date.getDay(), hour: date.getHours() };
}

export function buildModelProfile(
  notes: readonly Note[],
  usageRows: readonly NoteUsage[] = [],
  now = Date.now(),
): ModelProfile {
  const byId = new Map<string, Note>();
  const usage = new Map<string, NoteUsage>();
  for (const note of notes) byId.set(note.id, note);
  for (const row of usageRows) usage.set(row.noteId, row);

  const modelNotes = notes.filter((note) => !isContentlessNote(note));

  // Document frequencies for TF-IDF.
  const documentFrequency: Counts = new Map();
  const termMaps = new Map<string, Counts>();
  for (const note of modelNotes) {
    const terms = termCounts(note.title, note.plain, note.tags);
    termMaps.set(note.id, terms);
    for (const term of terms.keys()) {
      documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
    }
  }

  const totalDocs = Math.max(1, modelNotes.length);
  const idf: Counts = new Map();
  for (const [term, df] of documentFrequency) {
    idf.set(term, Math.log((totalDocs + 1) / (df + 1)) + 1);
  }

  const vectors = new Map<string, Counts>();
  for (const [id, terms] of termMaps) {
    const vector: Counts = new Map();
    for (const [term, count] of terms) {
      vector.set(term, count * (idf.get(term) ?? 1.5));
    }
    vectors.set(id, normalizeVector(vector));
  }

  // Tag frequency and co-occurrence, learned from the notes themselves.
  const tagCounts: Counts = new Map();
  const cooccurrence = new Map<string, Counts>();
  for (const note of modelNotes) {
    if (note.tags.some(isDoneTag)) continue;
    const tags = [...new Set(usableTags(note))];
    for (const tag of tags) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      let row = cooccurrence.get(tag);
      if (!row) {
        row = new Map();
        cooccurrence.set(tag, row);
      }
      for (const other of tags) {
        if (other === tag) continue;
        row.set(other, (row.get(other) ?? 0) + 1);
      }
    }
  }

  // Behavioural tag weights: frequent tags get a small prior, and notes the
  // user opens/edits often push their tags further up.
  const tagWeights: Counts = new Map();
  for (const [tag, count] of tagCounts) {
    tagWeights.set(tag, 0.18 + Math.log1p(count) * 0.18);
  }

  let signalCount = 0;
  const recentVector: Counts = new Map();
  const tagRhythms = new Map<string, TagRhythm>();
  for (const [noteId, row] of usage) {
    signalCount +=
      row.opens +
      row.edits +
      (row.linkClicks ?? 0) +
      (row.prioritizedAt > 0 ? 1 : 0);
    const note = byId.get(noteId);
    if (!note) continue;

    const tags = usableTags(note);
    const strength = usageStrength(row, now);
    for (const tag of tags) {
      tagWeights.set(tag, (tagWeights.get(tag) ?? 0) + strength);
    }

    // Aggregate the note's bounded time buckets into per-tag rhythms. Rows
    // written before these buckets existed still contribute one bucket at
    // their last real interaction, so an upgraded workspace is not blind.
    const storedHours =
      Array.isArray(row.hourCounts) && row.hourCounts.length === 24
        ? row.hourCounts
        : null;
    const storedWeekdays =
      Array.isArray(row.weekdayCounts) && row.weekdayCounts.length === 7
        ? row.weekdayCounts
        : null;
    let hours: number[] = storedHours ?? [];
    let weekdays: number[] = storedWeekdays ?? [];
    let bucketTotal = sumCounts(hours);
    if (bucketTotal <= 0) {
      const fallback = usageLastUsed(row);
      if (fallback > 0) {
        const date = new Date(fallback);
        hours = zeroBuckets(24);
        weekdays = zeroBuckets(7);
        hours[date.getHours()] = 1;
        weekdays[date.getDay()] = 1;
        bucketTotal = 1;
      }
    }
    if (bucketTotal > 0 && tags.length > 0) {
      const lastUsed = usageLastUsed(row);
      for (const tag of tags) {
        let rhythm = tagRhythms.get(tag);
        if (!rhythm) {
          rhythm = {
            hours: zeroBuckets(24),
            weekdays: zeroBuckets(7),
            total: 0,
            lastUsedAt: 0,
            usedNotes: 0,
          };
          tagRhythms.set(tag, rhythm);
        }
        rhythm.total += bucketTotal;
        rhythm.usedNotes += 1;
        rhythm.lastUsedAt = Math.max(rhythm.lastUsedAt, lastUsed);
        for (let index = 0; index < 24; index += 1) {
          rhythm.hours[index] += hours[index] ?? 0;
        }
        for (let index = 0; index < 7; index += 1) {
          rhythm.weekdays[index] += weekdays[index] ?? 0;
        }
      }
    }

    const lastSeen = Math.max(
      row.lastOpenedAt,
      row.lastEditedAt,
      row.lastLinkClickAt ?? 0,
    );
    if (lastSeen === 0) continue;
    const ageDays = Math.max(0, now - lastSeen) / DAY_MS;
    if (ageDays > 21) continue;

    const vector = vectors.get(noteId);
    if (!vector) continue;
    const weight =
      Math.exp(-ageDays / 9) *
      (0.6 + Math.log1p(row.opens + row.edits + (row.linkClicks ?? 0)));
    for (const [term, value] of vector) {
      recentVector.set(term, (recentVector.get(term) ?? 0) + value * weight);
    }
  }

  // Normalize learned tag weights to 0..1 so they combine predictably with
  // text similarity and recency.
  let maxTagWeight = 0;
  for (const value of tagWeights.values()) {
    maxTagWeight = Math.max(maxTagWeight, value);
  }
  if (maxTagWeight > 0) {
    for (const [tag, value] of tagWeights) {
      tagWeights.set(tag, value / maxTagWeight);
    }
  }

  return {
    notes: modelNotes,
    byId,
    usage,
    vectors,
    idf,
    tagWeights,
    tagCounts,
    cooccurrence,
    recentVector: normalizeVector(recentVector),
    tagRhythms,
    ...timeContext(now),
    signalCount,
    now,
  };
}

function draftVector(profile: ModelProfile, draft: DraftNote): Counts {
  const terms = termCounts(draft.title, draft.plain, draft.tags);
  const vector: Counts = new Map();
  for (const [term, count] of terms) {
    vector.set(term, count * (profile.idf.get(term) ?? 1.5));
  }
  return normalizeVector(vector);
}

function isCandidate(profile: ModelProfile, note: Note, draftId?: string): boolean {
  if (draftId && note.id === draftId) return false;
  if (note.tags.some(isDoneTag)) return false;
  if (isContentlessNote(note)) return false;
  const dismissedUntil = profile.usage.get(note.id)?.dismissedUntil ?? 0;
  return dismissedUntil <= profile.now;
}

function formatTagList(tags: readonly string[], max = 2): string {
  const shown = tags.slice(0, max);
  if (shown.length === 0) return '';
  if (shown.length === 1) return shown[0];
  return `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
}

function rankRelated(
  profile: ModelProfile,
  draft: DraftNote,
  limit: number,
): RelatedNoteSuggestion[] {
  const vector = draftVector(profile, draft);
  const hasContext =
    Boolean(draft.title.trim()) ||
    Boolean(draft.plain.trim()) ||
    draft.tags.length > 0;

  const ranked: Array<Omit<RelatedNoteSuggestion, 'outline'>> = [];
  for (const note of profile.notes) {
    if (!isCandidate(profile, note, draft.id)) continue;

    const similarity = hasContext ? cosine(vector, profile.vectors.get(note.id)) : 0;
    const sharedTags = draft.tags.filter((tag) => note.tags.includes(tag));
    const affinity = tagAffinity(profile, note.tags);
    const usage = usageStrength(profile.usage.get(note.id), profile.now);
    const temporal = hasContext ? null : noteTemporalMatch(profile, note);
    const freshness = Math.exp(
      -Math.max(0, profile.now - note.updatedAt) / (60 * DAY_MS),
    );

    const score = hasContext
      ? similarity * 11 +
        sharedTags.length * 1.5 +
        affinity * 1.6 +
        usage * 0.55 +
        freshness * 0.2
      : usage * 2.6 +
        affinity * 1.8 +
        freshness * 0.35 +
        (temporal?.strength ?? 0) * 1.6;

    if (score <= 0.05) continue;

    let reason: string;
    if (sharedTags.length > 0) {
      reason = `Shares ${formatTagList(sharedTags)}`;
    } else if ((profile.usage.get(note.id)?.opens ?? 0) >= 3) {
      reason = 'You open this often';
    } else if (similarity > 0.16) {
      reason = 'Similar words';
    } else if (temporal && temporal.strength > 0.25) {
      reason = temporal.reason;
    } else if (usage > 0) {
      reason = 'From your recent notes';
    } else {
      reason = 'Useful from your notes';
    }

    ranked.push({ note, score, reason, sharedTags });
  }

  ranked.sort((a, b) => b.score - a.score || b.note.updatedAt - a.note.updatedAt);

  return ranked.slice(0, limit).map((entry) => ({
    ...entry,
    outline: extractOutline(entry.note.body),
  }));
}

function suggestTagList(
  profile: ModelProfile,
  draft: DraftNote,
  related: readonly RelatedNoteSuggestion[],
  limit: number,
): TagSuggestion[] {
  const existing = new Set(draft.tags);
  const haystack = normalizeText(`${draft.title}\n${draft.plain}`);
  const context = normalizeText(`${draft.title}\n${draft.plain}`);
  const hasText = Boolean(draft.title.trim() || draft.plain.trim());
  const results: TagSuggestion[] = [];

  for (const tag of profile.tagCounts.keys()) {
    if (existing.has(tag) || isDoneTag(tag) || isDateTag(tag)) continue;

    const tagText = normalizeText(tag);
    if (!tagText) continue;

    let score = 0;
    let reason = '';

    // Direct mention in the title/body.
    if (tagText.length >= 2 && haystack.includes(tagText)) {
      score += 7;
      reason = 'Appears in your note';
    } else {
      const words = tagText.split(/\s+/);
      if (words.length > 1 && words.every((word) => haystack.includes(word))) {
        score += 3.5;
        reason = 'Matches your note';
      }
    }

    // Prefer the kinds of notes the user usually reaches for around now. This
    // is more specific than a generic "you use this tag often".
    const temporal = tagTemporalMatch(profile, tag);
    if (temporal) {
      score += temporal.strength * (hasText ? 2 : 3.2);
      if (!reason && temporal.strength > 0.25) reason = temporal.reason;
    }

    // Tags the user reaches for often. Once there is text to work with, let
    // the actual words and similar notes carry more of the decision.
    const affinity = profile.tagWeights.get(tag) ?? 0;
    if (affinity > 0) {
      score += affinity * (hasText ? 3.2 : 4.5);
      if (!reason) {
        reason =
          affinity > 0.55 ? 'You use this tag often' : 'Used in your notes';
      }
    }

    score += Math.log1p(profile.tagCounts.get(tag) ?? 0) * 0.8;

    // Tags that often travel together with the ones already chosen.
    for (const draftTag of draft.tags) {
      const together = profile.cooccurrence.get(draftTag)?.get(tag) ?? 0;
      if (together > 0) {
        score += Math.min(5, Math.log1p(together) * 1.4);
        if (!reason) reason = `Often used with “${draftTag}”`;
      }
    }

    // Tags carried by similar notes. The closest note matters most, so the
    // text you are writing can outweigh a globally popular tag from another
    // part of the workspace.
    related.forEach((entry, index) => {
      if (!entry.note.tags.includes(tag)) return;
      const closeness = index === 0 ? 0.7 : Math.max(0.12, 0.32 - index * 0.08);
      score += Math.min(6, entry.score * closeness);
      if (!reason) reason = 'Used in similar notes';
    });

    // Avoid pushing `link` for notes with no URL; it is a structural tag.
    if (tag === 'link' && !/https?:\/\//i.test(context)) score -= 3;

    if (score > 0.5) results.push({ tag, score, reason });
  }

  results.sort(
    (a, b) =>
      b.score - a.score ||
      (profile.tagCounts.get(b.tag) ?? 0) - (profile.tagCounts.get(a.tag) ?? 0),
  );
  return results.slice(0, limit);
}

function suggestTitle(
  profile: ModelProfile,
  draft: DraftNote,
  related: readonly RelatedNoteSuggestion[],
): TitleSuggestion | null {
  const current = draft.title.trim();

  // While typing a title, complete it from a title the user has written
  // before. This is the most direct "fill this note" suggestion.
  if (current.length >= 2) {
    const normalized = normalizeText(current);
    let best: { title: string; noteId: string; score: number } | null = null;
    for (const note of profile.notes) {
      if (note.id === draft.id) continue;
      const title = note.title.trim();
      if (!title || title.length <= current.length) continue;
      const normalizedTitle = normalizeText(title);
      if (!normalizedTitle.startsWith(normalized)) continue;

      const usage = usageStrength(profile.usage.get(note.id), profile.now);
      const score = usage + 0.2;
      if (!best || score > best.score) {
        best = { title, noteId: note.id, score };
      }
    }
    if (best) {
      return {
        title: best.title,
        sourceNoteId: best.noteId,
        reason: 'Matches a title you used before',
      };
    }
    return null;
  }

  // For a note with some context but no title, a strongly related note can
  // offer a useful starting title.
  if (current || (!draft.plain.trim() && draft.tags.length === 0)) return null;
  const top = related[0];
  if (!top || !top.note.title.trim() || top.score < 1.5) return null;
  return {
    title: top.note.title.trim(),
    sourceNoteId: top.note.id,
    reason: 'Similar to a note you use',
  };
}

export function suggestForDraft(
  profile: ModelProfile,
  draft: DraftNote,
  options: { limit?: number } = {},
): DraftSuggestions {
  const limit = options.limit ?? 3;
  const related =
    profile.notes.length >= 3
      ? rankRelated(profile, draft, Math.max(limit, 3))
      : [];
  const blank =
    !draft.title.trim() && !draft.plain.trim() && draft.tags.length === 0;

  return {
    tags: suggestTagList(profile, draft, related, blank ? 5 : 4),
    title: suggestTitle(profile, draft, related),
    related: related.slice(0, limit),
    blank,
  };
}

export function rankBoardSuggestions(
  profile: ModelProfile,
  options: {
    limit?: number;
    excludeIds?: ReadonlySet<string>;
    minSignals?: number;
  } = {},
): BoardSuggestion[] {
  const { limit = 5, excludeIds, minSignals = 2 } = options;
  // Cooking a recipe is an explicit signal even though it does not open the
  // note, so a workspace used mostly for recipes can still get suggestions.
  const cookedRecipeCount = profile.notes.filter(
    (note) => note.cookedAt && isRecipeNote(note),
  ).length;
  const dueRecipeCount = profile.notes.filter(
    (note) => isRecipeNote(note) && recipeResurfaceMatch(profile, note),
  ).length;
  if (
    profile.signalCount + cookedRecipeCount < minSignals &&
    dueRecipeCount === 0
  ) {
    return [];
  }

  const results: BoardSuggestion[] = [];
  for (const note of profile.notes) {
    if (note.pinned) continue;
    if (!isCandidate(profile, note)) continue;
    if (excludeIds?.has(note.id)) continue;

    const usage = profile.usage.get(note.id);
    const strength = usageStrength(usage, profile.now);
    const affinity = tagAffinity(profile, note.tags);
    const recentSimilarity = cosine(profile.recentVector, profile.vectors.get(note.id));
    const freshness = Math.exp(
      -Math.max(0, profile.now - note.updatedAt) / (45 * DAY_MS),
    );
    // Two new "why now" signals: the usual time-of-week for this kind of note,
    // and how overdue this particular note is relative to its own cadence.
    const temporal = noteTemporalMatch(profile, note);
    // A saved link clicked around this weekday/hour is likely needed again.
    const linkTemporal = linkTemporalMatch(profile, note);
    const resurface = resurfaceMatch(profile, note);
    // A recipe only belongs in board suggestions when its cooking clock says it
    // is due. New or recently cooked recipes should not compete on generic
    // tag affinity alone.
    if (isRecipeNote(note) && !resurface) continue;
    const recipeDue = isRecipeNote(note) ? resurface : null;

    let score =
      strength * 1.9 +
      recentSimilarity * 4.5 +
      affinity * 1.5 +
      freshness * 0.35 +
      (temporal?.strength ?? 0) * 3.1 +
      (linkTemporal?.strength ?? 0) * 4.4 +
      (resurface?.strength ?? 0) * 2.5 +
      (recipeDue?.strength ?? 0) * 1.2;

    // A note used moments ago is already in mind. Ramp back to full strength
    // over four days so resurfaced notes can win the slot instead.
    const lastUsed = usageLastUsed(usage);
    if (lastUsed > 0) {
      const hours = Math.max(0, profile.now - lastUsed) / 3_600_000;
      if (hours < 96) score *= 0.25 + (hours / 96) * 0.75;
    }
    if (!usage) score *= 0.78;
    if (score <= 0.05) continue;

    const bestTag = note.tags
      .filter((tag) => !isDoneTag(tag) && !isDateTag(tag))
      .sort(
        (a, b) =>
          (profile.tagWeights.get(b) ?? 0) - (profile.tagWeights.get(a) ?? 0),
      )[0];

    let reason: string;
    if (recipeDue && recipeDue.strength >= 0.18) {
      reason = recipeDue.reason;
    } else if (linkTemporal && linkTemporal.strength >= 0.1) {
      reason = linkTemporal.reason;
    } else if (temporal && temporal.strength >= 0.2) {
      reason = temporal.reason;
    } else if (resurface && resurface.strength >= 0.12) {
      reason = resurface.reason;
    } else if ((usage?.linkClicks ?? 0) >= 3) {
      reason = 'You click this often';
    } else if ((usage?.opens ?? 0) >= 3) {
      reason = 'You open this often';
    } else if (recentSimilarity > 0.2) {
      reason = 'Related to your recent notes';
    } else if (affinity > 0.35 && bestTag) {
      reason = `Matches your ${bestTag} notes`;
    } else {
      reason = 'From your notes';
    }

    results.push({ note, score, reason });
  }

  results.sort((a, b) => b.score - a.score || b.note.updatedAt - a.note.updatedAt);

  // Keep the strip varied: at most two cards sharing the same primary tag.
  const picked: BoardSuggestion[] = [];
  const overflow: BoardSuggestion[] = [];
  const perTag = new Map<string, number>();
  for (const result of results) {
    const primaryTag = result.note.tags.find(
      (tag) => !isDoneTag(tag) && !isDateTag(tag),
    );
    if (primaryTag) {
      const count = perTag.get(primaryTag) ?? 0;
      if (count >= 2) {
        overflow.push(result);
        continue;
      }
      perTag.set(primaryTag, count + 1);
    }
    picked.push(result);
    if (picked.length >= limit) break;
  }

  if (picked.length < limit) {
    for (const result of overflow) {
      picked.push(result);
      if (picked.length >= limit) break;
    }
  }

  return picked.slice(0, limit);
}

/** Number of learnable signals, useful for explaining a cold-start state. */
export function modelSignalCount(profile: ModelProfile): number {
  return profile.signalCount;
}
