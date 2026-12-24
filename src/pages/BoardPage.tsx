import {
  Alert,
  alpha,
  Box,
  Button,
  Fab,
  Skeleton,
  Snackbar,
  Stack,
  Tooltip,
  Typography,
  useTheme,
  Zoom,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ChecklistRoundedIcon from '@mui/icons-material/ChecklistRounded';
import ArrowUpwardRoundedIcon from '@mui/icons-material/ArrowUpwardRounded';
import StickyNote2OutlinedIcon from '@mui/icons-material/StickyNote2Outlined';
import SearchOffRoundedIcon from '@mui/icons-material/SearchOffRounded';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import type { LinkPreview, Note, TagMatchMode } from '../types';
import {
  cleanupBlankNotes,
  clearCookedAt,
  createNote,
  db,
  deleteNote,
  ORDER_STEP,
  saveBoardOrder,
  setPinned,
} from '../db/db';
import { seedSamples } from '../db/seed';
import { useOnlineStatus } from '../hooks/useEnvironment';
import { useLearningEnabled } from '../hooks/useLearning';
import { useSearchHighlights } from '../hooks/useSearchHighlights';
import { copyText } from '../lib/clipboard';
import {
  buildMovieBody,
  isMovieLookupEnabled,
  isMovieTag,
  type MoviePayload,
} from '../lib/movie';
import {
  collectTagStats,
  filterByTags,
  isDoneNote,
  isDoneTag,
  normalizeTags,
  setDoneTag,
} from '../lib/tags';
import { isContentlessNote } from '../lib/calendar';
import { collectUpcomingReminders, isReminderToday } from '../lib/reminders';
import {
  buildRecipeTemplate,
  isBlankNoteBody,
  isCookedToday,
  isRecipeTag,
} from '../lib/recipe';
import { alarmTagHint, isAlarmTag } from '../lib/alarm';
import {
  matchesSearch,
  tokenize,
} from '../lib/text';
import {
  buildModelProfile,
  rankBoardSuggestions,
} from '../lib/noteModel';
import {
  recordNoteEdit,
  recordSuggestionDismiss,
  recordSuggestionImpressions,
  recordSuggestionPrioritized,
} from '../lib/learning';
import {
  anchorFromHtml,
  buildImageNote,
  buildLinkNote,
  buildTextNote,
} from '../lib/paste';
import { domainOf, normalizeUrl } from '../lib/url';
import { collectImageSources } from '../lib/image';
import { detectImageTags } from '../lib/imageClassifier';
import {
  CHECKLIST_TAG,
  sameTags,
  serializeChecklistBody,
  syncTypeTags,
} from '../lib/noteTypes';
import {
  extractLinkUrl,
  extractLinkUrls,
  fetchLinkPreviews,
  noteLinkPreviews,
} from '../lib/linkPreview';
import {
  appendLinkPreviews,
  linkPreviewsFromBody,
  markLinkPreviewsFailed,
  pendingLinkPreviewUrls,
  updateLinkPreviewNodes,
} from '../lib/linkPreviewNodes';
import { scrollElementToStart } from '../lib/scroll';
import Header from '../components/Header';
import MasonryGrid from '../components/MasonryGrid';
import TagDock from '../components/TagDock';
import NoteCard from '../components/NoteCard';
import BoardHighlights from '../components/BoardHighlights';
import SettingsDialog from '../components/SettingsDialog';
import MovieLookupDialog from '../components/MovieLookupDialog';
import LinkPreviewDialog from '../components/LinkPreviewDialog';
import DateTagDialog from '../components/DateTagDialog';
import RemindersDialog from '../components/RemindersDialog';
import ConfirmDialog from '../components/ConfirmDialog';
import InfoHint from '../components/InfoHint';

interface Toast {
  open: boolean;
  message: string;
  severity: 'success' | 'error' | 'info';
}

export default function BoardPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const theme = useTheme();
  const online = useOnlineStatus();
  const learning = useLearningEnabled();
  const notes = useLiveQuery(() => db.notes.toArray(), []);
  const usageRows = useLiveQuery(() => db.usage.toArray(), []);
  // Weekday/hour suggestions should follow the clock even when the PWA stays
  // open all day, so refresh the model's "now" on a slow timer and when the
  // tab becomes visible again.
  const [modelNow, setModelNow] = useState(() => Date.now());

  useEffect(() => {
    const refresh = () => setModelNow(Date.now());
    const timer = window.setInterval(refresh, 15 * 60 * 1000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const [query, setQuery] = useState('');
  // The tag filter lives in the URL so a filtered board can be bookmarked or
  // shared. Repeated `tag` params keep tags that contain commas unambiguous.
  const selectedTags = useMemo(
    () => normalizeTags(searchParams.getAll('tag')),
    [searchParams],
  );
  const matchMode: TagMatchMode =
    searchParams.get('match') === 'any' ? 'any' : 'all';
  const [doneView, setDoneView] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [movieTarget, setMovieTarget] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [linkTarget, setLinkTarget] = useState<{
    id: string;
    url: string;
    preview: LinkPreview | null;
  } | null>(null);
  const [dateTarget, setDateTarget] = useState<{
    id: string;
    title: string;
    tags: string[];
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Note | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    position: 'before' | 'after';
  } | null>(null);
  const pointerCleanupRef = useRef<(() => void) | null>(null);
  const [toast, setToast] = useState<Toast>({
    open: false,
    message: '',
    severity: 'info',
  });
  const searchRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  // A note that was just created (paste) or located from a suggestion is
  // briefly outlined and scrolled into view, so it is obvious where it is.
  const [highlightedNoteId, setHighlightedNoteId] = useState<string | null>(
    null,
  );
  const highlightTimerRef = useRef<number | null>(null);
  const scrolledHighlightRef = useRef<string | null>(null);
  // Bumping a nonce lets a repeated request for the same note (clicking the
  // same suggestion again) re-run the scroll effect.
  const [highlightNonce, setHighlightNonce] = useState(0);
  // The "back to top" button only matters once the board is meaningfully
  // scrolled, so it hides on the first screenful.
  const [showBackToTop, setShowBackToTop] = useState(false);

  useEffect(() => {
    const update = () => {
      const threshold = Math.max(480, window.innerHeight * 0.75);
      setShowBackToTop(window.scrollY > threshold);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  const highlightNote = useCallback((id: string) => {
    setHighlightedNoteId(id);
    setHighlightNonce((value) => value + 1);
    scrolledHighlightRef.current = null;
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      highlightTimerRef.current = null;
      setHighlightedNoteId(null);
    }, 2800);
  }, []);

  useEffect(
    () => () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    },
    [],
  );

  const notify = useCallback(
    (message: string, severity: Toast['severity'] = 'info') => {
      setToast({ open: true, message, severity });
    },
    [],
  );

  const openLinkDialog = useCallback((note: Note, targetUrl?: string) => {
    const previews = linkPreviewsFromBody(note.body);
    const extracted = extractLinkUrl(note);
    const url = targetUrl ?? previews[0]?.url ?? extracted ?? '';
    const preview =
      previews.find((item) => item.url === url) ??
      noteLinkPreviews(note).find((item) => item.url === url) ??
      null;
    setLinkTarget({ id: note.id, url, preview });
  }, []);

  // Read the page behind a preview block and fill in its metadata. The block
  // stays in the note body, so the result is saved like any other edit.
  const fillLinkPreviews = useCallback(
    async (id: string, urls: readonly string[], announce = false) => {
      if (urls.length === 0) return;
      try {
        const previews = await fetchLinkPreviews(urls);
        const latest = await db.notes.get(id);
        if (!latest) return;
        const updated = updateLinkPreviewNodes(latest.body, previews);
        if (updated.updated > 0) {
          const patch: Partial<Note> = {
            body: updated.body,
            plain: updated.plain,
            updatedAt: Date.now(),
          };
          // A note with no title yet can take the page title now, like the
          // preview panel used to do.
          if (!latest.title.trim()) {
            const title = previews.find((preview) => preview.title.trim());
            if (title) patch.title = title.title;
          }
          await db.notes.update(id, patch);
        }
        if (announce && updated.updated > 0) {
          notify(
            updated.updated > 1
              ? `${updated.updated} link previews added.`
              : 'Link preview added.',
            'success',
          );
        }
      } catch (error) {
        console.error('Could not read the link previews', error);
        const latest = await db.notes.get(id);
        if (latest) {
          const failed = markLinkPreviewsFailed(latest.body, urls);
          await db.notes.update(id, {
            body: failed.body,
            plain: failed.plain,
            updatedAt: Date.now(),
          });
        }
        if (announce) notify('Could not build the link preview.', 'error');
      }
    },
    [notify],
  );

  // Add the link design to the note body (when it is not there yet) and read
  // every page. This runs when the `link` tag is added, when a link is pasted
  // onto the board, and for links shared from other apps.
  const addLinkPreviews = useCallback(
    async (id: string, urls: readonly string[], announce = true) => {
      if (urls.length === 0) return;
      const latest = await db.notes.get(id);
      if (!latest) return;

      const appended = appendLinkPreviews(
        latest.body,
        urls.map((url) => ({ url, status: 'loading' as const })),
      );
      if (appended.added.length === 0) {
        // Every URL already has its block (for example the tag was removed and
        // added again). Only finish blocks that are still loading.
        const pending = pendingLinkPreviewUrls(latest.body);
        if (pending.length === 0) return;
        await fillLinkPreviews(id, pending, announce);
        return;
      }
      await db.notes.update(id, {
        body: appended.body,
        plain: appended.plain,
        updatedAt: Date.now(),
      });

      if (announce) {
        notify(
          appended.added.length > 1
            ? `Reading ${appended.added.length} links for previews…`
            : 'Reading the link for a preview…',
          'info',
        );
      }
      await fillLinkPreviews(id, appended.added, announce);
    },
    [fillLinkPreviews, notify],
  );

  // Retry preview blocks that were saved while still loading, for example
  // when the app was closed before a page could be read.
  const loadingKeys = useRef(new Set<string>());
  useEffect(() => {
    if (!notes) return;
    for (const note of notes) {
      const pending = pendingLinkPreviewUrls(note.body);
      if (pending.length === 0) continue;
      const key = `${note.id}|${pending.join('\n')}`;
      if (loadingKeys.current.has(key)) continue;
      loadingKeys.current.add(key);
      void fillLinkPreviews(note.id, pending);
    }
  }, [notes, fillLinkPreviews]);

  // The share target runs outside the router, so it asks the board to build
  // previews for the note it just created.
  useEffect(() => {
    const handler = (event: Event) => {
      const noteId = (event as CustomEvent<{ noteId?: unknown }>).detail
        ?.noteId;
      if (typeof noteId !== 'string') return;
      void db.notes.get(noteId).then((note) => {
        if (!note) return;
        highlightNote(note.id);
        const urls = extractLinkUrls(note);
        if (urls.length > 0) {
          void addLinkPreviews(note.id, urls);
        } else {
          openLinkDialog(note);
        }
      });
    };
    window.addEventListener('lonoto:link-preview', handler);
    return () => window.removeEventListener('lonoto:link-preview', handler);
  }, [addLinkPreviews, highlightNote, openLinkDialog]);

  // Make sure a newly created note is visible even if the board was filtered
  // or showing the Done view.
  const revealNewNote = useCallback(() => {
    setDoneView(false);
    setQuery('');
    if (selectedTags.length > 0) {
      const next = new URLSearchParams(searchParams);
      next.delete('tag');
      next.delete('match');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, selectedTags, setQuery, setSearchParams]);

  // Run image recognition in the background after an image note is on the
  // board, so a slow first model load never delays creating the card. Merge
  // with the latest stored tags to avoid clobbering edits made meanwhile.
  const autoTagNote = useCallback(
    async (id: string, body: string) => {
      const sources = collectImageSources(body);
      if (sources.length === 0) return;
      const detected = await detectImageTags(sources);
      if (detected.length === 0) return;
      try {
        const latest = await db.notes.get(id);
        if (!latest) return;
        const merged = normalizeTags([...latest.tags, ...detected]);
        const added = merged.filter((tag) => !latest.tags.includes(tag));
        if (added.length === 0) return;
        await db.notes.update(id, { tags: merged });
        notify(`Auto-tagged: ${added.join(', ')}.`, 'success');
      } catch (error) {
        console.error('Could not save automatic image tags', error);
      }
    },
    [notify],
  );

  // Quick capture: pasting on the board (rather than into a field) creates a
  // note. A pasted link becomes a `link` note whose previews are built right
  // away, so the card shows the page instead of just a raw URL.
  const handlePaste = useCallback(
    (event: ClipboardEvent) => {
      const element =
        event.target instanceof HTMLElement ? event.target : null;
      if (
        element?.isContentEditable ||
        element?.closest(
          'input, textarea, select, [contenteditable="true"], [role="textbox"], [role="dialog"], .MuiDialog-root',
        )
      ) {
        return;
      }

      const data = event.clipboardData;
      if (!data) return;

      const files: File[] = [];
      for (const file of Array.from(data.files)) {
        if (file.type.startsWith('image/')) files.push(file);
      }
      if (files.length === 0) {
        for (const item of Array.from(data.items)) {
          if (item.kind === 'file' && item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) files.push(file);
          }
        }
      }

      const html = data.getData('text/html');
      const anchor = anchorFromHtml(html);
      const plain = data.getData('text/plain').trim();
      const uriList = data
        .getData('text/uri-list')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line && !line.startsWith('#'));

      // A copied link often arrives as HTML with the visible label as the
      // plain text, so the label is not a URL on its own. Treat it as a link
      // when the plain text is missing or is exactly that label.
      const anchorUrl =
        anchor && (!plain || plain === anchor.title) ? anchor.url : null;
      const text = plain || uriList || anchor?.url || '';
      if (files.length === 0 && !text) return;

      event.preventDefault();

      void (async () => {
        try {
          if (files.length > 0) {
            const note = await buildImageNote(files);
            const created = await createNote(note);
            revealNewNote();
            highlightNote(created.id);
            notify(
              files.length === 1
                ? 'Note created from the pasted image.'
                : `Note created from ${files.length} pasted images.`,
              'success',
            );
            void autoTagNote(created.id, note.body);
            return;
          }

          const url = anchorUrl ?? normalizeUrl(text);
          if (url && /^(https?:|mailto:|tel:)/i.test(url)) {
            const fallbackTitle = anchor?.title || '';
            const created = await createNote(
              buildLinkNote(
                {
                  url,
                  title: fallbackTitle,
                  description: '',
                  siteName: domainOf(url),
                },
                { preview: false },
              ),
            );
            revealNewNote();
            highlightNote(created.id);

            // Link notes get their previews built automatically; a mailto or
            // tel link has no page to read, so it keeps its plain card.
            if (/^https?:/i.test(url)) {
              void addLinkPreviews(created.id, [url]);
            } else {
              notify('Note created from the pasted link.', 'success');
            }
            return;
          }

          const created = await createNote(buildTextNote(text));
          revealNewNote();
          highlightNote(created.id);
          notify('Note created from the pasted text.', 'success');
        } catch (error) {
          console.error('Could not create a note from the clipboard', error);
          notify(
            'Could not create a note from the pasted content.',
            'error',
          );
        }
      })();
    },
    [
      addLinkPreviews,
      autoTagNote,
      highlightNote,
      notify,
      revealNewNote,
    ],
  );

  useEffect(() => {
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [handlePaste]);

  const setTagFilters = useCallback(
    (tags: string[], mode: TagMatchMode) => {
      const next = new URLSearchParams(searchParams);
      next.delete('tag');
      for (const tag of normalizeTags(tags)) next.append('tag', tag);
      if (mode === 'any') {
        next.set('match', 'any');
      } else {
        next.delete('match');
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  // Keep hand-written URLs tidy: normalize tag casing and drop a match value
  // that does not change the default behaviour.
  useEffect(() => {
    const rawTags = searchParams.getAll('tag');
    const normalized = normalizeTags(rawTags);
    const tagsDirty =
      normalized.length !== rawTags.length ||
      normalized.some((tag, index) => tag !== rawTags[index]);
    const match = searchParams.get('match');
    const matchDirty = match !== null && match !== 'any';
    if (!tagsDirty && !matchDirty) return;

    const next = new URLSearchParams(searchParams);
    next.delete('tag');
    for (const tag of normalized) next.append('tag', tag);
    if (match === 'any') {
      next.set('match', 'any');
    } else {
      next.delete('match');
    }
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const boardUrl = `${location.pathname}${location.search}`;

  useEffect(() => {
    document.title = 'My Workspace — Notes';
    void cleanupBlankNotes();
  }, []);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (event.key === '/' && !typing) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const activeNotes = useMemo(
    () =>
      (notes ?? []).filter(
        (note) => !isContentlessNote(note) && !isDoneNote(note),
      ),
    [notes],
  );

  const doneNotes = useMemo(
    () =>
      (notes ?? []).filter(
        (note) => !isContentlessNote(note) && isDoneNote(note),
      ),
    [notes],
  );

  // The board and the Done view are two sides of the same list. The done tag
  // is a system tag, so it never appears in the tag dock or tag suggestions.
  const visibleNotes = doneView ? doneNotes : activeNotes;

  const upcomingReminders = useMemo(
    () => collectUpcomingReminders(notes ?? [], modelNow),
    [notes, modelNow],
  );
  // Today's events are a temporary top tier: they sit above pinned notes so
  // the schedule is visible first, then return to their normal place. The
  // start time orders several events happening the same day.
  const todayEventStarts = useMemo(() => {
    const starts = new Map<string, number>();
    for (const reminder of upcomingReminders) {
      if (isReminderToday(reminder, modelNow)) {
        starts.set(reminder.note.id, reminder.start);
      }
    }
    return starts;
  }, [upcomingReminders, modelNow]);
  // The header badge counts what is coming in the next week; the dialog shows
  // everything, including later dates.
  const weekReminderCount = useMemo(
    () => upcomingReminders.filter((reminder) => reminder.dayOffset <= 7).length,
    [upcomingReminders],
  );
  // "Coming up" leads the compact highlight row; suggestions follow it and
  // stay secondary.
  const hasSoonReminders = useMemo(
    () => upcomingReminders.some((reminder) => reminder.dayOffset <= 1),
    [upcomingReminders],
  );

  // The on-device model trains from the note text plus the tiny interaction
  // records in IndexedDB. Suggestions stay hidden until there is something to
  // learn from, so a fresh workspace keeps the board calm.
  const modelProfile = useMemo(
    () => buildModelProfile(activeNotes, usageRows ?? [], modelNow),
    [activeNotes, usageRows, modelNow],
  );
  const upcomingNoteIds = useMemo(
    () => new Set(upcomingReminders.map((reminder) => reminder.note.id)),
    [upcomingReminders],
  );
  const boardSuggestions = useMemo(
    () =>
      learning
        ? rankBoardSuggestions(modelProfile, {
            // Offer a comfortable pool; the strip reveals it two rows at a
            // time instead of scrolling sideways.
            limit: 12,
            excludeIds: upcomingNoteIds,
          })
        : [],
    [learning, modelProfile, upcomingNoteIds],
  );

  useEffect(() => {
    if (!learning || boardSuggestions.length === 0) return;
    recordSuggestionImpressions(boardSuggestions.map((item) => item.note.id));
  }, [learning, boardSuggestions]);

  const tagStats = useMemo(
    () =>
      collectTagStats(visibleNotes).filter((stat) => !isDoneTag(stat.tag)),
    [visibleNotes],
  );
  const allTags = useMemo(
    () => tagStats.map((stat) => stat.tag),
    [tagStats],
  );

  const searchTokens = useMemo(() => tokenize(query), [query]);

  const filteredNotes = useMemo(() => {
    const result = visibleNotes.filter(
      (note) =>
        matchesSearch(note, searchTokens) &&
        filterByTags(note, selectedTags, matchMode),
    );

    result.sort((a, b) => {
      // An event happening today outranks even pinned notes. Among several
      // events, the one that starts first leads.
      const aToday = todayEventStarts.get(a.id);
      const bToday = todayEventStarts.get(b.id);
      if ((aToday !== undefined) !== (bToday !== undefined)) {
        return aToday !== undefined ? -1 : 1;
      }
      if (aToday !== undefined && bToday !== undefined && aToday !== bToday) {
        return aToday - bToday;
      }
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      // "Cooked today" is only a temporary sort: the manual order is not
      // changed, so the recipe returns to its place after the day ends.
      const aCooked = isCookedToday(a, modelNow);
      const bCooked = isCookedToday(b, modelNow);
      if (aCooked !== bCooked) return aCooked ? 1 : -1;
      if (a.order !== b.order) return a.order - b.order;
      return b.updatedAt - a.updatedAt;
    });

    return result;
  }, [
    visibleNotes,
    searchTokens,
    selectedTags,
    matchMode,
    modelNow,
    todayEventStarts,
  ]);

  useSearchHighlights(searchTokens);

  // Once the live query delivers the new card, bring it into view. The card is
  // often mounted a few frames after the paste handler sets the id, so watch
  // the board for the card instead of relying on a single effect pass.
  useEffect(() => {
    if (!highlightedNoteId) return;
    const highlightKey = `${highlightedNoteId}:${highlightNonce}`;
    if (scrolledHighlightRef.current === highlightKey) return;
    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    let cancelScroll: (() => void) | null = null;

    const scrollToCard = () => {
      if (scrolledHighlightRef.current === highlightKey) return true;
      const card = Array.from(
        document.querySelectorAll<HTMLElement>('.note-card[data-note-id]'),
      ).find((element) => element.dataset.noteId === highlightedNoteId);
      if (!card) return false;
      scrolledHighlightRef.current = highlightKey;
      // The header is sticky and its height changes between breakpoints, so
      // measure it instead of relying on a fixed scroll margin. Align the
      // start of the card just below it: a long note should open at its top.
      // The helper keeps tracking the card while images and masonry finish
      // laying out, so a late height change cannot leave us at a stale spot.
      cancelScroll?.();
      cancelScroll = scrollElementToStart(card, { reducedMotion });
      return true;
    };

    if (scrollToCard()) {
      return () => cancelScroll?.();
    }

    const observer = new MutationObserver(() => {
      if (scrollToCard()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const timeout = window.setTimeout(() => observer.disconnect(), 5000);
    return () => {
      observer.disconnect();
      window.clearTimeout(timeout);
      cancelScroll?.();
    };
  }, [highlightNonce, highlightedNoteId]);

  // The board is "whole" while no Done view, search or tag filter narrows it.
  const boardUnfiltered =
    !doneView && !query.trim() && selectedTags.length === 0;
  // Manual ordering only makes sense while the whole board is visible.
  const reorderEnabled = boardUnfiltered;

  const handleNewNote = async () => {
    try {
      await cleanupBlankNotes(0);
      const created = await createNote();
      // Remember that this note was just created so the board can pulse and
      // scroll to it when the editor returns, exactly like a pasted card.
      navigate(`/n/${created.id}`, {
        state: { from: boardUrl, createdNoteId: created.id },
      });
    } catch (error) {
      console.error('Could not create note', error);
      notify('Could not create a note. Is browser storage available?', 'error');
    }
  };

  const handleNewChecklist = async () => {
    try {
      await cleanupBlankNotes(0);
      const created = await createNote({
        body: serializeChecklistBody([]),
        plain: '',
        tags: [CHECKLIST_TAG],
      });
      navigate(`/n/${created.id}`, {
        state: {
          from: boardUrl,
          createdNoteId: created.id,
          checklistMode: true,
        },
      });
    } catch (error) {
      console.error('Could not create checklist', error);
      notify(
        'Could not create a checklist. Is browser storage available?',
        'error',
      );
    }
  };

  const handleTakePhoto = () => {
    cameraInputRef.current?.click();
  };

  const handlePhotoFile = useCallback(
    async (file: File) => {
      try {
        const note = await buildImageNote([file], {
          fallbackAlt: 'Photo',
          multipleTitle: 'Photos',
        });
        const created = await createNote(note);
        revealNewNote();
        highlightNote(created.id);
        notify('Photo note created.', 'success');
        void autoTagNote(created.id, note.body);
      } catch (error) {
        console.error('Could not create a note from the photo', error);
        notify(
          error instanceof Error
            ? error.message
            : 'Could not create a note from that photo.',
          'error',
        );
      }
    },
    [autoTagNote, highlightNote, notify, revealNewNote],
  );

  const handleToggleTag = (tag: string) => {
    const next = selectedTags.includes(tag)
      ? selectedTags.filter((item) => item !== tag)
      : [...selectedTags, tag];
    setTagFilters(next, matchMode);
  };

  const clearFilters = () => {
    setQuery('');
    setTagFilters([], 'all');
  };

  const handleToggleDoneView = () => {
    setDoneView((value) => !value);
    // Filters belong to the view they were chosen in; start the other view
    // clean so the notes it contains are not hidden by stale filters.
    clearFilters();
  };

  const handleToggleDone = useCallback(
    async (note: Note) => {
      // Recipes are reusable: "cooked" records a date and moves the note to the
      // end of the board instead of hiding it in Done.
      if (note.tags.some(isRecipeTag)) {
        try {
          const now = Date.now();
          await db.notes.update(note.id, {
            tags: setDoneTag(note.tags, false),
            cookedAt: now,
            updatedAt: now,
          });
          recordNoteEdit(note.id);
          notify(
            'Marked as cooked for today. It moved to the end of the board.',
            'success',
          );
        } catch (error) {
          console.error('Could not mark the recipe as cooked', error);
          notify('Could not update that recipe.', 'error');
        }
        return;
      }

      const done = note.tags.some(isDoneTag);
      try {
        await db.notes.update(note.id, {
          tags: setDoneTag(note.tags, !done),
          // Restoring a note whose date already passed keeps it on the board
          // instead of letting the automatic sweep complete it again.
          ...(done ? { updatedAt: Date.now() } : {}),
        });
        if (done) {
          notify('Restored to the board.', 'success');
        } else {
          notify(
            note.tags.some(isMovieTag)
              ? 'Marked as seen. Find it in Done.'
              : 'Marked as done. Find it in Done.',
            'success',
          );
        }
      } catch (error) {
        console.error('Could not update the done tag', error);
        notify('Could not update that note.', 'error');
      }
    },
    [notify],
  );

  const handleClearCooked = useCallback(
    async (note: Note) => {
      try {
        await clearCookedAt(note.id);
        recordNoteEdit(note.id);
        notify('Cooked date removed.', 'success');
      } catch (error) {
        console.error('Could not clear the cooked date', error);
        notify('Could not update that recipe.', 'error');
      }
    },
    [notify],
  );

  const handleDateAdd = useCallback(
    (tag: string) => {
      const target = dateTarget;
      if (!target) return;
      void (async () => {
        try {
          const latest = await db.notes.get(target.id);
          if (!latest) throw new Error('That note no longer exists.');
          await db.notes.update(target.id, {
            tags: normalizeTags([...latest.tags, tag]),
          });
          notify('Date added. It will show up in the calendar.', 'success');
        } catch (error) {
          console.error('Could not add the date tag', error);
          notify('Could not add that date.', 'error');
        } finally {
          setDateTarget(null);
        }
      })();
    },
    [dateTarget, notify],
  );

  const handleCopy = async (note: Note) => {
    const text = note.plain.trim();
    if (!text) {
      notify('This note has no text content to copy.', 'info');
      return;
    }
    const copied = await copyText(text);
    notify(
      copied ? 'Note content copied.' : 'Could not copy the note content.',
      copied ? 'success' : 'error',
    );
  };

  const handleContentChange = useCallback(
    async (id: string, body: string, plain: string) => {
      try {
        const latest = await db.notes.get(id);
        if (!latest) return;
        const nextTags = syncTypeTags(latest.tags, body);
        const patch: Partial<Note> = { body, plain };
        if (!sameTags(nextTags, latest.tags)) patch.tags = nextTags;
        await db.notes.update(id, patch);
        recordNoteEdit(id);
      } catch (error) {
        console.error('Could not save the checklist change', error);
        notify('Could not save that change.', 'error');
      }
    },
    [notify],
  );

  const handleTagsChange = useCallback(
    async (id: string, tags: string[]) => {
      const next = normalizeTags(tags);
      recordNoteEdit(id);
      try {
        const existing = await db.notes.get(id);
        const patch: Partial<Note> = { tags: next };
        const hadRecipe = existing?.tags.some(isRecipeTag) ?? false;
        const hasRecipe = next.some(isRecipeTag);
        const hadLink = existing?.tags.includes('link') ?? false;
        const hasLink = next.includes('link');
        const hadAlarm = existing?.tags.some(isAlarmTag) ?? false;
        const hasAlarm = next.some(isAlarmTag);
        const addRecipeTemplate = Boolean(
          existing && !hadRecipe && hasRecipe && isBlankNoteBody(existing.body),
        );

        if (addRecipeTemplate && existing) {
          const template = buildRecipeTemplate();
          patch.body = template.body;
          patch.plain = template.plain;
          patch.tags = syncTypeTags(next, template.body);
          patch.updatedAt = Date.now();
          if (!existing.title.trim()) patch.title = 'New recipe';
        }

        await db.notes.update(id, patch);
        // The cooked date belongs to the recipe workflow; drop it when the
        // recipe tag is removed so it cannot reappear later.
        if (existing && hadRecipe && !hasRecipe) {
          await clearCookedAt(id);
        }

        if (addRecipeTemplate) {
          notify(
            'Recipe template added. Fill in the servings, photo, ingredients and steps.',
            'success',
          );
        }

        const hadMovie = existing?.tags.some(isMovieTag) ?? false;
        const hasMovie = next.some(isMovieTag);
        if (existing && !hadMovie && hasMovie) {
          if (isMovieLookupEnabled()) {
            setMovieTarget({ id, title: existing.title });
          } else {
            notify(
              'Movie lookup is unavailable in this static build. The tag was added without details.',
              'info',
            );
          }
        }

        if (existing && !hadLink && hasLink) {
          const urls = extractLinkUrls(existing);
          if (urls.length === 0) {
            // No URL to read yet: let the user add one in the panel.
            setLinkTarget({ id, url: '', preview: null });
          } else {
            void addLinkPreviews(id, urls);
          }
        }

        if (existing && !hadAlarm && hasAlarm) {
          notify(alarmTagHint(next) ?? 'Alarm added.', 'info');
        }
      } catch (error) {
        console.error('Could not save the tags', error);
        notify('Could not save those tags.', 'error');
      }
    },
    [addLinkPreviews, notify],
  );

  const handleMovieInsert = useCallback(
    async (payload: MoviePayload) => {
      const target = movieTarget;
      if (!target) return;
      try {
        const latest = await db.notes.get(target.id);
        if (!latest) throw new Error('That note no longer exists.');
        const result = buildMovieBody(latest.body, payload);
        const nextTags = syncTypeTags(latest.tags, result.body);
        const patch: Partial<Note> = {
          body: result.body,
          plain: result.plain,
          updatedAt: Date.now(),
        };
        if (!sameTags(nextTags, latest.tags)) patch.tags = nextTags;
        await db.notes.update(target.id, patch);
        notify(
          payload.details.poster && !payload.posterDataUrl
            ? 'Movie info added. The poster could not be embedded, so it was skipped.'
            : 'Movie info added to the note.',
          payload.details.poster && !payload.posterDataUrl ? 'info' : 'success',
        );
      } catch (error) {
        console.error('Could not add movie info', error);
        notify(
          error instanceof Error
            ? error.message
            : 'Could not add the movie info.',
          'error',
        );
        throw error;
      }
    },
    [movieTarget, notify],
  );

  const handleLinkSave = useCallback(
    async (preview: LinkPreview) => {
      const target = linkTarget;
      if (!target) return;
      const latest = await db.notes.get(target.id);
      if (!latest) throw new Error('That note no longer exists.');

      const appended = appendLinkPreviews(latest.body, [
        {
          ...preview,
          // A preview saved without a title was never read; let the board fill
          // it in. A user-edited preview stays exactly as saved.
          status: preview.title.trim() ? 'ready' : 'loading',
        },
      ]);
      if (appended.added.length > 0) {
        await db.notes.update(target.id, {
          body: appended.body,
          plain: appended.plain,
          updatedAt: Date.now(),
        });
      }
      notify('Link preview saved.', 'success');
    },
    [linkTarget, notify],
  );

  const handleTogglePin = async (note: Note) => {
    try {
      await setPinned(note.id, !note.pinned);
      if (!note.pinned) recordSuggestionPrioritized(note.id);
    } catch (error) {
      console.error('Could not pin note', error);
      notify('Could not update the pin.', 'error');
    }
  };

  // Clicking a coming-up card or a suggestion locates the note on the board
  // instead of opening the editor: clear any filter hiding it, then scroll to
  // and pulse the card.
  const handleBackToTop = useCallback(() => {
    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    window.scrollTo({
      top: 0,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  }, []);

  const locateNote = useCallback(
    (id: string) => {
      setDoneView(false);
      setQuery('');
      if (selectedTags.length > 0) {
        const next = new URLSearchParams(searchParams);
        next.delete('tag');
        next.delete('match');
        setSearchParams(next, { replace: true });
      }
      highlightNote(id);
    },
    [
      highlightNote,
      searchParams,
      selectedTags,
      setDoneView,
      setQuery,
      setSearchParams,
    ],
  );

  // A reminder notification opens the board with a one-shot `?focus=<id>`.
  // Consume it, drop any filter that could hide the note, then scroll to and
  // pulse the card. The parameter is removed so a reload stays on the board.
  const consumeFocusParam = useCallback(() => {
    const focusId = searchParams.get('focus');
    if (!focusId) return;
    const next = new URLSearchParams(searchParams);
    next.delete('focus');
    next.delete('tag');
    next.delete('match');
    setSearchParams(next, { replace: true });
    setDoneView(false);
    setQuery('');
    highlightNote(focusId);
  }, [highlightNote, searchParams, setSearchParams]);

  useEffect(() => {
    consumeFocusParam();
  }, [consumeFocusParam]);

  const handleOpenSuggestedNote = useCallback(
    (note: Note) => locateNote(note.id),
    [locateNote],
  );

  const handlePrioritizeSuggestion = useCallback(
    async (note: Note) => {
      try {
        await setPinned(note.id, true);
        recordSuggestionPrioritized(note.id);
        notify(
          `“${note.title.trim() || 'Untitled note'}” is pinned to the top.`,
          'success',
        );
      } catch (error) {
        console.error('Could not prioritize the suggested note', error);
        notify('Could not prioritize that note.', 'error');
      }
    },
    [notify],
  );

  const handleDismissSuggestion = useCallback((note: Note) => {
    recordSuggestionDismiss(note.id);
  }, []);

  /**
   * Move `sourceId` next to `targetId`, then persist the whole board order.
   * Pinned notes must stay above unpinned ones: dropping an unpinned note into
   * the pinned area pins it, and dropping a pinned note into the unpinned area
   * unpins it.
   */
  const commitReorder = useCallback(
    async (
      sourceId: string,
      targetId: string,
      position: 'before' | 'after',
    ) => {
      const base = filteredNotes;
      const fromIndex = base.findIndex((note) => note.id === sourceId);
      const targetIndex = base.findIndex((note) => note.id === targetId);
      if (fromIndex < 0 || targetIndex < 0 || fromIndex === targetIndex) return;

      const next = [...base];
      const [moved] = next.splice(fromIndex, 1);
      const insertAt = next.findIndex((note) => note.id === targetId);
      if (insertAt < 0) return;
      next.splice(position === 'after' ? insertAt + 1 : insertAt, 0, moved);

      const movedIndex = next.findIndex((note) => note.id === sourceId);
      // Today's events sit above pinned notes temporarily, so they are not
      // part of the pinned/unpinned boundary when deciding whether a dragged
      // note should change pin state.
      const priority = (note: Note) => todayEventStarts.has(note.id);
      const pinnedAfter = next
        .slice(movedIndex + 1)
        .some((note) => !priority(note) && note.pinned);
      const unpinnedBefore = next
        .slice(0, movedIndex)
        .some((note) => !priority(note) && !note.pinned);

      let pinned = moved.pinned;
      let message: string | null = null;
      if (!pinned && pinnedAfter) {
        pinned = true;
        message = 'Pinned this note to keep pinned notes at the top.';
      } else if (pinned && unpinnedBefore) {
        pinned = false;
        message = 'Unpinned this note because it now sits below pinned notes.';
      }

      // Write the manual order around the temporary priority tier: today's
      // events keep their saved order so they return to their old place once
      // the day is over, and the remaining notes are packed in display order.
      let slot = 0;
      const entries = next.map((note) => {
        if (priority(note)) {
          return {
            id: note.id,
            order: note.order ?? 0,
            pinned: note.pinned,
          };
        }
        const entry = {
          id: note.id,
          order: slot * ORDER_STEP,
          pinned: note.id === sourceId ? pinned : note.pinned,
        };
        slot += 1;
        return entry;
      });

      try {
        await saveBoardOrder(entries);
        if (message) notify(message, 'info');
      } catch (error) {
        console.error('Could not save the note order', error);
        notify('Could not save the new note order.', 'error');
      }
    },
    [filteredNotes, notify, todayEventStarts],
  );

  const moveNoteBy = useCallback(
    (noteId: string, step: -1 | 1) => {
      if (!reorderEnabled) return;
      const index = filteredNotes.findIndex((note) => note.id === noteId);
      const targetIndex = index + step;
      if (index < 0 || targetIndex < 0 || targetIndex >= filteredNotes.length) {
        return;
      }
      const target = filteredNotes[targetIndex];
      void commitReorder(noteId, target.id, step < 0 ? 'before' : 'after');
    },
    [commitReorder, filteredNotes, reorderEnabled],
  );

  const handleReorderPointerDown = useCallback(
    (noteId: string, event: ReactPointerEvent<HTMLElement>) => {
      if (!reorderEnabled) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      pointerCleanupRef.current?.();

      const pointerId = event.pointerId;
      let currentTarget: { id: string; position: 'before' | 'after' } | null =
        null;

      setDraggingId(noteId);
      setDropTarget(null);
      document.body.classList.add('is-reordering');

      const resolveTarget = (clientX: number, clientY: number) => {
        const element = document.elementFromPoint(clientX, clientY);
        const card = element?.closest<HTMLElement>(
          '.note-card[data-note-id]',
        );
        const targetId = card?.dataset.noteId;
        if (!card || !targetId || targetId === noteId) return null;
        const rect = card.getBoundingClientRect();
        return {
          id: targetId,
          position: (clientY < rect.top + rect.height / 2
            ? 'before'
            : 'after') as 'before' | 'after',
        };
      };

      const handleMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== pointerId) return;
        moveEvent.preventDefault();
        currentTarget = resolveTarget(moveEvent.clientX, moveEvent.clientY);
        setDropTarget((current) => {
          if (!currentTarget) return null;
          if (
            current?.id === currentTarget.id &&
            current.position === currentTarget.position
          ) {
            return current;
          }
          return currentTarget;
        });
        // Keep the board scrolling while dragging near the viewport edges.
        const margin = 72;
        if (moveEvent.clientY < margin) {
          window.scrollBy(0, -14);
        } else if (moveEvent.clientY > window.innerHeight - margin) {
          window.scrollBy(0, 14);
        }
      };

      const finish = () => {
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
        window.removeEventListener('pointercancel', handleCancel);
        window.removeEventListener('blur', handleCancel);
        document.body.classList.remove('is-reordering');
        pointerCleanupRef.current = null;
        setDraggingId(null);
        setDropTarget(null);
      };

      const handleUp = (upEvent: PointerEvent) => {
        if (upEvent.pointerId !== pointerId) return;
        const target =
          currentTarget ??
          resolveTarget(upEvent.clientX, upEvent.clientY);
        finish();
        if (target) {
          void commitReorder(noteId, target.id, target.position);
        }
      };

      const handleCancel = (cancelEvent: Event) => {
        if (
          cancelEvent instanceof PointerEvent &&
          cancelEvent.pointerId !== pointerId
        ) {
          return;
        }
        finish();
      };

      window.addEventListener('pointermove', handleMove, { passive: false });
      window.addEventListener('pointerup', handleUp);
      window.addEventListener('pointercancel', handleCancel);
      window.addEventListener('blur', handleCancel);
      pointerCleanupRef.current = finish;
    },
    [commitReorder, reorderEnabled],
  );

  useEffect(() => {
    return () => pointerCleanupRef.current?.();
  }, []);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteNote(deleteTarget.id);
      notify('Note deleted.', 'success');
    } catch (error) {
      console.error('Could not delete note', error);
      notify('Could not delete that note.', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      const added = await seedSamples();
      clearFilters();
      notify(
        added > 0
          ? `Added ${added} sample notes. Edit or delete them as you like.`
          : 'Sample notes are already in your workspace.',
        added > 0 ? 'success' : 'info',
      );
    } catch (error) {
      console.error('Could not add samples', error);
      notify('Could not add sample notes.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const loading = notes === undefined;

  return (
    <Box
      sx={{
        minHeight: '100dvh',
        // Keep the last card clear of the fixed tag dock. The dock publishes
        // its real height (two rows on phones, safe-area inset, expanded
        // list), so the reserved space follows instead of guessing 92px.
        pb: 'max(92px, calc(var(--tag-dock-height, 92px) + 16px))',
      }}
    >
      <Header
        query={query}
        onQueryChange={setQuery}
        totalCount={visibleNotes.length}
        filteredCount={filteredNotes.length}
        onOpenSettings={() => setSettingsOpen(true)}
        onNewNote={() => void handleNewNote()}
        onNewChecklist={() => void handleNewChecklist()}
        onNewPhotoNote={handleTakePhoto}
        searchRef={searchRef}
        online={online}
        doneView={doneView}
        onToggleDoneView={handleToggleDoneView}
        onOpenCalendar={() => navigate('/calendar')}
        reminderCount={weekReminderCount}
        onOpenReminders={() => setRemindersOpen(true)}
      />

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void handlePhotoFile(file);
        }}
      />

      <Box
        component="main"
        sx={{
          px: { xs: 1.5, sm: 2.5, md: 4 },
          pt: { xs: 2.5, md: 3.5 },
        }}
      >
        {doneView ? (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.25,
              mb: 2,
              px: { xs: 1.5, sm: 2 },
              py: 1.25,
              borderRadius: '16px',
              bgcolor: 'secondaryContainer',
              color: 'onSecondaryContainer',
            }}
          >
            <Inventory2OutlinedIcon
              sx={{ fontSize: 22, flex: '0 0 auto' }}
            />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Stack direction="row" alignItems="center" spacing={0.25}>
                <Typography variant="subtitle2" sx={{ fontWeight: 500 }}>
                  Done notes
                </Typography>
                <InfoHint label="About done notes" title="Done notes">
                  Hidden from the board. Restore a note to bring it back.
                </InfoHint>
              </Stack>
            </Box>
            <Button
              size="small"
              color="inherit"
              startIcon={<ArrowBackRoundedIcon sx={{ fontSize: 17 }} />}
              onClick={handleToggleDoneView}
              sx={{ flex: '0 0 auto', whiteSpace: 'nowrap' }}
            >
              Board
            </Button>
          </Box>
        ) : null}

        {boardUnfiltered && (hasSoonReminders || boardSuggestions.length > 0) ? (
          <BoardHighlights
            reminders={upcomingReminders}
            suggestions={boardSuggestions}
            onLocateNote={locateNote}
            onOpenAllReminders={() => setRemindersOpen(true)}
            onOpenSuggestion={handleOpenSuggestedNote}
            onPrioritize={(note) => void handlePrioritizeSuggestion(note)}
            onDismiss={handleDismissSuggestion}
          />
        ) : null}

        {loading ? (
          <MasonryGrid
            items={Array.from({ length: 6 }, (_, index) => index)}
            getKey={(index) => `skeleton-${index}`}
            renderItem={(index) => (
              <Skeleton
                variant="rectangular"
                height={190 + (index % 3) * 70}
                sx={{ borderRadius: '16px' }}
              />
            )}
          />
        ) : visibleNotes.length === 0 ? (
          doneView ? (
            <Stack
              alignItems="center"
              spacing={2}
              sx={{ py: { xs: 8, md: 12 }, textAlign: 'center' }}
            >
              <Box
                sx={{
                  width: 76,
                  height: 76,
                  borderRadius: '20px',
                  display: 'grid',
                  placeItems: 'center',
                  color: 'onSecondaryContainer',
                  bgcolor: 'secondaryContainer',
                }}
              >
                <Inventory2OutlinedIcon sx={{ fontSize: 36 }} />
              </Box>
              <Stack direction="row" alignItems="center" spacing={0.25}>
                <Typography variant="h4">
                  Nothing in Done
                </Typography>
                <InfoHint label="About done notes" title="Done notes">
                  Notes you mark as done or seen are kept here, hidden from the
                  board. Mark a note from the board to clear it without
                  deleting it.
                </InfoHint>
              </Stack>
              <Button
                variant="contained"
                startIcon={<ArrowBackRoundedIcon />}
                onClick={handleToggleDoneView}
              >
                Back to board
              </Button>
            </Stack>
          ) : doneNotes.length > 0 ? (
            <Stack
              alignItems="center"
              spacing={2}
              sx={{ py: { xs: 8, md: 12 }, textAlign: 'center' }}
            >
              <Box
                sx={{
                  width: 76,
                  height: 76,
                  borderRadius: '20px',
                  display: 'grid',
                  placeItems: 'center',
                  color: theme.palette.mode === 'dark' ? 'success.main' : 'success.main',
                  bgcolor: alpha(theme.palette.success.main, 0.14),
                }}
              >
                <CheckCircleOutlineRoundedIcon sx={{ fontSize: 36 }} />
              </Box>
              <Stack direction="row" alignItems="center" spacing={0.25}>
                <Typography variant="h4">
                  Board is clear
                </Typography>
                <InfoHint label="About the clear board" title="Board is clear">
                  Every note is tucked away in Done. They are still saved and
                  can be restored whenever you need them.
                </InfoHint>
              </Stack>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1.25}
                sx={{ pt: 1 }}
              >
                <Button
                  variant="contained"
                  startIcon={<AddRoundedIcon />}
                  onClick={() => void handleNewNote()}
                >
                  New note
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<ChecklistRoundedIcon />}
                  onClick={() => void handleNewChecklist()}
                >
                  New checklist
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<Inventory2OutlinedIcon />}
                  onClick={handleToggleDoneView}
                >
                  View done ({doneNotes.length})
                </Button>
              </Stack>
            </Stack>
          ) : (
            <Stack
              alignItems="center"
              spacing={2}
              sx={{ py: { xs: 8, md: 12 }, textAlign: 'center' }}
            >
              <Box
                sx={{
                  width: 76,
                  height: 76,
                  borderRadius: '20px',
                  display: 'grid',
                  placeItems: 'center',
                  color: 'onPrimaryContainer',
                  bgcolor: 'primaryContainer',
                }}
              >
                <StickyNote2OutlinedIcon sx={{ fontSize: 36 }} />
              </Box>
              <Stack direction="row" alignItems="center" spacing={0.25}>
                <Typography variant="h4">
                  Your workspace is empty
                </Typography>
                <InfoHint label="About this workspace" title="Your workspace">
                  <p>
                    Capture recipes, tickets, snippets or anything else. Add
                    tags to group notes, and use the toolbar for checklists,
                    images, code and links.
                  </p>
                  <p>
                    Use the + button to create a note, checklist or photo note,
                    or paste text, a link or an image anywhere on the board.
                  </p>
                </InfoHint>
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ pt: 1 }}>
                <Button
                  variant="contained"
                  startIcon={<AddRoundedIcon />}
                  onClick={() => void handleNewNote()}
                >
                  Create your first note
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<ChecklistRoundedIcon />}
                  onClick={() => void handleNewChecklist()}
                >
                  New checklist
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<AutoAwesomeOutlinedIcon />}
                  onClick={() => void handleSeed()}
                  disabled={seeding}
                >
                  {seeding ? 'Adding samples…' : 'Load sample notes'}
                </Button>
              </Stack>
            </Stack>
          )
        ) : filteredNotes.length === 0 ? (
          <Stack
            alignItems="center"
            spacing={2}
            sx={{ py: { xs: 8, md: 12 }, textAlign: 'center' }}
          >
            <SearchOffRoundedIcon
              sx={{ fontSize: 54, color: 'text.secondary', opacity: 0.7 }}
            />
            <Stack direction="row" alignItems="center" spacing={0.25}>
              <Typography variant="h5">
                No notes match
              </Typography>
              <InfoHint label="About empty search results" title="No notes match">
                Try a different search, remove a tag filter, or switch the tag
                matching mode.
              </InfoHint>
            </Stack>
            <Button variant="outlined" onClick={clearFilters}>
              Clear search and filters
            </Button>
          </Stack>
        ) : (
          <MasonryGrid
            items={filteredNotes}
            getKey={(note) => note.id}
            renderItem={(note) => (
              <NoteCard
                note={note}
                highlighted={note.id === highlightedNoteId}
                isTagSelected={(tag) => selectedTags.includes(tag)}
                onOpen={(noteId, focusChecklistIndex) =>
                  navigate(`/n/${noteId}`, {
                    state: {
                      from: boardUrl,
                      ...(focusChecklistIndex === undefined
                        ? {}
                        : { focusChecklistIndex }),
                    },
                  })
                }
                onTagClick={handleToggleTag}
                onCopy={(item) => void handleCopy(item)}
                onDelete={setDeleteTarget}
                onTogglePin={(item) => void handleTogglePin(item)}
                onToggleDone={(item) => void handleToggleDone(item)}
                onClearCooked={(item) => void handleClearCooked(item)}
                onAddDate={(item) =>
                  setDateTarget({
                    id: item.id,
                    title: item.title,
                    tags: item.tags,
                  })
                }
                onEditLink={openLinkDialog}
                onContentChange={handleContentChange}
                onTagsChange={(id, tags) => void handleTagsChange(id, tags)}
                allTags={allTags}
                now={modelNow}
                drag={{
                  // Today's events are ordered by time, so dragging them would
                  // just snap back. Hide the handle until the day is over.
                  enabled: reorderEnabled && !todayEventStarts.has(note.id),
                  dragging: draggingId === note.id,
                  dropPosition:
                    dropTarget?.id === note.id ? dropTarget.position : null,
                  onPointerDown: (event) =>
                    handleReorderPointerDown(note.id, event),
                  onMoveBy: (step) => moveNoteBy(note.id, step),
                }}
              />
            )}
          />
        )}
      </Box>

      <TagDock
        stats={tagStats}
        selected={selectedTags}
        mode={matchMode}
        totalCount={visibleNotes.length}
        filteredCount={filteredNotes.length}
        onToggle={handleToggleTag}
        onClear={() => setTagFilters([], 'all')}
        onModeChange={(mode) => setTagFilters(selectedTags, mode)}
      />

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        notes={notes ?? []}
        notify={notify}
      />

      <MovieLookupDialog
        open={Boolean(movieTarget)}
        initialTitle={movieTarget?.title ?? ''}
        onClose={() => setMovieTarget(null)}
        onInsert={handleMovieInsert}
      />

      <LinkPreviewDialog
        open={Boolean(linkTarget)}
        initialUrl={linkTarget?.url ?? ''}
        initialPreview={linkTarget?.preview ?? null}
        onClose={() => setLinkTarget(null)}
        onSave={handleLinkSave}
      />

      <DateTagDialog
        open={Boolean(dateTarget)}
        onClose={() => setDateTarget(null)}
        onAdd={handleDateAdd}
        existingTags={dateTarget?.tags ?? []}
      />

      <RemindersDialog
        open={remindersOpen}
        onClose={() => setRemindersOpen(false)}
        notes={notes ?? []}
        notify={notify}
        onOpenNote={(id) => {
          setRemindersOpen(false);
          navigate(`/n/${id}`);
        }}
        onOpenCalendar={() => {
          setRemindersOpen(false);
          navigate('/calendar');
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete note?"
        message={
          deleteTarget
            ? `“${deleteTarget.title || 'Untitled note'}” will be removed from this browser. This cannot be undone.`
            : ''
        }
        confirmLabel="Delete note"
        destructive
        onConfirm={() => void handleDelete()}
      />

      <Zoom in={showBackToTop} unmountOnExit>
        <Tooltip title="Back to top" placement="left">
          <Fab
            size="medium"
            color="primary"
            aria-label="Back to top"
            onClick={handleBackToTop}
            sx={{
              position: 'fixed',
              right: { xs: 16, sm: 24 },
              // Float above the fixed tag dock, including iOS safe areas.
              bottom: 'calc(env(safe-area-inset-bottom) + 88px)',
              // Sit just above the tag dock at rest, but let an expanded tag
              // panel paint over the button instead of covering the tags.
              zIndex: theme.zIndex.appBar - 1,
            }}
          >
            <ArrowUpwardRoundedIcon />
          </Fab>
        </Tooltip>
      </Zoom>

      <Snackbar
        open={toast.open}
        autoHideDuration={4000}
        onClose={() => setToast((current) => ({ ...current, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ mb: { xs: 7, sm: 8 } }}
      >
        <Alert
          severity={toast.severity}
          variant="filled"
          onClose={() => setToast((current) => ({ ...current, open: false }))}
          sx={{ borderRadius: '8px' }}
        >
          {toast.message}
        </Alert>
      </Snackbar>

    </Box>
  );
}
