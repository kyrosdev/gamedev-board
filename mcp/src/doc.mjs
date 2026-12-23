// Card descriptions are stored as Tiptap JSON (cards.description, see
// src/card/DescriptionEditor.tsx: StarterKit with headings 2 and 3 and links).
// This file converts plain text / a small Markdown subset to that JSON and back.
// Everything is built as JSON nodes, never HTML, so nothing can be injected.

const SAFE_HREF = /^(https?:\/\/|mailto:)[^\s]+$/i

// Inline ------------------------------------------------------------------------

const INLINE = [
  { re: /`([^`\n]+)`/, mark: 'code', raw: true },
  { re: /\*\*(?=\S)([\s\S]*?\S)\*\*/, mark: 'bold' },
  { re: /(?<![\w])__(?=\S)([\s\S]*?\S)__(?![\w])/, mark: 'bold' },
  { re: /~~(?=\S)([\s\S]*?\S)~~/, mark: 'strike' },
  // Not inside a word, so plain text like 2*3*4 stays as is.
  { re: /(?<![\w*])\*([^\s*](?:[^*\n]*?[^\s*])?)\*(?![\w*])/, mark: 'italic' },
  { re: /(?<![\w])_([^\s_](?:[^_\n]*?[^\s_])?)_(?![\w])/, mark: 'italic' },
  { re: /\[([^\]\n]+)\]\(([^)\s]+)\)/, mark: 'link' },
]

function linkMark(href) {
  return { type: 'link', attrs: { href, target: '_blank', rel: 'noopener noreferrer nofollow', class: null } }
}

/** Text with inline Markdown to Tiptap text nodes. */
function parseInline(text, marks = []) {
  const out = []
  let rest = text
  while (rest) {
    let best = null
    for (const rule of INLINE) {
      const m = rule.re.exec(rest)
      if (m && (!best || m.index < best.m.index)) best = { m, rule }
    }
    if (!best) {
      out.push(textNode(rest, marks))
      break
    }
    const { m, rule } = best
    if (m.index > 0) out.push(textNode(rest.slice(0, m.index), marks))
    if (rule.mark === 'link') {
      const href = m[2]
      if (SAFE_HREF.test(href)) out.push(...parseInline(m[1], [...marks, linkMark(href)]))
      else out.push(textNode(m[0], marks))
    } else if (rule.raw) {
      out.push(textNode(m[1], [...marks, { type: rule.mark }]))
    } else {
      out.push(...parseInline(m[1], [...marks, { type: rule.mark }]))
    }
    rest = rest.slice(m.index + m[0].length)
  }
  return out.filter(Boolean)
}

function textNode(text, marks) {
  if (!text) return null
  return marks.length ? { type: 'text', text, marks } : { type: 'text', text }
}

/** Lines of one paragraph: inline content with hard breaks between lines. */
function inlineLines(lines) {
  const content = []
  lines.forEach((line, i) => {
    if (i > 0) content.push({ type: 'hardBreak' })
    content.push(...parseInline(line))
  })
  return content
}

function paragraph(lines) {
  const content = inlineLines(lines)
  return content.length ? { type: 'paragraph', content } : { type: 'paragraph' }
}

// Blocks ------------------------------------------------------------------------

const BULLET = /^\s*[-*+]\s+(.*)$/
const ORDERED = /^\s*(\d+)[.)]\s+(.*)$/
const HEADING = /^(#{1,6})\s+(.*)$/
const FENCE = /^\s*```\s*([\w+-]*)\s*$/
const QUOTE = /^\s*>\s?(.*)$/
const RULE = /^\s*(-{3,}|\*{3,}|_{3,})\s*$/
// An image the site stores as a card attachment: ![name](attachment:<workspace>/<card>/<file>).
const IMAGE = /^\s*!\[([^\]]*)\]\(attachment:([0-9a-f-]{36}\/[0-9a-f-]{36}\/[^)\s]+)\)\s*$/i

