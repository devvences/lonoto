import {
  alpha,
  Box,
  Divider,
  IconButton,
  MenuItem,
  Select,
  Tooltip,
  useTheme,
  type SelectChangeEvent,
} from '@mui/material';
import FormatBoldRoundedIcon from '@mui/icons-material/FormatBoldRounded';
import FormatItalicRoundedIcon from '@mui/icons-material/FormatItalicRounded';
import FormatQuoteRoundedIcon from '@mui/icons-material/FormatQuoteRounded';
import CodeRoundedIcon from '@mui/icons-material/CodeRounded';
import FormatListBulletedRoundedIcon from '@mui/icons-material/FormatListBulletedRounded';
import FormatListNumberedRoundedIcon from '@mui/icons-material/FormatListNumberedRounded';
import ChecklistRoundedIcon from '@mui/icons-material/ChecklistRounded';
import ArrowUpwardRoundedIcon from '@mui/icons-material/ArrowUpwardRounded';
import ArrowDownwardRoundedIcon from '@mui/icons-material/ArrowDownwardRounded';
import LinkRoundedIcon from '@mui/icons-material/LinkRounded';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  $createParagraphNode,
  $createTextNode,
  $getSelection,
  $isRangeSelection,
  FORMAT_TEXT_COMMAND,
  type TextFormatType,
} from 'lexical';
import { $findMatchingParent, mergeRegister } from '@lexical/utils';
import {
  $createHeadingNode,
  $createQuoteNode,
  $isHeadingNode,
  $isQuoteNode,
} from '@lexical/rich-text';
import {
  $isListNode,
  INSERT_CHECK_LIST_COMMAND,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
  REMOVE_LIST_COMMAND,
  type ListType,
} from '@lexical/list';
import { $createCodeNode, $isCodeNode } from '@lexical/code';
import { $createLinkNode, $isLinkNode, TOGGLE_LINK_COMMAND } from '@lexical/link';
import { $setBlocksType } from '@lexical/selection';
import { $getNodeByKey } from 'lexical';
import { INSERT_IMAGE_COMMAND, type InsertedImage } from './plugins/ImagesPlugin';
import { prepareImage } from '../lib/image';
import LinkDialog from './LinkDialog';
import { CODE_LANGUAGES } from './codeLanguages';
import { $moveChecklistItem, $selectedChecklistItem } from '../lib/checklist';

type BlockType = 'paragraph' | 'h1' | 'h2' | 'h3' | 'quote' | 'code';

interface ToolbarState {
  bold: boolean;
  italic: boolean;
  blockType: BlockType;
  listType: ListType | null;
  isLink: boolean;
  codeKey: string | null;
  codeLanguage: string;
}

const INITIAL_STATE: ToolbarState = {
  bold: false,
  italic: false,
  blockType: 'paragraph',
  listType: null,
  isLink: false,
  codeKey: null,
  codeLanguage: 'plain',
};

function ToolbarButton({
  label,
  active = false,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Tooltip title={label}>
      <span style={{ display: 'inline-flex', flex: '0 0 auto' }}>
        <IconButton
          size="small"
          aria-label={label}
          aria-pressed={active}
          onClick={onClick}
          sx={{
            width: { xs: 48, sm: 38 },
            height: { xs: 48, sm: 38 },
            color: active
              ? theme.palette.onSecondaryContainer
              : theme.palette.onSurfaceVariant,
            bgcolor: active
              ? theme.palette.secondaryContainer
              : 'transparent',
            '& .MuiSvgIcon-root': {
              fontSize: { xs: 26, sm: 22 },
            },
            '&:hover': {
              bgcolor: active
                ? theme.palette.secondaryContainer
                : alpha(theme.palette.onSurface, 0.08),
              color: active
                ? theme.palette.onSecondaryContainer
                : theme.palette.onSurface,
            },
          }}
        >
          {children}
        </IconButton>
      </span>
    </Tooltip>
  );
}

interface EditorToolbarProps {
  onNotify: (message: string, severity?: 'success' | 'error' | 'info') => void;
  onImagesInserted?: (images: InsertedImage[]) => void;
}

