import Image from '@tiptap/extension-image'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { DescriptionImageView } from './DescriptionImageView'

/**
 * An image inside a card description. The file is a card attachment in the
 * private "attachments" bucket, so the doc stores its storage path and the
 * view signs a short-lived URL when it renders (a stored URL would expire).
 */
export const DescriptionImage = Image.extend({
  draggable: true,
  // Only our own images (copy/cut and paste inside the editor). Images pasted
  // from web pages or typed as ![x](url) would be external links, not attachments.
  parseHTML() {
    return [{ tag: 'img[data-path]' }]
  },
  addInputRules() {
    return []
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      // Signed URLs are never saved: src stays empty in the stored doc.
      src: { default: null, parseHTML: () => null, renderHTML: () => ({}) },
      path: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-path'),
        renderHTML: (attrs) => (attrs.path ? { 'data-path': attrs.path } : {}),
      },
    }
  },
  addNodeView() {
    return ReactNodeViewRenderer(DescriptionImageView)
  },
}).configure({ inline: false, allowBase64: false })
