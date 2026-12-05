import type { Note, NoteUsage } from '../types';
import { isContentlessNote, isDateTag } from './calendar';
import { extractOutline, type OutlineItem } from './outline';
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
 * - notes are ranked by cosine similarity + learned usage instead of a cloud
 *   service.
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
  const impressions = Math.log1p(usage.impressions);
  const priority = usage.prioritizedAt > 0 ? 1.4 : 0;
  const lastSeen = Math.max(usage.lastOpenedAt, usage.lastEditedAt);
  const recency = lastSeen
    ? Math.exp(-Math.max(0, now - lastSeen) / (30 * DAY_MS))
    : 0.35;
  return (
    (1.7 * opens + 2.1 * edits + 0.25 * impressions + priority) *
    (0.55 + 0.45 * recency)
  );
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
  for (const [noteId, row] of usage) {
    signalCount += row.opens + row.edits + (row.prioritizedAt > 0 ? 1 : 0);
    const note = byId.get(noteId);
    if (!note) continue;

    const strength = usageStrength(row, now);
    for (const tag of usableTags(note)) {
      tagWeights.set(tag, (tagWeights.get(tag) ?? 0) + strength);
    }

    const lastSeen = Math.max(row.lastOpenedAt, row.lastEditedAt);
    if (lastSeen === 0) continue;
    const ageDays = Math.max(0, now - lastSeen) / DAY_MS;
    if (ageDays > 21) continue;

    const vector = vectors.get(noteId);
    if (!vector) continue;
    const weight = Math.exp(-ageDays / 9) * (0.6 + Math.log1p(row.opens + row.edits));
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
    const freshness = Math.exp(
      -Math.max(0, profile.now - note.updatedAt) / (60 * DAY_MS),
    );

    const score = hasContext
      ? similarity * 11 +
        sharedTags.length * 1.5 +
        affinity * 1.6 +
        usage * 0.55 +
        freshness * 0.2
      : usage * 2.6 + affinity * 1.8 + freshness * 0.35;

    if (score <= 0.05) continue;

    let reason: string;
    if (sharedTags.length > 0) {
      reason = `Shares ${formatTagList(sharedTags)}`;
    } else if (profile.usage.get(note.id)?.opens ?? 0) {
      reason =
        (profile.usage.get(note.id)?.opens ?? 0) >= 3
          ? 'You open this often'
          : 'From your recent notes';
    } else if (similarity > 0.16) {
      reason = 'Similar words';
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
  if (profile.signalCount < minSignals) return [];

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
    const sinceSeen = usage
      ? profile.now - Math.max(usage.lastOpenedAt, usage.updatedAt)
      : profile.now - note.updatedAt;
    const revisit = Math.min(1, Math.max(0, sinceSeen / (10 * DAY_MS)));

    let score =
      strength * 2.1 +
      recentSimilarity * 5 +
      affinity * 1.7 +
      freshness * 0.4 +
      revisit * 0.7;

    // A note opened moments ago is already in mind; leave room for the others.
    if (usage && profile.now - usage.lastOpenedAt < 6 * 60 * 60 * 1000) {
      score *= 0.72;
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
    if ((usage?.opens ?? 0) >= 3) {
      reason = 'You open this often';
    } else if (recentSimilarity > 0.2) {
      reason = 'Related to your recent notes';
    } else if (affinity > 0.35 && bestTag) {
      reason = `Matches your ${bestTag} notes`;
    } else if (usage && profile.now - usage.lastOpenedAt > 7 * DAY_MS) {
      reason = 'Worth revisiting';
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
