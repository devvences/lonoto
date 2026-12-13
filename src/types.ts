/** Metadata used to render a rich preview for a note tagged `link`. */
export interface LinkPreview {
  url: string;
  title: string;
  description: string;
  siteName: string;
  /** Absolute image URL (usually `og:image`), when the page exposes one. */
  image?: string;
}

export interface Note {
  id: string;
  title: string;
  /** Serialized Lexical editor state (JSON). */
  body: string;
  /** Plain-text projection of the body, kept for fast full-text search. */
  plain: string;
  tags: string[];
  pinned: boolean;
  /** Manual board position. Pinned notes always sort before unpinned ones. */
  order: number;
  createdAt: number;
  updatedAt: number;
  /** Primary rich preview for notes tagged `link` (kept for older notes). */
  link?: LinkPreview;
  /**
   * Rich previews for every URL in a note tagged `link`. When the tag is added
   * each URL is read once and stored here so the previews survive offline.
   */
  links?: LinkPreview[];
  /**
   * Last time this recipe was marked as cooked. Recipes stay on the board
   * (they are reusable), so this only moves them to the end and feeds the
   * "not cooked in a while" suggestions.
   */
  cookedAt?: number;
}

/**
 * On-device learning signals for a note. Kept separate from the note so the
 * note itself stays portable through backup/export while the local model can be
 * reset without touching the user's content.
 */
export interface NoteUsage {
  noteId: string;
  /** Times the note was opened in the editor. */
  opens: number;
  /** Distinct editing sessions, throttled so autosave does not inflate it. */
  edits: number;
  /** Times the note appeared in a suggestion strip. */
  impressions: number;
  /** Times the user dismissed this note from suggestions. */
  dismissals: number;
  lastOpenedAt: number;
  lastEditedAt: number;
  lastImpressionAt: number;
  /** Suggestions for this note stay hidden until this instant. */
  dismissedUntil: number;
  /** Set when the user pinned it from a suggestion card. */
  prioritizedAt: number;
  /**
   * How often this note was opened/edited at each local hour (0-23). The
   * model aggregates these into weekday/hour rhythms per tag, so it can learn
   * things like "movies on Friday evening" without storing a full event log.
   */
  hourCounts?: number[];
  /** How often this note was opened/edited on each weekday (0 = Sunday). */
  weekdayCounts?: number[];
  /** First time this note produced a meaningful usage signal. */
  firstUsedAt?: number;
  /** Last time this note produced a meaningful usage signal. */
  lastUsedAt?: number;
  /** Times the saved URL of a `link` note was opened from the board. */
  linkClicks?: number;
  /** Last time that saved URL was clicked. */
  lastLinkClickAt?: number;
  /**
   * Weekday/hour buckets for saved-link clicks, kept apart from editor use so
   * a link's own click habit is not diluted by opening the note to edit it.
   */
  linkHourCounts?: number[];
  linkWeekdayCounts?: number[];
  updatedAt: number;
}

export type TagMatchMode = 'all' | 'any';
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';
