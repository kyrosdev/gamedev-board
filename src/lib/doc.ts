import type { JSONContent } from '@tiptap/react'

/** A rich-text doc with no text in it (null, or only empty paragraphs). */
export function isEmptyDoc(doc: JSONContent | null | undefined): boolean {
  return !doc || !JSON.stringify(doc).includes('"text"')
}
