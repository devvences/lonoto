import {
  Alert,
  alpha,
  AppBar,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  IconButton,
  Paper,
  Skeleton,
  Snackbar,
  Stack,
  TextField,
  Toolbar,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import TaskAltRoundedIcon from '@mui/icons-material/TaskAltRounded';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import RestoreRoundedIcon from '@mui/icons-material/RestoreRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';
import CloudDoneOutlinedIcon from '@mui/icons-material/CloudDoneOutlined';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import LinkRoundedIcon from '@mui/icons-material/LinkRounded';
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
} from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { $createParagraphNode, $getNodeByKey, $getRoot, type EditorState, type LexicalEditor } from 'lexical';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin';
import { ListPlugin } from '@lexical/react/LexicalListPlugin';
import { CheckListPlugin } from '@lexical/react/LexicalCheckListPlugin';
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin';
import { AutoLinkPlugin } from '@lexical/react/LexicalAutoLinkPlugin';
import { MarkdownShortcutPlugin } from '@lexical/react/LexicalMarkdownShortcutPlugin';
import { TabIndentationPlugin } from '@lexical/react/LexicalTabIndentationPlugin';
import { TRANSFORMERS } from '@lexical/markdown';
import type { LinkPreview, Note, SaveStatus } from '../types';
import {
  db,
  deleteNote,
  ensurePersistentStorage,
  topOrderForGroup,
} from '../db/db';
import { useLearningEnabled } from '../hooks/useLearning';
import { formatDate } from '../lib/time';
import {
  collectTagStats,
  isDoneTag,
  normalizeTags,
  setDoneTag,
} from '../lib/tags';
import {
  buildMovieNodes,
  isMovieLookupEnabled,
  isMovieTag,
  type MoviePayload,
} from '../lib/movie';
import { isContentlessNote, isDateTag } from '../lib/calendar';
import {
  $appendRecipeTemplate,
  isBlankNoteBody,
  isCookedToday,
  isRecipeTag,
} from '../lib/recipe';
import { isValidUrl, normalizeUrl } from '../lib/url';
import {
  extractLinkUrl,
  extractLinkUrls,
  noteLinkPreviews,
} from '../lib/linkPreview';
import { linkPreviewsFromBody } from '../lib/linkPreviewNodes';
import { buildModelProfile, suggestForDraft } from '../lib/noteModel';
import {
  recordLinkClick,
  recordNoteEdit,
  recordNoteOpen,
} from '../lib/learning';
import { NOTE_NODES } from '../editor/nodes';
import { alarmTagHint, isAlarmTag } from '../lib/alarm';
import { detectImageTags } from '../lib/imageClassifier';
import {
  $createLinkPreviewNode,
  $isLinkPreviewNode,
} from '../editor/nodes/LinkPreviewNode';
import { lexicalTheme } from '../editor/lexical-theme';
import EditorToolbar from '../editor/EditorToolbar';
import CodeHighlightPlugin from '../editor/plugins/CodeHighlightPlugin';
import ImagesPlugin from '../editor/plugins/ImagesPlugin';
import ChecklistBehaviorPlugin from '../editor/plugins/ChecklistBehaviorPlugin';
import {
  LinkPreviewEditPlugin,
  LinkPreviewLoaderPlugin,
} from '../editor/plugins/LinkPreviewPlugin';
import { AUTO_LINK_MATCHERS } from '../editor/plugins/autoLinkMatchers';
import { type ChecklistProgress, $collectChecklistItems } from '../lib/checklist';
import {
  checklistPlain,
  parseChecklistOnly,
  sameTags,
  serializeChecklistBody,
  syncTypeTags,
  type ChecklistItem,
} from '../lib/noteTypes';
import TagChip from '../components/TagChip';
import ChecklistEditor from '../components/ChecklistEditor';
import ConfirmDialog from '../components/ConfirmDialog';
import MovieLookupDialog from '../components/MovieLookupDialog';
import LinkPreviewDialog from '../components/LinkPreviewDialog';
import DateTagDialog from '../components/DateTagDialog';
import InfoHint from '../components/InfoHint';
import NoteSuggestionsPanel from '../components/NoteSuggestionsPanel';

function EditorRefPlugin({
  onReady,
}: {
  onReady: (editor: LexicalEditor | null) => void;
}) {
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    onReady(editor);
    return () => onReady(null);
  }, [editor, onReady]);
  return null;
}

interface Toast {
  open: boolean;
  message: string;
  severity: 'success' | 'error' | 'info';
}

