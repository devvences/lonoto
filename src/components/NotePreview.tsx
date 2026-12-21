import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { Box, IconButton, Tooltip, Typography, alpha, useTheme } from '@mui/material';
import OpenInFullRoundedIcon from '@mui/icons-material/OpenInFullRounded';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { $getNearestNodeFromDOMNode, $getRoot } from 'lexical';
import { $isListItemNode } from '@lexical/list';
import { NOTE_NODES } from '../editor/nodes';
import { lexicalTheme } from '../editor/lexical-theme';
import CodeHighlightPlugin from '../editor/plugins/CodeHighlightPlugin';
import NoteLightbox, { type LightboxMedia } from './NoteLightbox';
import ImageAnnotatorDialog from './ImageAnnotatorDialog';
import ChecklistTools from './ChecklistTools';
import { $toggleChecklistItem } from '../lib/checklist';
import { replaceImageSource } from '../lib/image';

function isValidBody(body: string): boolean {
  if (!body) return false;
  try {
    const parsed = JSON.parse(body) as { root?: { children?: unknown } };
    return Boolean(parsed?.root && Array.isArray(parsed.root.children));
  } catch {
    return false;
  }
}

class PreviewErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) return this.props.fallback;
    return this.props.children;
  }
}

interface PreviewInteractionsProps {
  onChange: (body: string, plain: string) => void;
}

/**
 * Read-only editors block Lexical's built-in checklist toggling, so the board
 * preview handles checkbox clicks itself and reports the new body upwards.
 */
function PreviewInteractions({ onChange }: PreviewInteractionsProps) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || target.tagName !== 'LI') {
        return;
      }
      const parent = target.parentElement;
      if (!parent || !parent.classList.contains('editor-checklist')) {
        return;
      }
      // Leave nested lists alone; their first child is another list.
      const firstChild = target.firstChild;
      if (
        firstChild instanceof HTMLElement &&
        (firstChild.tagName === 'UL' || firstChild.tagName === 'OL')
      ) {
        return;
      }

      const rect = target.getBoundingClientRect();
      const before = window.getComputedStyle(target, '::before');
      const boxWidth = Number.parseFloat(before.width) || 0;
      const boxLeft = Number.parseFloat(before.left) || 0;
      const pointerType = (event as PointerEvent).pointerType;
      const pad = pointerType === 'touch' ? 24 : 6;
      const x = event.clientX;
      const start = rect.left + boxLeft - pad;
      const end = rect.left + boxLeft + boxWidth + pad;
      if (x < start || x > end) return;

      event.preventDefault();
      event.stopPropagation();
      editor.update(
        () => {
          const node = $getNearestNodeFromDOMNode(target);
          if ($isListItemNode(node)) $toggleChecklistItem(node);
        },
        {
          discrete: true,
          onUpdate: () => {
            const state = editor.getEditorState();
            const body = JSON.stringify(state.toJSON());
            const plain = state.read(() => $getRoot().getTextContent()).trim();
            onChange(body, plain);
          },
        },
      );
    };

    return editor.registerRootListener((rootElement, previousRootElement) => {
      if (previousRootElement) {
        previousRootElement.removeEventListener('click', handleClick);
      }
      if (rootElement) {
        rootElement.addEventListener('click', handleClick);
      }
    });
  }, [editor, onChange]);

  return null;
}

interface PreviewStateSyncProps {
  body: string;
  valid: boolean;
}

/**
 * The read-only composer is initialized once. When a note is changed outside
 * the preview (for example a tag adds a template), apply the new body so the
 * card does not keep showing stale content.
 */
function PreviewStateSync({ body, valid }: PreviewStateSyncProps) {
  const [editor] = useLexicalComposerContext();
  const lastBody = useRef(body);

  useEffect(() => {
    if (!valid || body === lastBody.current) return;
    lastBody.current = body;
    if (JSON.stringify(editor.getEditorState().toJSON()) === body) return;
    try {
      editor.setEditorState(editor.parseEditorState(body));
    } catch (error) {
      console.error('Could not update the note preview', error);
    }
  }, [body, editor, valid]);

  return null;
}

