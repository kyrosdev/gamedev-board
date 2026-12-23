import type { JSONContent } from '@tiptap/react'

/** A rich-text doc with no text and no image in it (null, or only empty paragraphs). */
export function isEmptyDoc(doc: JSONContent | null | undefined): boolean {
  if (!doc) return true
  const json = JSON.stringify(doc)
  return !json.includes('"text"') && !json.includes('"type":"image"')
}