export default function EditorToolbar({
  onNotify,
  onImagesInserted,
}: EditorToolbarProps) {
  const [editor] = useLexicalComposerContext();
  const theme = useTheme();
  const imageInputRef = useRef<HTMLInputElement>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<ToolbarState>(INITIAL_STATE);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkText, setLinkText] = useState('');
  const [linkExisting, setLinkExisting] = useState(false);

  // Publish the real toolbar height as the bottom toolbar can wrap to two (or
  // three when editing code) rows on phones. The editor page reserves exactly
  // that much room plus the safe-area inset so nothing hides behind it.
  useEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar) return;
    const publish = () => {
      document.documentElement.style.setProperty(
        '--editor-toolbar-height',
        `${toolbar.offsetHeight}px`,
      );
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(toolbar);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--editor-toolbar-height');
    };
  }, []);

  // On browsers that do not resize the layout viewport for the virtual
  // keyboard (notably iOS Safari), keep the fixed bottom toolbar above the
  // keyboard by publishing the keyboard's height as a CSS variable.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    let frame = 0;
    const publish = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const occluded = window.innerHeight - viewport.height - viewport.offsetTop;
        // Ignore browser-chrome differences and pinch zoom changes; only a
        // keyboard-sized occlusion should lift the toolbar.
        const inset =
          (viewport.scale ?? 1) <= 1.05 && occluded >= 100
            ? Math.round(occluded)
            : 0;
        document.documentElement.style.setProperty(
          '--editor-keyboard-inset',
          `${inset}px`,
        );
      });
    };
    viewport.addEventListener('resize', publish);
    viewport.addEventListener('scroll', publish);
    window.addEventListener('resize', publish);
    publish();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      viewport.removeEventListener('resize', publish);
      viewport.removeEventListener('scroll', publish);
      window.removeEventListener('resize', publish);
      document.documentElement.style.removeProperty('--editor-keyboard-inset');
    };
  }, []);

  const sectionDividerSx = {
    display: { xs: 'none', sm: 'block' },
    mx: { sm: 0.35 },
    my: 0.5,
  } as const;

  useEffect(() => {
    const refresh = (editorState = editor.getEditorState()) => {
      editorState.read(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) {
          setState((previous) => ({ ...previous, ...INITIAL_STATE }));
          return;
        }
        const anchor = selection.anchor.getNode();
        const heading = $findMatchingParent(anchor, $isHeadingNode);
        const quote = $findMatchingParent(anchor, $isQuoteNode);
        const codeNode = $findMatchingParent(anchor, $isCodeNode);
        const listNode = $findMatchingParent(anchor, $isListNode);
        const link = $findMatchingParent(anchor, $isLinkNode);

        let blockType: BlockType = 'paragraph';
        if (heading) blockType = heading.getTag() as BlockType;
        else if (quote) blockType = 'quote';
        else if (codeNode) blockType = 'code';

        setState({
          bold: selection.hasFormat('bold'),
          italic: selection.hasFormat('italic'),
          blockType,
          listType: listNode ? listNode.getListType() : null,
          isLink: Boolean(link),
          codeKey: codeNode ? codeNode.getKey() : null,
          codeLanguage: codeNode?.getLanguage() || 'plain',
        });
      });
    };

    refresh();
    return mergeRegister(
      editor.registerUpdateListener(({ editorState }) => refresh(editorState)),
    );
  }, [editor]);

  const format = (type: TextFormatType) => {
    editor.dispatchCommand(FORMAT_TEXT_COMMAND, type);
  };

  const applyBlockType = (type: BlockType) => {
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;
      if (type === 'code') {
        $setBlocksType(selection, () => $createCodeNode('javascript'));
        return;
      }
      $setBlocksType(selection, () => {
        switch (type) {
          case 'h1':
          case 'h2':
          case 'h3':
            return $createHeadingNode(type);
          case 'quote':
            return $createQuoteNode();
          default:
            return $createParagraphNode();
        }
      });
    });
  };

  const toggleList = (type: ListType) => {
    if (state.listType === type) {
      editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined);
      return;
    }
    const command =
      type === 'check'
        ? INSERT_CHECK_LIST_COMMAND
        : type === 'number'
          ? INSERT_ORDERED_LIST_COMMAND
          : INSERT_UNORDERED_LIST_COMMAND;
    editor.dispatchCommand(command, undefined);
  };

  const moveChecklistItem = (direction: -1 | 1) => {
    editor.update(() => {
      const item = $selectedChecklistItem();
      if (item) $moveChecklistItem(item, direction);
    });
  };

  const openLinkDialog = () => {
    let url = '';
    let text = '';
    let existing = false;
    editor.getEditorState().read(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;
      const link = $findMatchingParent(selection.anchor.getNode(), $isLinkNode);
      if (link) {
        url = link.getURL();
        existing = true;
      }
      if (!selection.isCollapsed()) text = selection.getTextContent();
    });
    setLinkUrl(url);
    setLinkText(text);
    setLinkExisting(existing);
    setLinkOpen(true);
  };

  const submitLink = (url: string, text: string) => {
    let collapsed = true;
    editor.getEditorState().read(() => {
      const selection = $getSelection();
      if ($isRangeSelection(selection)) collapsed = selection.isCollapsed();
    });

    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;
      const existing = $findMatchingParent(selection.anchor.getNode(), $isLinkNode);
      if (existing && collapsed) {
        existing.setURL(url);
        return;
      }
      if (collapsed) {
        const link = $createLinkNode(url);
        link.append($createTextNode(text || url));
        selection.insertNodes([link]);
      }
    });

    if (!collapsed) {
      editor.dispatchCommand(TOGGLE_LINK_COMMAND, url);
    }
    setLinkOpen(false);
  };

  const removeLink = () => {
    editor.dispatchCommand(TOGGLE_LINK_COMMAND, null);
    setLinkOpen(false);
  };

  const handleImageFiles = async (files: File[]) => {
    if (files.length === 0) return;
    const inserted: InsertedImage[] = [];
    for (const file of files) {
      try {
        const prepared = await prepareImage(file);
        const image = { src: prepared.src, alt: prepared.alt };
        editor.dispatchCommand(INSERT_IMAGE_COMMAND, image);
        inserted.push(image);
      } catch (error) {
        onNotify(
          error instanceof Error ? error.message : 'Could not add that image.',
          'error',
        );
      }
    }
    if (inserted.length > 0) onImagesInserted?.(inserted);
  };

  const changeCodeLanguage = (event: SelectChangeEvent) => {
    if (!state.codeKey) return;
    const value = event.target.value;
    editor.update(() => {
      const node = $getNodeByKey(state.codeKey!);
      if ($isCodeNode(node)) node.setLanguage(value === 'plain' ? null : value);
    });
  };

  return (
    <Box
      ref={toolbarRef}
      role="toolbar"
      aria-label="Formatting options"
      className="editor-toolbar"
      sx={{
        // Phones get a fixed bottom toolbar (like a bottom app bar) so the
        // formatting options stay in reach without pushing the note down.
        // It wraps instead of scrolling so every tool is always visible.
        position: { xs: 'fixed', sm: 'sticky' },
        top: { xs: 'auto', sm: 64 },
        bottom: {
          xs: 'var(--editor-keyboard-inset, 0px)',
          sm: 'auto',
        },
        left: { xs: 0, sm: 'auto' },
        right: { xs: 0, sm: 'auto' },
        zIndex: { xs: theme.zIndex.appBar, sm: 4 },
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        overflowX: 'visible',
        gap: { xs: 0.25, sm: 0.4 },
        p: { xs: 0.5, sm: 0.7 },
        pl: { xs: 'max(8px, env(safe-area-inset-left))', sm: 0.7 },
        pr: { xs: 'max(8px, env(safe-area-inset-right))', sm: 0.7 },
        pb: { xs: 'calc(4px + env(safe-area-inset-bottom))', sm: 0.7 },
        mb: { xs: 0, sm: 2 },
        borderRadius: { xs: 0, sm: '12px' },
        border: {
          xs: 'none',
          sm: `1px solid ${theme.palette.outlineVariant}`,
        },
        borderTop: {
          xs: `1px solid ${theme.palette.outlineVariant}`,
          sm: `1px solid ${theme.palette.outlineVariant}`,
        },
        bgcolor: {
          xs: alpha(theme.palette.surfaceContainer, 0.98),
          sm: alpha(theme.palette.surfaceContainerLow, 0.96),
        },
        backdropFilter: 'blur(12px)',
        boxShadow: {
          xs:
            theme.palette.mode === 'dark'
              ? '0 -1px 3px rgba(0,0,0,0.35)'
              : '0 -1px 2px rgba(60,64,67,0.18)',
          sm:
            theme.palette.mode === 'dark'
              ? '0 1px 3px rgba(0,0,0,0.35)'
              : '0 1px 2px rgba(60,64,67,0.18)',
        },
      }}
    >
      <ToolbarButton
        label="Bold (Ctrl/Cmd+B)"
        active={state.bold}
        onClick={() => format('bold')}
      >
        <FormatBoldRoundedIcon fontSize="small" />
      </ToolbarButton>
      <ToolbarButton
        label="Italic (Ctrl/Cmd+I)"
        active={state.italic}
        onClick={() => format('italic')}
      >
        <FormatItalicRoundedIcon fontSize="small" />
      </ToolbarButton>

      <Divider orientation="vertical" flexItem sx={sectionDividerSx} />

      <ToolbarButton
        label="Quote"
        active={state.blockType === 'quote'}
        onClick={() =>
          applyBlockType(state.blockType === 'quote' ? 'paragraph' : 'quote')
        }
      >
        <FormatQuoteRoundedIcon fontSize="small" />
      </ToolbarButton>
      <ToolbarButton
        label="Code block"
        active={state.blockType === 'code'}
        onClick={() =>
          applyBlockType(state.blockType === 'code' ? 'paragraph' : 'code')
        }
      >
        <CodeRoundedIcon fontSize="small" />
      </ToolbarButton>

      <Divider orientation="vertical" flexItem sx={sectionDividerSx} />

      <ToolbarButton
        label="Bulleted list"
        active={state.listType === 'bullet'}
        onClick={() => toggleList('bullet')}
      >
        <FormatListBulletedRoundedIcon fontSize="small" />
      </ToolbarButton>
      <ToolbarButton
        label="Numbered list"
        active={state.listType === 'number'}
        onClick={() => toggleList('number')}
      >
        <FormatListNumberedRoundedIcon fontSize="small" />
      </ToolbarButton>
      <ToolbarButton
        label="Checklist"
        active={state.listType === 'check'}
        onClick={() => toggleList('check')}
      >
        <ChecklistRoundedIcon fontSize="small" />
      </ToolbarButton>

      {state.listType === 'check' ? (
        <>
          <ToolbarButton
            label="Move checklist item up (Alt+↑)"
            onClick={() => moveChecklistItem(-1)}
          >
            <ArrowUpwardRoundedIcon fontSize="small" />
          </ToolbarButton>
          <ToolbarButton
            label="Move checklist item down (Alt+↓)"
            onClick={() => moveChecklistItem(1)}
          >
            <ArrowDownwardRoundedIcon fontSize="small" />
          </ToolbarButton>
        </>
      ) : null}

      <Divider orientation="vertical" flexItem sx={sectionDividerSx} />

      <ToolbarButton label="Add link" active={state.isLink} onClick={openLinkDialog}>
        <LinkRoundedIcon fontSize="small" />
      </ToolbarButton>
      <ToolbarButton
        label="Insert image"
        onClick={() => imageInputRef.current?.click()}
      >
        <ImageOutlinedIcon fontSize="small" />
      </ToolbarButton>

      {state.codeKey ? (
        <>
          <Divider orientation="vertical" flexItem sx={sectionDividerSx} />
          <Select
            size="small"
            value={state.codeLanguage}
            onChange={changeCodeLanguage}
            aria-label="Code language"
            sx={{
              minWidth: { xs: 132, sm: 142 },
              height: { xs: 48, sm: 38 },
              fontSize: { xs: 14, sm: 13.5 },
              '& .MuiSelect-select': { py: { xs: 1, sm: 0.8 } },
            }}
          >
            {CODE_LANGUAGES.map((language) => (
              <MenuItem key={language.value} value={language.value}>
                {language.label}
              </MenuItem>
            ))}
          </Select>
        </>
      ) : null}

      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          void handleImageFiles(files);
        }}
      />

      <LinkDialog
        open={linkOpen}
        initialUrl={linkUrl}
        initialText={linkText}
        existing={linkExisting}
        onClose={() => setLinkOpen(false)}
        onSubmit={submitLink}
        onRemove={removeLink}
      />
    </Box>
  );
}