interface NotePreviewProps {
  body: string;
  plain: string;
  recipe?: boolean;
  onChange?: (body: string, plain: string) => void;
  onLinkOpen?: () => void;
  onMarkDone?: () => void;
  done?: boolean;
  doneLabel?: string;
}

interface CodeOverlay {
  key: number;
  el: HTMLElement;
  top: number;
  left: number;
}

interface ToolsBox {
  top: number;
  left: number;
  width: number;
  visible: boolean;
}

export default function NotePreview({
  body,
  plain,
  recipe = false,
  onChange,
  onLinkOpen,
  onMarkDone,
  done = false,
  doneLabel,
}: NotePreviewProps) {
  const theme = useTheme();
  const valid = useMemo(() => isValidBody(body), [body]);
  const [showChecked, setShowChecked] = useState(false);
  const checkedCollapsed = !showChecked;
  const [media, setMedia] = useState<LightboxMedia | null>(null);
  const [annotating, setAnnotating] = useState<{
    src: string;
    alt: string;
    occurrence: number;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [codeOverlays, setCodeOverlays] = useState<CodeOverlay[]>([]);
  const codeKeys = useRef(new WeakMap<HTMLElement, number>());
  const nextCodeKey = useRef(0);
  const toolsRef = useRef<HTMLDivElement | null>(null);
  const toolsPadRef = useRef<HTMLElement | null>(null);
  const [toolsBox, setToolsBox] = useState<ToolsBox | null>(null);

  const openCode = (code: HTMLElement) => {
    setMedia({
      type: 'code',
      html: code.innerHTML,
      text: code.textContent ?? '',
      language: code.getAttribute('data-language') ?? undefined,
    });
  };

  // The code blocks are rendered by Lexical, so the expand buttons are laid
  // over them from the outside instead of being injected into the editor DOM.
  const measureCode = useCallback(() => {
    const root = containerRef.current;
    if (!root) return;
    const rootRect = root.getBoundingClientRect();
    const found: CodeOverlay[] = [];
    root.querySelectorAll<HTMLElement>('.editor-code').forEach((el) => {
      let key = codeKeys.current.get(el);
      if (key === undefined) {
        key = nextCodeKey.current;
        nextCodeKey.current += 1;
        codeKeys.current.set(el, key);
      }
      const rect = el.getBoundingClientRect();
      found.push({
        key,
        el,
        top: Math.round((rect.top - rootRect.top + 6) * 2) / 2,
        left: Math.round((rect.right - rootRect.left - 30) * 2) / 2,
      });
    });
    setCodeOverlays((previous) => {
      const unchanged =
        previous.length === found.length &&
        previous.every(
          (item, index) =>
            item.el === found[index].el &&
            item.top === found[index].top &&
            item.left === found[index].left,
        );
      return unchanged ? previous : found;
    });

    // The inline checklist tools render right below the last checklist.
    // Lexical owns the contenteditable, so the row is placed just outside it
    // and the list reserves matching padding for the row.
    const content = root.querySelector<HTMLElement>('.note-preview-content');
    const lists = content?.querySelectorAll<HTMLElement>(
      ':scope > .editor-checklist',
    );
    const list = lists && lists.length > 0 ? lists[lists.length - 1] : null;

    const tools = toolsRef.current;
    if (!content || !tools) {
      setToolsBox(null);
      return;
    }
    // No checklist means no add row: the editor is where the first checklist
    // is introduced.
    if (!list) {
      if (toolsPadRef.current) {
        toolsPadRef.current.style.removeProperty('padding-bottom');
        toolsPadRef.current = null;
      }
      setToolsBox(null);
      return;
    }

    const inner = tools.firstElementChild;
    const hasTools = inner instanceof HTMLElement && inner.offsetHeight > 0;
    const rowHeight = Math.ceil(tools.getBoundingClientRect().height);
    const padding = hasTools ? `${rowHeight + 4}px` : '';

    if (toolsPadRef.current && toolsPadRef.current !== list) {
      toolsPadRef.current.style.removeProperty('padding-bottom');
    }
    toolsPadRef.current = list;
    if (list.style.paddingBottom !== padding) {
      list.style.paddingBottom = padding;
    }

    const items = Array.from(
      list.querySelectorAll<HTMLElement>(':scope > .editor-li'),
    ).filter((item) => item.getClientRects().length > 0);
    const lastItem = items.length > 0 ? items[items.length - 1] : null;
    const listRect = list.getBoundingClientRect();
    const baseBottom = lastItem
      ? lastItem.getBoundingClientRect().bottom
      : listRect.top;

    const next: ToolsBox = {
      top: Math.round((baseBottom - rootRect.top) * 2) / 2,
      left: Math.round((listRect.left - rootRect.left) * 2) / 2,
      width: Math.round(listRect.width * 2) / 2,
      visible: hasTools,
    };
    setToolsBox((previous) =>
      previous &&
      previous.top === next.top &&
      previous.left === next.left &&
      previous.width === next.width &&
      previous.visible === next.visible
        ? previous
        : next,
    );
  }, []);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        measureCode();
      });
    };

    const mutations = new MutationObserver(schedule);
    mutations.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    const resize = new ResizeObserver(schedule);
    resize.observe(root);
    if (toolsRef.current) resize.observe(toolsRef.current);

    const images = Array.from(root.querySelectorAll('img'));
    images.forEach((image) => image.addEventListener('load', schedule));
    window.addEventListener('resize', schedule);
    document.fonts?.ready.then(schedule).catch(() => {});

    schedule();

    return () => {
      mutations.disconnect();
      resize.disconnect();
      images.forEach((image) => image.removeEventListener('load', schedule));
      window.removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [measureCode, valid, showChecked]);

  const handlePreviewClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    // Opening a link inside the note is real usage of this note. Open it in a
    // new tab (keeping the board alive) so the on-device learning write can
    // finish instead of being lost to the navigation.
    const anchor = target.closest<HTMLAnchorElement>('a[href]');
    if (anchor) {
      const href = anchor.getAttribute('href') ?? '';
      if (/^(https?:|mailto:|tel:)/i.test(href)) {
        event.preventDefault();
        event.stopPropagation();
        onLinkOpen?.();
        window.open(anchor.href, '_blank', 'noopener,noreferrer');
      }
      return;
    }

    const imageWrap = target.closest('.editor-image-wrap');
    if (imageWrap) {
      event.preventDefault();
      event.stopPropagation();
      const image = imageWrap.querySelector('img.editor-image');
      if (image instanceof HTMLImageElement) {
        const root = containerRef.current;
        const siblings = root
          ? Array.from(
              root.querySelectorAll<HTMLImageElement>('img.editor-image'),
            )
          : [image];
        const images = siblings.map((item, index) => ({
          src: item.src,
          alt: item.alt,
          occurrence: siblings
            .slice(0, index)
            .filter((candidate) => candidate.src === item.src).length,
        }));
        const index = Math.max(0, siblings.indexOf(image));
        setMedia(
          images.length > 0
            ? { type: 'image', images, index }
            : {
                type: 'image',
                images: [{ src: image.src, alt: image.alt, occurrence: 0 }],
                index: 0,
              },
        );
      }
    }
  };

  const initialConfig = useMemo(
    () => ({
      namespace: 'note-preview',
      editable: false,
      nodes: NOTE_NODES,
      theme: lexicalTheme,
      editorState: valid ? body : undefined,
      onError: (error: Error) => {
        // A malformed note should never take the whole board down.
        console.error('Could not render note preview', error);
      },
    }),
    [body, valid],
  );

  const fallbackText = plain.replace(/\s+/g, ' ').trim();
  // Notes with no content (for example a title and a date tag only) should
  // stay compact rather than showing a "no preview" placeholder line.
  const fallback = fallbackText ? (
    <Typography
      variant="body2"
      color="text.secondary"
      className="note-preview-fallback"
      sx={{ whiteSpace: 'pre-wrap' }}
    >
      {`${fallbackText.slice(0, 360).trimEnd()}${
        fallbackText.length > 360 ? '…' : ''
      }`}
    </Typography>
  ) : null;

  if (!valid) return fallback;

  return (
    <Box
      ref={containerRef}
      className={`note-preview${recipe ? ' is-recipe' : ''}${
        checkedCollapsed ? ' is-checklist-collapsed' : ''
      }`}
      onClick={handlePreviewClick}
      sx={{
        position: 'relative',
        '--note-accent': theme.palette.primary.main,
        '--note-check-border': theme.palette.outline,
      }}
    >
      <PreviewErrorBoundary fallback={fallback}>
        <LexicalComposer initialConfig={initialConfig}>
          <PreviewStateSync body={body} valid={valid} />
          <RichTextPlugin
            contentEditable={
              <ContentEditable
                className="note-content note-preview-content"
                aria-label="Note content"
              />
            }
            placeholder={null}
            ErrorBoundary={LexicalErrorBoundary}
          />
          <CodeHighlightPlugin />
          {onChange ? (
            <>
              <PreviewInteractions onChange={onChange} />
              <Box
                ref={toolsRef}
                className="note-preview-tools"
                sx={{
                  position: 'absolute',
                  top: toolsBox?.top ?? 0,
                  left: toolsBox?.left ?? 0,
                  width: toolsBox?.width ?? '100%',
                  pt: 0.75,
                  visibility: toolsBox?.visible ? 'visible' : 'hidden',
                  pointerEvents: toolsBox?.visible ? 'auto' : 'none',
                }}
              >
                <ChecklistTools
                  onChange={onChange}
                  onMarkDone={onMarkDone}
                  done={done}
                  doneLabel={doneLabel}
                  checkedCollapsed={checkedCollapsed}
                  onToggleChecked={() => setShowChecked((value) => !value)}
                />
              </Box>
            </>
          ) : null}
        </LexicalComposer>
      </PreviewErrorBoundary>
      {codeOverlays.map(({ key, el, top, left }) => (
        <Tooltip key={key} title="Open code">
          <IconButton
            className="note-code-expand"
            aria-label="Open code in large view"
            onClick={(event) => {
              event.stopPropagation();
              openCode(el);
            }}
            sx={{
              position: 'absolute',
              top,
              left,
              zIndex: 4,
              width: 24,
              height: 24,
              p: 0,
              color: 'text.secondary',
              bgcolor: theme.palette.surfaceContainerHigh,
              border: `1px solid ${theme.palette.outlineVariant}`,
              transition: 'background-color 120ms ease, border-color 120ms ease',
              '&:hover': {
                color: 'primary.main',
                bgcolor: theme.palette.surfaceContainerHighest,
                borderColor: theme.palette.outline,
              },
              '& svg': { fontSize: 14 },
            }}
          >
            <OpenInFullRoundedIcon />
          </IconButton>
        </Tooltip>
      ))}
      <NoteLightbox
        media={media}
        onClose={() => setMedia(null)}
        onNavigate={(index) => {
          setMedia((current) =>
            current?.type === 'image'
              ? {
                  ...current,
                  index: Math.min(
                    current.images.length - 1,
                    Math.max(0, index),
                  ),
                }
              : current,
          );
        }}
        onAnnotate={(image) => {
          setMedia(null);
          setAnnotating(image);
        }}
      />
      <ImageAnnotatorDialog
        open={Boolean(annotating)}
        src={annotating?.src ?? null}
        alt={annotating?.alt}
        onClose={() => setAnnotating(null)}
        onSave={(nextSrc) => {
          const target = annotating;
          if (!target) return;
          setAnnotating(null);
          if (!onChange) return;
          const nextBody = replaceImageSource(
            body,
            target.src,
            nextSrc,
            target.occurrence,
          );
          if (nextBody) onChange(nextBody, plain);
        }}
      />
    </Box>
  );
}
