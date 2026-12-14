import { useEffect, useRef } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  $getNodeByKey,
  $getRoot,
  COMMAND_PRIORITY_EDITOR,
} from 'lexical';
import { fetchLinkMetadata } from '../../lib/paste';
import {
  $isLinkPreviewNode,
  EDIT_LINK_PREVIEW_COMMAND,
  type EditLinkPreviewPayload,
} from '../nodes/LinkPreviewNode';

/**
 * Reads the page behind every new link preview block and fills in the title,
 * description and banner (with a screenshot fallback). Blocks are stored on
 * their own, so the fetch updates the note body through the normal editor
 * change flow.
 */
export function LinkPreviewLoaderPlugin() {
  const [editor] = useLexicalComposerContext();
  const inFlight = useRef(new Set<string>());

  useEffect(() => {
    const queue = () => {
      const pending: Array<{ key: string; url: string }> = [];
      editor.getEditorState().read(() => {
        for (const node of $getRoot().getChildren()) {
          if (!$isLinkPreviewNode(node)) continue;
          if (node.getStatus() !== 'loading') continue;
          const key = node.getKey();
          if (inFlight.current.has(key)) continue;
          inFlight.current.add(key);
          pending.push({ key, url: node.getUrl() });
        }
      });

      for (const item of pending) {
        void fetchLinkMetadata(item.url)
          .then((metadata) => {
            editor.update(
              () => {
                const node = $getNodeByKey(item.key);
                if (!$isLinkPreviewNode(node) || node.getStatus() !== 'loading') {
                  return;
                }
                node.setPreview({
                  url: metadata.url || item.url,
                  title: metadata.title,
                  description: metadata.description,
                  siteName: metadata.siteName,
                  image: metadata.image,
                });
              },
              { discrete: true },
            );
          })
          .catch((error) => {
            console.error('Could not read the link preview', error);
            editor.update(
              () => {
                const node = $getNodeByKey(item.key);
                if ($isLinkPreviewNode(node) && node.getStatus() === 'loading') {
                  node.markError();
                }
              },
              { discrete: true },
            );
          })
          .finally(() => {
            inFlight.current.delete(item.key);
          });
      }
    };

    queue();
    return editor.registerUpdateListener(() => queue());
  }, [editor]);

  return null;
}

/** Lets an inline preview block ask the page to open the edit panel. */
export function LinkPreviewEditPlugin({
  onEdit,
}: {
  onEdit: (payload: EditLinkPreviewPayload) => void;
}) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    return editor.registerCommand(
      EDIT_LINK_PREVIEW_COMMAND,
      (payload) => {
        onEdit(payload);
        return true;
      },
      COMMAND_PRIORITY_EDITOR,
    );
  }, [editor, onEdit]);

  return null;
}
