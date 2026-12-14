import {
  $applyNodeReplacement,
  $getNodeByKey,
  createCommand,
  DecoratorNode,
  type DOMExportOutput,
  type EditorConfig,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
} from 'lexical';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { useLexicalNodeSelection } from '@lexical/react/useLexicalNodeSelection';
import type { JSX } from 'react';
import LinkPreviewCard from '../../components/LinkPreviewCard';
import type { LinkPreview } from '../../types';

export type LinkPreviewStatus = 'loading' | 'ready' | 'error';

/** Input accepted when creating a block; the page details may still be loading. */
export interface LinkPreviewInit {
  url: string;
  title?: string;
  description?: string;
  siteName?: string;
  image?: string;
  status?: LinkPreviewStatus;
}

export type SerializedLinkPreviewNode = Spread<
  {
    url: string;
    title: string;
    description: string;
    siteName: string;
    image?: string;
    status: LinkPreviewStatus;
  },
  SerializedLexicalNode
>;

export interface EditLinkPreviewPayload {
  nodeKey: NodeKey;
  preview: LinkPreview;
}

/** Dispatched by the inline card when its edit button is pressed. */
export const EDIT_LINK_PREVIEW_COMMAND =
  createCommand<EditLinkPreviewPayload>('EDIT_LINK_PREVIEW_COMMAND');

function LinkPreviewComponent({
  nodeKey,
  url,
  title,
  description,
  siteName,
  image,
  status,
}: {
  nodeKey: NodeKey;
  url: string;
  title: string;
  description: string;
  siteName: string;
  image?: string;
  status: LinkPreviewStatus;
}): JSX.Element {
  const [editor] = useLexicalComposerContext();
  const [selected] = useLexicalNodeSelection(nodeKey);
  const editable = editor.isEditable();
  const preview: LinkPreview = { url, title, description, siteName, image };

  return (
    <div
      className={`editor-link-preview${selected ? ' is-selected' : ''}`}
      contentEditable={false}
    >
      <LinkPreviewCard
        link={
          status === 'error' && !title
            ? {
                ...preview,
                title: url,
                description:
                  'The preview could not be loaded. Use the edit button to fill it in or try again.',
              }
            : preview
        }
        loading={status === 'loading'}
        onEdit={
          editable
            ? () => {
                editor.dispatchCommand(EDIT_LINK_PREVIEW_COMMAND, {
                  nodeKey,
                  preview,
                });
              }
            : undefined
        }
        onRemove={
          editable
            ? () => {
                editor.update(() => {
                  $getNodeByKey(nodeKey)?.remove();
                });
                editor.focus();
              }
            : undefined
        }
      />
    </div>
  );
}

/**
 * A saved link preview that lives inside the note, like the recipe template.
 * It is created when the `link` tag is added, stores the page metadata itself,
 * and can be edited or removed from the editor.
 */
export class LinkPreviewNode extends DecoratorNode<JSX.Element> {
  __url: string;
  __title: string;
  __description: string;
  __siteName: string;
  __image?: string;
  __status: LinkPreviewStatus;

  static getType(): string {
    return 'linkPreview';
  }

  static clone(node: LinkPreviewNode): LinkPreviewNode {
    return new LinkPreviewNode(
      {
        url: node.__url,
        title: node.__title,
        description: node.__description,
        siteName: node.__siteName,
        image: node.__image,
        status: node.__status,
      },
      node.__key,
    );
  }

  constructor(
    {
      url,
      title = '',
      description = '',
      siteName = '',
      image,
      status = 'loading',
    }: LinkPreviewInit,
    key?: NodeKey,
  ) {
    super(key);
    this.__url = url;
    this.__title = title;
    this.__description = description;
    this.__siteName = siteName;
    this.__image = image;
    this.__status = status;
  }

  createDOM(config: EditorConfig): HTMLElement {
    const element = document.createElement('div');
    element.className = config.theme.linkPreview ?? 'editor-link-preview-node';
    element.contentEditable = 'false';
    return element;
  }

  updateDOM(): false {
    return false;
  }

  exportDOM(): DOMExportOutput {
    const anchor = document.createElement('a');
    anchor.href = this.__url;
    anchor.textContent = this.__title || this.__url;
    return { element: anchor };
  }

  static importDOM(): null {
    return null;
  }

  exportJSON(): SerializedLinkPreviewNode {
    return {
      type: 'linkPreview',
      version: 1,
      url: this.__url,
      title: this.__title,
      description: this.__description,
      siteName: this.__siteName,
      image: this.__image,
      status: this.__status,
    };
  }

  static importJSON(serialized: SerializedLinkPreviewNode): LinkPreviewNode {
    return $createLinkPreviewNode({
      url: serialized.url,
      title: serialized.title,
      description: serialized.description,
      siteName: serialized.siteName,
      image: serialized.image,
      status: serialized.status ?? 'ready',
    });
  }

  isInline(): false {
    return false;
  }

  isKeyboardSelectable(): true {
    return true;
  }

  getTextContent(): string {
    // Blocks are separated by the editor only when they are element nodes, so
    // finish with a newline. Without it two previews glue their text together
    // in the plain projection and look like one long URL.
    const text = [this.__title, this.__description, this.__url]
      .filter((value) => value.trim() !== '')
      .join('\n');
    return `${text}\n`;
  }

  getUrl(): string {
    return this.__url;
  }

  getStatus(): LinkPreviewStatus {
    return this.__status;
  }

  getPreview(): LinkPreview {
    return {
      url: this.__url,
      title: this.__title,
      description: this.__description,
      siteName: this.__siteName,
      image: this.__image,
    };
  }

  setPreview(preview: LinkPreview, status: LinkPreviewStatus = 'ready'): this {
    const writable = this.getWritable();
    writable.__url = preview.url;
    writable.__title = preview.title;
    writable.__description = preview.description;
    writable.__siteName = preview.siteName;
    writable.__image = preview.image;
    writable.__status = status;
    return writable;
  }

  markError(): this {
    const writable = this.getWritable();
    writable.__status = 'error';
    return writable;
  }

  decorate(): JSX.Element {
    return (
      <LinkPreviewComponent
        nodeKey={this.__key}
        url={this.__url}
        title={this.__title}
        description={this.__description}
        siteName={this.__siteName}
        image={this.__image}
        status={this.__status}
      />
    );
  }
}

export function $createLinkPreviewNode(
  preview: LinkPreviewInit,
): LinkPreviewNode {
  return $applyNodeReplacement(new LinkPreviewNode(preview));
}

export function $isLinkPreviewNode(
  node: LexicalNode | null | undefined,
): node is LinkPreviewNode {
  return node instanceof LinkPreviewNode;
}
