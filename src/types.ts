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
  /** Rich preview data for notes tagged `link`. */
  link?: LinkPreview;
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
  updatedAt: number;
}

export type TagMatchMode = 'all' | 'any';
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';