function parseBlocks(lines) {
  const blocks = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }
    let m
    if ((m = FENCE.exec(line))) {
      const body = []
      i++
      while (i < lines.length && !FENCE.test(lines[i])) body.push(lines[i++])
      i++ // closing fence (or end)
      const text = body.join('\n')
      blocks.push({ type: 'codeBlock', attrs: { language: m[1] || null }, ...(text ? { content: [{ type: 'text', text }] } : {}) })
      continue
    }
    if ((m = IMAGE.exec(line))) {
      blocks.push({ type: 'image', attrs: { src: null, alt: m[1].slice(0, 120) || null, title: null, width: null, height: null, path: m[2] } })
      i++
      continue
    }
    if (RULE.test(line)) {
      blocks.push({ type: 'horizontalRule' })
      i++
      continue
    }
    if ((m = HEADING.exec(line))) {
      const content = parseInline(m[2].trim())
      blocks.push({ type: 'heading', attrs: { level: m[1].length <= 2 ? 2 : 3 }, ...(content.length ? { content } : {}) })
      i++
      continue
    }
    if (BULLET.test(line) || ORDERED.test(line)) {
      const ordered = !BULLET.test(line)
      const re = ordered ? ORDERED : BULLET
      const items = []
      const start = ordered ? Number(ORDERED.exec(line)[1]) : 1
      while (i < lines.length && re.test(lines[i])) {
        const mm = re.exec(lines[i])
        items.push({ type: 'listItem', content: [paragraph([(ordered ? mm[2] : mm[1]).trim()])] })
        i++
      }
      blocks.push(
        ordered
          ? { type: 'orderedList', attrs: { start, type: null }, content: items }
          : { type: 'bulletList', content: items },
      )
      continue
    }
    if (QUOTE.test(line)) {
      const body = []
      while (i < lines.length && QUOTE.test(lines[i])) body.push(QUOTE.exec(lines[i++])[1])
      const inner = parseBlocks(body)
      blocks.push({ type: 'blockquote', content: inner.length ? inner : [{ type: 'paragraph' }] })
      continue
    }
    const para = []
    while (
      i < lines.length &&
      lines[i].trim() &&
      !FENCE.test(lines[i]) &&
      !HEADING.test(lines[i]) &&
      !BULLET.test(lines[i]) &&
      !ORDERED.test(lines[i]) &&
      !QUOTE.test(lines[i]) &&
      !RULE.test(lines[i]) &&
      !IMAGE.test(lines[i])
    ) {
      para.push(lines[i++].trimEnd())
    }
    blocks.push(paragraph(para))
  }
  return blocks
}

/** Plain text or Markdown to a Tiptap doc, or null when there is no text and no image (same rule as isEmptyDoc). */
export function markdownToDoc(text) {
  if (text == null) return null
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n')
  const content = parseBlocks(lines)
  const doc = { type: 'doc', content }
  const json = JSON.stringify(doc)
  return json.includes('"text"') || json.includes('"type":"image"') ? doc : null
}

// Tiptap JSON to Markdown -----------------------------------------------------------

function inlineToMd(nodes = []) {
  return nodes
    .map((n) => {
      if (n.type === 'hardBreak') return '\n'
      if (n.type !== 'text') return inlineToMd(n.content)
      let t = n.text ?? ''
      const marks = n.marks ?? []
      const has = (type) => marks.some((m) => m.type === type)
      if (has('code')) t = `\`${t}\``
      if (has('bold')) t = `**${t}**`
      if (has('italic')) t = `*${t}*`
      if (has('strike')) t = `~~${t}~~`
      const link = marks.find((m) => m.type === 'link')
      if (link?.attrs?.href) t = `[${t}](${link.attrs.href})`
      return t
    })
    .join('')
}

function indent(text, prefix) {
  return text
    .split('\n')
    .map((l, i) => (i === 0 ? l : prefix.replace(/./g, ' ') + l))
    .join('\n')
}

function blockToMd(node) {
  switch (node.type) {
    case 'paragraph':
      return inlineToMd(node.content)
    case 'heading':
      return `${'#'.repeat(node.attrs?.level ?? 2)} ${inlineToMd(node.content)}`
    case 'bulletList':
      return (node.content ?? []).map((li) => indent(`- ${blocksToMd(li.content, '\n')}`, '- ')).join('\n')
    case 'orderedList': {
      const start = node.attrs?.start ?? 1
      return (node.content ?? [])
        .map((li, i) => {
          const prefix = `${start + i}. `
          return indent(prefix + blocksToMd(li.content, '\n'), prefix)
        })
        .join('\n')
    }
    case 'codeBlock':
      return `\`\`\`${node.attrs?.language ?? ''}\n${(node.content ?? []).map((t) => t.text ?? '').join('')}\n\`\`\``
    case 'blockquote':
      return blocksToMd(node.content)
        .split('\n')
        .map((l) => `> ${l}`)
        .join('\n')
    case 'horizontalRule':
      return '---'
    case 'image':
      // Kept as this line so a rewrite of the description keeps the image.
      return node.attrs?.path ? `![${String(node.attrs.alt ?? '').replace(/[[\]\\\r\n]/g, '')}](attachment:${node.attrs.path})` : ''
    default:
      return node.content ? blocksToMd(node.content) : inlineToMd([node])
  }
}

function blocksToMd(nodes = [], sep = '\n\n') {
  return nodes.map(blockToMd).join(sep)
}

/** A stored description as Markdown ('' when empty). */
export function docToMarkdown(doc) {
  if (!doc || typeof doc !== 'object') return ''
  return blocksToMd(doc.content ?? []).trim()
}