export default function EditorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useTheme();
  const learning = useLearningEnabled();

  // The calendar opens notes with { from: '/calendar' } so Back/Save returns
  // there instead of dumping the user on the board.
  const returnTo =
    typeof (location.state as { from?: unknown } | null)?.from === 'string' &&
    (location.state as { from: string }).from.startsWith('/')
      ? (location.state as { from: string }).from
      : '/';
  const returnLabel = returnTo === '/calendar' ? 'calendar' : 'board';

  // A note created from the board's New note button should be pulsed and
  // brought into view when the editor returns, just like one created by
  // pasting on the board. Other notes return to the same board position.
  const createdNoteIdState = (
    location.state as { createdNoteId?: unknown } | null
  )?.createdNoteId;
  const createdNoteId =
    typeof createdNoteIdState === 'string' ? createdNoteIdState : null;
  const focusReturnTo = useMemo(() => {
    if (!createdNoteId || returnTo.startsWith('/calendar')) return returnTo;
    const [path, query = ''] = returnTo.split('?');
    const params = new URLSearchParams(query);
    params.set('focus', createdNoteId);
    return `${path}?${params.toString()}`;
  }, [createdNoteId, returnTo]);

  // The board can send the index of a checklist item that was tapped, so the
  // editor starts with the caret on that item instead of at the title.
  const focusChecklistIndexState = (
    location.state as { focusChecklistIndex?: unknown } | null
  )?.focusChecklistIndex;
  const focusChecklistIndex =
    typeof focusChecklistIndexState === 'number' &&
    Number.isInteger(focusChecklistIndexState) &&
    focusChecklistIndexState >= 0
      ? focusChecklistIndexState
      : null;
  const startChecklistMode =
    (location.state as { checklistMode?: unknown } | null)?.checklistMode ===
    true;

  const [note, setNote] = useState<Note | null | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [hasBody, setHasBody] = useState(false);
  const [draftPlain, setDraftPlain] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  // The text currently typed into the tag field but not yet turned into a
  // chip. Tracked so it can be committed when the field loses focus.
  const [tagDraft, setTagDraft] = useState('');
  const [pinned, setPinned] = useState(false);
  const [status, setStatus] = useState<SaveStatus>('saved');
  const [lexicalChecklistProgress, setLexicalChecklistProgress] =
    useState<ChecklistProgress>({
      total: 0,
      checked: 0,
    });
  // Checklist-only notes use a dedicated roomy editor instead of Lexical.
  const [checklistMode, setChecklistMode] = useState(false);
  const [checklistItems, setChecklistItems] = useState<ChecklistItem[]>([]);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [movieOpen, setMovieOpen] = useState(false);
  const [linkTarget, setLinkTarget] = useState<{
    url: string;
    preview: LinkPreview | null;
    nodeKey?: string;
  } | null>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const [editingDateTag, setEditingDateTag] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast>({
    open: false,
    message: '',
    severity: 'info',
  });

  const noteRef = useRef<Note | null>(null);
  const pendingRef = useRef<Partial<Note>>({});
  const timerRef = useRef<number | undefined>(undefined);
  const deletedRef = useRef(false);
  const mountedRef = useRef(true);
  const editorRef = useRef<LexicalEditor | null>(null);
  const focusedChecklistRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const notify = useCallback(
    (message: string, severity: Toast['severity'] = 'info') => {
      setToast({ open: true, message, severity });
    },
    [],
  );

  // The cooked mark is temporary, so refresh the editor's clock even when the
  // user leaves the page open across a day boundary.
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = window.setInterval(refresh, 15 * 60 * 1000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const allNotes = useLiveQuery(() => db.notes.toArray(), []);
  const usageRows = useLiveQuery(() => db.usage.toArray(), []);
  const allTags = useMemo(
    () =>
      collectTagStats(allNotes ?? [])
        .map((stat) => stat.tag)
        .filter((tag) => !isDoneTag(tag)),
    [allNotes],
  );

  const modelProfile = useMemo(
    () => buildModelProfile(allNotes ?? [], usageRows ?? []),
    [allNotes, usageRows],
  );
  const deferredPlain = useDeferredValue(draftPlain);
  const draftSuggestions = useMemo(() => {
    if (!learning || !note) return [];
    return suggestForDraft(modelProfile, {
      id: note.id,
      title,
      plain: deferredPlain,
      tags,
    });
  }, [learning, modelProfile, note, title, deferredPlain, tags]);

  useEffect(() => {
    let active = true;
    if (!id) {
      setNote(null);
      setTagDraft('');
      setDraftPlain('');
      setChecklistMode(false);
      setChecklistItems([]);
      return;
    }
    setNote(undefined);
    void db.notes.get(id).then((found) => {
      if (!active) return;
      if (!found) {
        setNote(null);
        setDraftPlain('');
        setChecklistMode(false);
        setChecklistItems([]);
        return;
      }
      const parsedChecklist = parseChecklistOnly(found.body);
      const useChecklistEditor =
        parsedChecklist !== null ||
        (startChecklistMode && isBlankNoteBody(found.body));
      const initialChecklistBody = serializeChecklistBody([]);
      const prepared =
        useChecklistEditor && !found.body.trim()
          ? {
              ...found,
              body: initialChecklistBody,
              tags: syncTypeTags(found.tags, initialChecklistBody),
            }
          : found;
      noteRef.current = prepared;
      setNote(prepared);
      setTitle(prepared.title);
      setHasBody(Boolean(prepared.plain.trim()));
      setDraftPlain(prepared.plain);
      setTags(prepared.tags);
      setTagDraft('');
      setPinned(prepared.pinned);
      setStatus('saved');
      setSavedAt(prepared.updatedAt);
      setChecklistMode(useChecklistEditor);
      setChecklistItems(useChecklistEditor ? (parsedChecklist ?? []) : []);
      setLexicalChecklistProgress({ total: 0, checked: 0 });
      recordNoteOpen(found.id);
    });
    return () => {
      active = false;
    };
  }, [id, startChecklistMode]);

  const flush = useCallback(async (): Promise<'saved' | 'empty' | 'error'> => {
    const current = noteRef.current;
    if (!current) return 'empty';
    const patch = pendingRef.current;
    if (Object.keys(patch).length === 0) return 'empty';
    pendingRef.current = {};
    const next: Note = { ...current, ...patch, updatedAt: Date.now() };
    noteRef.current = next;
    try {
      await db.notes.put(next);
      setStatus('saved');
      setSavedAt(next.updatedAt);
      void ensurePersistentStorage();
      return 'saved';
    } catch (error) {
      pendingRef.current = { ...patch, ...pendingRef.current };
      setStatus('error');
      notify('Could not save this note. Check browser storage.', 'error');
      console.error('Could not save note', error);
      return 'error';
    }
  }, [notify]);

  const handleShortcutSave = useCallback(async () => {
    if (!noteRef.current) return;
    window.clearTimeout(timerRef.current);
    const result = await flush();
    if (result === 'saved') {
      notify('Note saved.', 'success');
    } else if (result === 'empty') {
      notify('All changes are already saved.', 'info');
    }
  }, [flush, notify]);

  const handleSaveAndClose = useCallback(async () => {
    const current = noteRef.current;
    if (!current) return;
    window.clearTimeout(timerRef.current);
    // A note with no title or body is not worth keeping, even if the calendar
    // added a date tag to it. Delete it instead of saving an empty card.
    if (isContentlessNote(current)) {
      deletedRef.current = true;
      noteRef.current = null;
      pendingRef.current = {};
      await deleteNote(current.id);
      navigate(returnTo);
      return;
    }
    const result = await flush();
    if (result === 'error') return;
    navigate(focusReturnTo);
  }, [flush, navigate, returnTo, focusReturnTo]);

  const updateLocal = useCallback(
    (patch: Partial<Note>) => {
      const current = noteRef.current;
      if (!current) return;
      noteRef.current = { ...current, ...patch };
      pendingRef.current = { ...pendingRef.current, ...patch };
      recordNoteEdit(current.id);
      setStatus('saving');
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        void flush();
      }, 500);
    },
    [flush],
  );

  const clearCooked = useCallback(
    (announce = true) => {
      const current = noteRef.current;
      if (!current) return;
      delete current.cookedAt;
      // Keep an explicit patch entry so `flush` writes the removal.
      pendingRef.current = { ...pendingRef.current, cookedAt: undefined };
      updateLocal({});
      if (announce) notify('Cooked date removed.', 'success');
    },
    [notify, updateLocal],
  );

  useEffect(() => {
    return () => {
      window.clearTimeout(timerRef.current);
      if (deletedRef.current) return;
      const current = noteRef.current;
      if (!current) return;
      if (isContentlessNote(current)) {
        deletedRef.current = true;
        noteRef.current = null;
        void deleteNote(current.id);
        return;
      }
      const pending = pendingRef.current;
      if (Object.keys(pending).length === 0) return;
      // Best-effort flush when navigating away.
      void db.notes.put({ ...current, ...pending, updatedAt: Date.now() });
    };
  }, []);

  useEffect(() => {
    const handleBeforeUnload = () => {
      const current = noteRef.current;
      if (!current) return;
      if (isContentlessNote(current)) {
        void deleteNote(current.id);
        return;
      }
      const pending = pendingRef.current;
      if (Object.keys(pending).length > 0) {
        void db.notes.put({ ...current, ...pending, updatedAt: Date.now() });
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void handleShortcutSave();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleShortcutSave]);

  useEffect(() => {
    document.title = title
      ? `${title} — My Workspace`
      : 'My Workspace — Notes';
    return () => {
      document.title = 'My Workspace — Notes';
    };
  }, [title]);

  const handleBodyChange = useCallback(
    (editorState: EditorState) => {
      const body = JSON.stringify(editorState.toJSON());
      const plain = editorState.read(() => $getRoot().getTextContent()).trim();
      const nextHasBody = plain.length > 0;
      setHasBody((previous) => (previous === nextHasBody ? previous : nextHasBody));
      setDraftPlain(plain);
      const current = noteRef.current;
      if (!current) {
        updateLocal({ body, plain });
        return;
      }
      const nextTags = syncTypeTags(current.tags, body);
      if (!sameTags(nextTags, current.tags)) {
        setTags(nextTags);
        updateLocal({ body, plain, tags: nextTags });
      } else {
        updateLocal({ body, plain });
      }
    },
    [updateLocal],
  );

  const handleChecklistItemsChange = useCallback(
    (items: ChecklistItem[]) => {
      setChecklistItems(items);
      const body = serializeChecklistBody(items);
      const plain = checklistPlain(items);
      const nextHasBody = plain.length > 0;
      setHasBody((previous) => (previous === nextHasBody ? previous : nextHasBody));
      setDraftPlain(plain);
      const current = noteRef.current;
      if (!current) return;
      const nextTags = syncTypeTags(current.tags, body);
      if (!sameTags(nextTags, current.tags)) {
        setTags(nextTags);
        updateLocal({ body, plain, tags: nextTags });
      } else {
        updateLocal({ body, plain });
      }
    },
    [updateLocal],
  );

  const autoTagImages = useCallback(
    async (images: Array<{ src: string }>) => {
      const sources = images.map((image) => image.src).filter(Boolean);
      if (sources.length === 0) return;
      const targetId = noteRef.current?.id;
      const detected = await detectImageTags(sources);
      if (!mountedRef.current || detected.length === 0) return;
      const current = noteRef.current;
      if (!current || current.id !== targetId) return;
      const baseTags = syncTypeTags(current.tags, current.body);
      const merged = normalizeTags([...baseTags, ...detected]);
      const added = merged.filter((tag) => !current.tags.includes(tag));
      if (added.length === 0) return;
      setTags(merged);
      updateLocal({ tags: merged });
      notify(`Auto-tagged: ${added.join(', ')}.`, 'success');
    },
    [notify, updateLocal],
  );

  const handleTitleChange = (value: string) => {
    setTitle(value);
    updateLocal({ title: value });
  };

  const handleEditorReady = useCallback(
    (editor: LexicalEditor | null) => {
      editorRef.current = editor;
      if (
        !editor ||
        focusChecklistIndex === null ||
        focusedChecklistRef.current
      ) {
        return;
      }
      focusedChecklistRef.current = true;
      // Wait for the first paint so the list items exist before selecting one.
      window.requestAnimationFrame(() => {
        editor.update(
          () => {
            const item = $collectChecklistItems()[focusChecklistIndex];
            if (!item) return;
            item.selectStart();
          },
          { discrete: true },
        );
        editor.focus();
        window.requestAnimationFrame(() => {
          const anchor = window.getSelection()?.anchorNode;
          const element =
            anchor instanceof HTMLElement ? anchor : anchor?.parentElement;
          element?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        });
      });
    },
    [focusChecklistIndex],
  );

  const insertLinkPreviewNodes = useCallback((urls: readonly string[]): number => {
    const editor = editorRef.current;
    if (!editor || urls.length === 0) return 0;
    const existing = editor.getEditorState().read(() => {
      const found = new Set<string>();
      for (const node of $getRoot().getChildren()) {
        if ($isLinkPreviewNode(node)) found.add(node.getUrl());
      }
      return found;
    });
    const fresh = urls.filter((url) => !existing.has(url));
    if (fresh.length === 0) return 0;

    editor.update(
      () => {
        const root = $getRoot();
        for (const url of fresh) {
          root.append($createLinkPreviewNode({ url, status: 'loading' }));
        }
        // Leave a place to keep writing after the previews.
        root.append($createParagraphNode());
      },
      { discrete: true },
    );
    return fresh.length;
  }, []);

  // Pasting a single URL into a link note gives it its own preview block,
  // without turning a long pasted article into a wall of preview cards.
  const handleEditorPaste = useCallback(
    (event: ReactClipboardEvent<HTMLDivElement>) => {
      if (!tags.includes('link')) return;
      const text = event.clipboardData.getData('text/plain').trim();
      if (!/^https?:\/\/\S+$/i.test(text)) return;
      const url = normalizeUrl(text);
      if (!url) return;
      // Let Lexical insert the pasted text first, then add its design.
      window.setTimeout(() => {
        const added = insertLinkPreviewNodes([url]);
        if (added > 0) notify('Reading the link for a preview…', 'info');
      }, 0);
    },
    [insertLinkPreviewNodes, notify, tags],
  );

  const openLinkDialog = useCallback((targetUrl?: string, nodeKey?: string) => {
    const editor = editorRef.current;
    const current = noteRef.current;

    if (editor && nodeKey) {
      const preview = editor.getEditorState().read((): LinkPreview | null => {
        const node = $getNodeByKey(nodeKey);
        return $isLinkPreviewNode(node) ? node.getPreview() : null;
      });
      if (preview) {
        setLinkTarget({ url: preview.url, preview, nodeKey });
        return;
      }
    }

    const previews = current ? linkPreviewsFromBody(current.body) : [];
    const legacy = noteLinkPreviews(current);
    const url =
      targetUrl ??
      previews[0]?.url ??
      legacy[0]?.url ??
      (current ? extractLinkUrl(current) : null) ??
      '';
    const preview =
      previews.find((item) => item.url === url) ??
      legacy.find((item) => item.url === url) ??
      null;
    setLinkTarget({ url, preview, nodeKey });
  }, []);

  // The dedicated button adds previews for URLs that do not have one yet and
  // otherwise opens the first preview for editing.
  const openLinkPanel = useCallback(() => {
    const current = noteRef.current;
    const urls = current ? extractLinkUrls(current) : [];
    const added = insertLinkPreviewNodes(urls);
    if (added > 0) {
      notify(
        added > 1
          ? `Reading ${added} links for previews…`
          : 'Reading the link for a preview…',
        'info',
      );
      return;
    }

    const editor = editorRef.current;
    if (editor) {
      const first = editor.getEditorState().read(() => {
        for (const node of $getRoot().getChildren()) {
          if ($isLinkPreviewNode(node)) {
            return { key: node.getKey(), preview: node.getPreview() };
          }
        }
        return null;
      });
      if (first) {
        setLinkTarget({
          url: first.preview.url,
          preview: first.preview,
          nodeKey: first.key,
        });
        return;
      }
    }
    openLinkDialog(urls[0]);
  }, [insertLinkPreviewNodes, notify, openLinkDialog]);

  const handleEditLinkPreview = useCallback(
    (payload: { nodeKey: string; preview: LinkPreview }) => {
      setLinkTarget({
        url: payload.preview.url,
        preview: payload.preview,
        nodeKey: payload.nodeKey,
      });
    },
    [],
  );

  const handleTagsChange = (value: string[]) => {
    const next = normalizeTags(value);
    const hadMovie = tags.some(isMovieTag);
    const hasMovie = next.some(isMovieTag);
    const hadRecipe = tags.some(isRecipeTag);
    const hasRecipe = next.some(isRecipeTag);
    const hadLink = tags.includes('link');
    const hasLink = next.includes('link');
    const hadAlarm = tags.some(isAlarmTag);
    const hasAlarm = next.some(isAlarmTag);
    setTags(next);
    updateLocal({ tags: next });

    // The cooked date only makes sense while the note is a recipe.
    if (hadRecipe && !hasRecipe) clearCooked(false);

    if (!hadRecipe && hasRecipe) {
      const editor = editorRef.current;
      const current = noteRef.current;
      if (editor && current && isBlankNoteBody(current.body)) {
        editor.update(
          () => {
            $getRoot().clear();
            $appendRecipeTemplate();
          },
          { discrete: true },
        );
        if (!title.trim()) handleTitleChange('New recipe');
        notify(
          'Recipe template added. Fill in the servings, photo, ingredients and steps.',
          'success',
        );
      }
    }

    if (!hadMovie && hasMovie) {
      if (isMovieLookupEnabled()) {
        setMovieOpen(true);
      } else {
        notify(
          'Movie lookup is unavailable in this static build. The tag was added without details.',
          'info',
        );
      }
    }

    if (!hadLink && hasLink) {
      const current = noteRef.current;
      const urls = current ? extractLinkUrls(current) : [];
      if (urls.length === 0) {
        // No URL to read yet: let the user add one in the panel.
        openLinkDialog();
      } else {
        // The link design lives in the note itself, like the recipe template.
        const added = insertLinkPreviewNodes(urls);
        if (added > 0) {
          notify(
            added > 1
              ? `Reading ${added} links for previews…`
              : 'Reading the link for a preview…',
            'info',
          );
        }
      }
    }

    if (!hadAlarm && hasAlarm) {
      notify(alarmTagHint(next) ?? 'Alarm added.', 'info');
    }
  };

  const commitTagDraft = () => {
    const draft = tagDraft.trim();
    if (!draft) return;
    handleTagsChange([...tags, draft]);
    setTagDraft('');
  };

  const handleDateAdd = useCallback(
    (tag: string) => {
      const next = normalizeTags(
        editingDateTag
          ? tags.map((item) => (item === editingDateTag ? tag : item))
          : [...tags, tag],
      );
      setTags(next);
      updateLocal({ tags: next });
      notify(
        editingDateTag
          ? 'Date updated.'
          : 'Date added. It will show up in the calendar.',
        'success',
      );
      setEditingDateTag(null);
    },
    [editingDateTag, notify, tags, updateLocal],
  );

  const handleMovieInsert = useCallback(
    async (payload: MoviePayload) => {
      const editor = editorRef.current;
      if (!editor) throw new Error('The editor is not ready yet. Try again.');
      editor.update(() => {
        $getRoot().splice(0, 0, buildMovieNodes(payload));
      });
      notify(
        payload.details.poster && !payload.posterDataUrl
          ? 'Movie info added. The poster could not be embedded, so it was skipped.'
          : 'Movie info added to the note.',
        payload.details.poster && !payload.posterDataUrl ? 'info' : 'success',
      );
    },
    [notify],
  );

  const handleLinkSave = useCallback(
    async (preview: LinkPreview) => {
      const editor = editorRef.current;
      if (!editor) return;
      const nodeKey = linkTarget?.nodeKey;
      const previousUrl = linkTarget?.url;
      editor.update(
        () => {
          let target = nodeKey ? $getNodeByKey(nodeKey) : null;
          if (!$isLinkPreviewNode(target)) {
            // Saved from an older target without a node key: update the block
            // that still points at the same URL instead of adding a second one.
            const wanted = new Set(
              [preview.url, previousUrl].filter(Boolean),
            );
            for (const child of $getRoot().getChildren()) {
              if ($isLinkPreviewNode(child) && wanted.has(child.getUrl())) {
                target = child;
                break;
              }
            }
          }
          if ($isLinkPreviewNode(target)) {
            target.setPreview(preview);
            return;
          }
          const root = $getRoot();
          root.append(
            $createLinkPreviewNode({
              ...preview,
              // Without a title the page was never read, so let the loader
              // fill it in (and fall back to a screenshot).
              status: preview.title.trim() ? 'ready' : 'loading',
            }),
          );
          root.append($createParagraphNode());
        },
        { discrete: true },
      );
      // A note that had no title can take the page title now, like the
      // preview panel used to do.
      const current = noteRef.current;
      if (current && !current.title.trim() && preview.title.trim()) {
        handleTitleChange(preview.title);
      }
      notify('Link preview saved.', 'success');
    },
    [linkTarget, notify],
  );

  const togglePinned = () => {
    const next = !pinned;
    setPinned(next);
    updateLocal({ pinned: next });
    // Pinning moves the note to the top of its group on the board; unpinning
    // puts it at the top of the unpinned section.
    void topOrderForGroup(next).then((order) => {
      if (noteRef.current) updateLocal({ order });
    });
  };

  const toggleDone = () => {
    // Recipes are reusable. Recording "cooked" keeps the note on the board and
    // sorts it to the end for the rest of the day.
    if (tags.some(isRecipeTag)) {
      if (tags.some(isDoneTag)) handleTagsChange(setDoneTag(tags, false));
      updateLocal({ cookedAt: Date.now(), updatedAt: Date.now() });
      notify(
        'Marked as cooked for today. It moved to the end of the board.',
        'success',
      );
      return;
    }

    const wasDone = tags.some(isDoneTag);
    const movie = tags.some(isMovieTag);
    handleTagsChange(setDoneTag(tags, !wasDone));
    notify(
      wasDone
        ? 'Restored to the board.'
        : movie
          ? 'Marked as seen. It will be hidden from the board.'
          : 'Marked as done. It will be hidden from the board.',
      'success',
    );
  };

  const handleBack = async () => {
    const current = noteRef.current;
    if (current && isContentlessNote(current)) {
      window.clearTimeout(timerRef.current);
      deletedRef.current = true;
      noteRef.current = null;
      pendingRef.current = {};
      await deleteNote(current.id);
      navigate(returnTo);
      return;
    }
    await flush();
    navigate(focusReturnTo);
  };

  const handleDelete = async () => {
    if (!note) return;
    deletedRef.current = true;
    window.clearTimeout(timerRef.current);
    pendingRef.current = {};
    noteRef.current = null;
    await deleteNote(note.id);
    navigate(returnTo, { replace: true });
  };

  const initialConfig = useMemo(
    () => ({
      namespace: 'note-editor',
      nodes: NOTE_NODES,
      theme: lexicalTheme,
      editorState: note?.body || undefined,
      onError: (error: Error) => {
        console.error('Lexical error', error);
      },
    }),
    // The composer is keyed by note id; only the initial body matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [note?.id],
  );

  const statusLabel =
    status === 'saving'
      ? 'Saving…'
      : status === 'error'
        ? 'Save failed'
        : 'Saved locally';

  const isDone = tags.some(isDoneTag);
  const isRecipe = tags.some(isRecipeTag);
  const customChecklistProgress = useMemo(
    () => ({
      total: checklistItems.length,
      checked: checklistItems.filter((item) => item.checked).length,
    }),
    [checklistItems],
  );
  const checklistProgress = checklistMode
    ? customChecklistProgress
    : lexicalChecklistProgress;
  // A note that was just created is still being written. Hide the plain Mark as
  // done and Delete actions while creating; they appear once the note has been
  // saved and reopened. Recipe and movie actions are specialised, so they stay.
  const isCreating = Boolean(createdNoteId && createdNoteId === id);
  const hasSpecialStatus = isRecipe || isDone || tags.some(isMovieTag);
  const showStatusAction = !isCreating || hasSpecialStatus;
  const cookedToday = Boolean(note && isCookedToday(note, now));
  const doneActionLabel = isRecipe
    ? cookedToday
      ? 'Mark as cooked again'
      : 'Mark as cooked'
    : isDone
      ? 'Restore to board'
      : tags.some(isMovieTag)
        ? 'Mark as seen'
        : 'Mark as done';

  return (
    <Box sx={{ minHeight: '100dvh' }}>
      <AppBar
        position="sticky"
        elevation={0}
        sx={{
          bgcolor: alpha(theme.palette.background.default, 0.94),
          backdropFilter: 'blur(16px)',
          borderBottom: `1px solid ${theme.palette.divider}`,
          color: 'text.primary',
        }}
      >
        <Toolbar sx={{ minHeight: 64, gap: { xs: 0.5, sm: 1 }, px: { xs: 1, sm: 2 } }}>
          <Tooltip title={`Back to ${returnLabel} (saves automatically)`}>
            <IconButton
              aria-label={`Back to ${returnLabel}`}
              onClick={() => void handleBack()}
            >
              <ArrowBackRoundedIcon />
            </IconButton>
          </Tooltip>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: 'block', lineHeight: 1.1 }}
            >
              {isCreating
                ? checklistMode
                  ? 'New checklist'
                  : 'New note'
                : checklistMode
                  ? 'Checklist'
                  : 'Note'}
            </Typography>
            <Typography
              variant="body2"
              sx={{ fontWeight: 500, lineHeight: 1.2 }}
              noWrap
            >
              {title ||
                (checklistMode ? 'Untitled checklist' : 'Untitled note')}
            </Typography>
          </Box>

          <Tooltip
            title={
              savedAt
                ? `Last saved ${new Date(savedAt).toLocaleTimeString()}`
                : 'Changes save automatically'
            }
          >
            <Stack
              direction="row"
              alignItems="center"
              spacing={0.6}
              sx={{
                display: { xs: 'none', sm: 'flex' },
                color: status === 'error' ? 'error.main' : 'text.secondary',
              }}
            >
              {status === 'saving' ? (
                <CircularProgress size={13} color="inherit" />
              ) : status === 'error' ? (
                <ErrorOutlineRoundedIcon sx={{ fontSize: 17 }} />
              ) : (
                <CloudDoneOutlinedIcon sx={{ fontSize: 18, color: 'success.main' }} />
              )}
              <Typography
                variant="caption"
                sx={{ display: { xs: 'none', sm: 'block' }, whiteSpace: 'nowrap' }}
              >
                {statusLabel}
              </Typography>
            </Stack>
          </Tooltip>

          <Tooltip title={`Save and return to ${returnLabel}`}>
            <Button
              variant="contained"
              size="small"
              aria-label={`Save note and return to ${returnLabel}`}
              onClick={() => void handleSaveAndClose()}
              disabled={!note}
              startIcon={<SaveRoundedIcon sx={{ fontSize: 18 }} />}
              sx={{
                flex: '0 0 auto',
                minWidth: { xs: 52, sm: 0 },
                minHeight: 40,
                px: { xs: 1.25, sm: 1.75 },
                ml: 0.25,
                whiteSpace: 'nowrap',
                '& .MuiButton-startIcon': {
                  display: { xs: 'none', sm: 'inline-flex' },
                  mr: 0.75,
                },
              }}
            >
              Save
            </Button>
          </Tooltip>

          <Tooltip title={pinned ? 'Unpin note' : 'Pin note'}>
            <IconButton
              aria-label={pinned ? 'Unpin note' : 'Pin note'}
              onClick={togglePinned}
              sx={{ color: pinned ? 'primary.main' : 'text.secondary' }}
            >
              <PushPinOutlinedIcon
                sx={{ transform: pinned ? 'rotate(0deg)' : 'rotate(35deg)' }}
              />
            </IconButton>
          </Tooltip>
          {showStatusAction ? (
            <Tooltip title={doneActionLabel}>
              <IconButton
                aria-label={doneActionLabel}
                aria-pressed={isRecipe ? undefined : isDone}
                onClick={toggleDone}
                sx={{
                  color: isRecipe
                    ? cookedToday
                      ? 'warning.main'
                      : 'text.secondary'
                    : isDone
                      ? 'success.main'
                      : 'text.secondary',
                }}
              >
                {isRecipe ? (
                  <RestaurantRoundedIcon />
                ) : isDone ? (
                  <RestoreRoundedIcon />
                ) : tags.some(isMovieTag) ? (
                  <VisibilityOutlinedIcon />
                ) : (
                  <TaskAltRoundedIcon />
                )}
              </IconButton>
            </Tooltip>
          ) : null}
          {!isCreating ? (
            <Tooltip title="Delete note">
              <IconButton
                aria-label="Delete note"
                onClick={() => setDeleteOpen(true)}
                sx={{ color: 'text.secondary' }}
              >
                <DeleteOutlineRoundedIcon />
              </IconButton>
            </Tooltip>
          ) : null}
        </Toolbar>
      </AppBar>

      <Container
        maxWidth={checklistMode ? 'lg' : 'md'}
        sx={{
          pt: { xs: 3, md: 4 },
          // On phones the formatting toolbar is fixed to the bottom edge, so
          // leave room for its measured height below the content. The custom
          // checklist surface has no toolbar and keeps a normal bottom margin.
          pb: checklistMode
            ? { xs: 4, sm: 6 }
            : {
                xs: 'calc(var(--editor-toolbar-height, 120px) + 24px + var(--editor-keyboard-inset, 0px))',
                sm: 6,
                md: 10,
              },
        }}
      >
        {note === undefined ? (
          <Box>
            <Skeleton variant="text" width="55%" height={64} />
            <Skeleton variant="rounded" height={26} width="35%" sx={{ mt: 1 }} />
            <Skeleton
              variant="rounded"
              height={420}
              sx={{ mt: 3, borderRadius: '24px' }}
            />
          </Box>
        ) : note === null ? (
          <Stack alignItems="center" spacing={2} sx={{ py: 12 }}>
            <Typography variant="h5">
              Note not found
            </Typography>
            <Typography color="text.secondary">
              It may have been deleted from this browser.
            </Typography>
            <Button variant="contained" onClick={() => navigate(returnTo)}>
              Back to {returnLabel}
            </Button>
          </Stack>
        ) : (
          <>
            <TextField
              value={title}
              onChange={(event) => handleTitleChange(event.target.value)}
              placeholder={
                checklistMode ? 'Untitled checklist' : 'Untitled note'
              }
              variant="standard"
              fullWidth
              autoFocus={!title && !checklistMode}
              slotProps={{
                htmlInput: {
                  'aria-label': checklistMode
                    ? 'Checklist title'
                    : 'Note title',
                },
              }}
              InputProps={{ disableUnderline: true }}
              sx={{
                '& .MuiInputBase-input': {
                  fontSize: { xs: 32, sm: 38, md: 42 },
                  fontWeight: 500,
                  letterSpacing: '-0.01em',
                  lineHeight: 1.2,
                  color: 'text.primary',
                  p: 0,
                },
                '& .MuiInputBase-input::placeholder': {
                  color: alpha(theme.palette.text.primary, 0.38),
                  opacity: 1,
                },
              }}
            />

            <Stack
              direction="row"
              spacing={1}
              alignItems="flex-start"
              sx={{ mt: 2, maxWidth: 720, flexWrap: 'wrap', rowGap: 1 }}
            >
              <Autocomplete
                multiple
                freeSolo
                options={allTags}
                value={tags}
                inputValue={tagDraft}
                onInputChange={(_, value) => setTagDraft(value)}
                // Mobile keyboards often dismiss by blurring the field instead
                // of sending Enter. Commit the typed tag then, otherwise the
                // text is left in the box and never becomes a tag.
                onBlur={commitTagDraft}
                onKeyDown={(event) => {
                  // Commit on Enter too, so tags can be added one after
                  // another without leaving the field. This also covers
                  // mobile keyboards whose Enter key MUI skips.
                  if (
                    (event.key !== 'Enter' && event.keyCode !== 13) ||
                    event.nativeEvent.isComposing ||
                    (event.target as HTMLElement).tagName !== 'INPUT'
                  ) {
                    return;
                  }
                  if (!tagDraft.trim()) return;
                  // A suggestion picked with the keyboard is MUI's job.
                  const activeId = (
                    event.target as HTMLInputElement
                  ).getAttribute('aria-activedescendant');
                  const activeOption = activeId
                    ? document.getElementById(activeId)
                    : null;
                  if (activeOption?.classList.contains('Mui-focusVisible')) {
                    return;
                  }
                  event.defaultMuiPrevented = true;
                  event.preventDefault();
                  commitTagDraft();
                }}
                onChange={(_, value) =>
                  handleTagsChange(
                    value.filter(
                      (item): item is string => typeof item === 'string',
                    ),
                  )
                }
                renderTags={(value, getTagProps) =>
                  value.map((tag, index) => {
                    const { key, onDelete } = getTagProps({ index });
                    return (
                      <TagChip
                        key={key}
                        tag={tag}
                        title={isDateTag(tag) ? 'Click to edit this date or period' : undefined}
                        onDelete={onDelete}
                        onClick={
                          isDateTag(tag)
                            ? (event) => {
                                event.stopPropagation();
                                setEditingDateTag(tag);
                                setDateOpen(true);
                              }
                            : undefined
                        }
                      />
                    );
                  })
                }
                renderInput={(params) => (
                  <TextField
                    {...params}
                    variant="outlined"
                    size="small"
                    placeholder={
                      tags.length ? 'Add another tag…' : 'Add tags…'
                    }
                    slotProps={{
                      htmlInput: {
                        ...params.inputProps,
                        'aria-label': 'Tags',
                        enterKeyHint: 'done',
                      },
                    }}
                  />
                )}
                sx={{
                  flex: 1,
                  // On phones the tag field gets its own row so the Date and
                  // Preview buttons keep their labels instead of being clipped.
                  flexBasis: { xs: '100%', sm: 0 },
                  minWidth: 0,
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '8px',
                    bgcolor: 'transparent',
                    py: 0.35,
                  },
                  '& .MuiAutocomplete-input': { fontSize: 14 },
                }}
              />
              <Button
                variant="outlined"
                aria-label="Add date"
                onClick={() => {
                  setEditingDateTag(null);
                  setDateOpen(true);
                }}
                startIcon={<EventOutlinedIcon />}
                sx={{
                  flex: '0 0 auto',
                  minHeight: 40,
                  borderRadius: 999,
                  px: { xs: 1.25, sm: 1.75 },
                  whiteSpace: 'nowrap',
                  '& .MuiButton-startIcon': { mr: { xs: 0, sm: 0.75 } },
                }}
              >
                <Box
                  component="span"
                  sx={{ display: { xs: 'none', sm: 'inline' } }}
                >
                  Add date
                </Box>
                <Box
                  component="span"
                  sx={{ display: { xs: 'inline', sm: 'none' } }}
                >
                  Date
                </Box>
              </Button>
              {learning && !isDone && draftSuggestions.length > 0 ? (
                <NoteSuggestionsPanel
                  suggestions={draftSuggestions}
                  onAddTag={(tag) => handleTagsChange([...tags, tag])}
                />
              ) : null}
              {tags.includes('link') ? (
                <Button
                  variant="outlined"
                  aria-label="Link preview"
                  onClick={openLinkPanel}
                  startIcon={<LinkRoundedIcon />}
                  sx={{
                    flex: '0 0 auto',
                    alignSelf: 'center',
                    minHeight: 40,
                    borderRadius: 999,
                    px: { xs: 1.25, sm: 1.75 },
                    whiteSpace: 'nowrap',
                    '& .MuiButton-startIcon': { mr: { xs: 0, sm: 0.75 } },
                  }}
                >
                  <Box
                    component="span"
                    sx={{ display: { xs: 'none', sm: 'inline' } }}
                  >
                    Link preview
                  </Box>
                  <Box
                    component="span"
                    sx={{ display: { xs: 'inline', sm: 'none' } }}
                  >
                    Preview
                  </Box>
                </Button>
              ) : null}
            </Stack>

            <Paper
              elevation={0}
              sx={{
                mt: 3,
                p: checklistMode
                  ? { xs: 1.25, sm: 2, md: 2.5 }
                  : { xs: 1.5, md: 2.5 },
                borderRadius: '24px',
                border: `1px solid ${theme.palette.outlineVariant}`,
                bgcolor: 'background.paper',
              }}
            >
              {checklistMode ? (
                <ChecklistEditor
                  items={checklistItems}
                  onChange={handleChecklistItemsChange}
                  autoFocus={checklistItems.length === 0}
                  focusIndex={focusChecklistIndex}
                />
              ) : (
                <LexicalComposer key={note.id} initialConfig={initialConfig}>
                  <EditorRefPlugin onReady={handleEditorReady} />
                  <LinkPreviewLoaderPlugin />
                  <LinkPreviewEditPlugin onEdit={handleEditLinkPreview} />
                  <EditorToolbar
                    onNotify={notify}
                    onImagesInserted={autoTagImages}
                  />
                  <Box
                    className={`editor-shell${isRecipe ? ' is-recipe' : ''}`}
                    onPaste={handleEditorPaste}
                    onClick={(event) => {
                      const target = event.target;
                      // Opening a preview is real usage of this link note, just
                      // like opening it from the board card.
                      if (
                        note?.id &&
                        target instanceof HTMLElement &&
                        target.closest('.note-link-preview a')
                      ) {
                        recordLinkClick(note.id);
                      }
                    }}
                    sx={{
                      '--note-accent': theme.palette.primary.main,
                      '--note-check-border': theme.palette.outline,
                    }}
                  >
                    <RichTextPlugin
                      contentEditable={
                        <ContentEditable
                          className="note-content editor-content"
                          aria-label="Note body"
                        />
                      }
                      placeholder={
                        <div className="editor-placeholder">Start writing…</div>
                      }
                      ErrorBoundary={LexicalErrorBoundary}
                    />
                    <OnChangePlugin
                      onChange={handleBodyChange}
                      ignoreSelectionChange
                    />
                    <HistoryPlugin />
                    <ListPlugin />
                    <ChecklistBehaviorPlugin
                      onProgress={setLexicalChecklistProgress}
                    />
                    <CheckListPlugin />
                    <LinkPlugin validateUrl={isValidUrl} />
                    <AutoLinkPlugin matchers={AUTO_LINK_MATCHERS} />
                    <CodeHighlightPlugin />
                    <MarkdownShortcutPlugin transformers={TRANSFORMERS} />
                    <TabIndentationPlugin />
                    <ImagesPlugin
                      onError={(message) => notify(message, 'error')}
                      onImagesInserted={autoTagImages}
                    />
                  </Box>
                </LexicalComposer>
              )}

              {!isDone &&
              checklistProgress.total > 0 &&
              checklistProgress.checked === checklistProgress.total ? (
                <Alert
                  severity="success"
                  variant="outlined"
                  sx={{ mt: 2, borderRadius: '12px' }}
                  action={
                    showStatusAction ? (
                      <Button
                        color="inherit"
                        size="small"
                        onClick={toggleDone}
                        startIcon={
                          isRecipe ? (
                            <RestaurantRoundedIcon sx={{ fontSize: 18 }} />
                          ) : (
                            <TaskAltRoundedIcon sx={{ fontSize: 18 }} />
                          )
                        }
                      >
                        {isRecipe ? 'Mark as cooked' : 'Mark as done'}
                      </Button>
                    ) : undefined
                  }
                >
                  All checklist items are checked.
                </Alert>
              ) : null}
            </Paper>

            <Stack
              direction="row"
              alignItems="center"
              flexWrap="wrap"
              justifyContent="space-between"
              spacing={0.75}
              sx={{ mt: 2, px: 0.5, color: 'text.secondary' }}
            >
              <Stack
                direction="row"
                spacing={1}
                alignItems="center"
                useFlexGap
                flexWrap="wrap"
              >
                <Typography variant="caption">
                  Created {formatDate(note.createdAt)} ·{' '}
                  {!title.trim() && !hasBody && tags.length === 0
                    ? 'Empty note'
                    : `${tags.length} ${tags.length === 1 ? 'tag' : 'tags'}`}
                </Typography>
                {isRecipe && cookedToday && note.cookedAt ? (
                  <Tooltip title="Remove the cooked mark">
                    <Chip
                      size="small"
                      icon={<RestaurantRoundedIcon sx={{ fontSize: 14 }} />}
                      label={`Cooked ${formatDate(note.cookedAt)}`}
                      onDelete={() => clearCooked()}
                      sx={{
                        color: 'warning.main',
                        bgcolor: alpha(theme.palette.warning.main, 0.14),
                        fontWeight: 500,
                        '& .MuiChip-icon': { color: 'warning.main' },
                        '& .MuiChip-deleteIcon': {
                          color: 'warning.main',
                          opacity: 0.7,
                          '&:hover': { color: 'warning.main', opacity: 1 },
                        },
                      }}
                    />
                  </Tooltip>
                ) : null}
              </Stack>
              <InfoHint label="About saving and backups">
                Changes are autosaved in this browser. Back up your notes from
                Settings.
              </InfoHint>
            </Stack>
          </>
        )}
      </Container>

      <Snackbar
        open={toast.open}
        autoHideDuration={4500}
        onClose={() => setToast((current) => ({ ...current, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{
          mb: checklistMode
            ? 0
            : {
                xs: 'calc(var(--editor-toolbar-height, 120px) + var(--editor-keyboard-inset, 0px) + 12px)',
                sm: 0,
              },
        }}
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

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete this note?"
        message="The note and its images will be removed from this browser. This cannot be undone."
        confirmLabel="Delete note"
        destructive
        onConfirm={() => void handleDelete()}
      />

      <MovieLookupDialog
        open={movieOpen}
        initialTitle={title}
        onClose={() => setMovieOpen(false)}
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
        open={dateOpen}
        initialTag={editingDateTag}
        onClose={() => {
          setDateOpen(false);
          setEditingDateTag(null);
        }}
        onAdd={handleDateAdd}
        existingTags={tags}
      />
    </Box>
  );
}
