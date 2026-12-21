import { useEffect, useState } from 'react'
import { EditorContent, useEditor, useEditorState, type JSONContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Placeholder } from '@tiptap/extensions'
import { Bold, Code, Italic, List, ListOrdered, Strikethrough } from 'lucide-react'
import { Button } from '../components/ui/Button'
import { useT } from '../i18n'
import { isEmptyDoc } from '../lib/doc'

interface DescriptionEditorProps {
  value: JSONContent | null
  onSave: (doc: JSONContent | null) => void
  /** Viewers: the read view only, never the editor. */
  readOnly?: boolean
}

/**
 * Read view until clicked, then an editor with Save/Cancel. Stored as
 * Tiptap JSON in cards.description.
 */
export function DescriptionEditor({ value, onSave, readOnly = false }: DescriptionEditorProps) {
  const t = useT()
  const [editing, setEditing] = useState(false)

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({
          heading: { levels: [2, 3] },
          link: { openOnClick: !editing, autolink: true, defaultProtocol: 'https' },
        }),
        Placeholder.configure({ placeholder: t.description.placeholder }),
      ],
      content: value ?? '',
      editable: editing,
      autofocus: editing ? 'end' : false,
      immediatelyRender: true,
      shouldRerenderOnTransaction: false,
    },
    [editing],
  )

  const active = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive('bold'),
            italic: e.isActive('italic'),
            strike: e.isActive('strike'),
            code: e.isActive('code'),
            bullet: e.isActive('bulletList'),
            ordered: e.isActive('orderedList'),
          }
        : null,
  })

  // Show other people's saves (and our own) while not editing, without
  // remounting; an open draft is never replaced.
  const valueKey = JSON.stringify(value ?? null)
  useEffect(() => {
    if (!editor || editing) return
    if (JSON.stringify(editor.getJSON()) === JSON.stringify(value ?? '')) return
    editor.commands.setContent(value ?? '', { emitUpdate: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, editing, valueKey])

  const save = () => {
    if (!editor) return
    const doc = editor.getJSON()
    onSave(isEmptyDoc(doc) ? null : doc)
    setEditing(false)
  }

  if (readOnly) {
    return isEmptyDoc(value) ? null : (
      <div className="prose-editor block w-full px-0.5">
        <EditorContent editor={editor} />
      </div>
    )
  }

  if (!editing) {
    return (
      // A div, not a <button>: the description can contain links.
      <div
        role="button"
        tabIndex={0}
        aria-label={t.description.edit}
        onClick={(e) => {
          // Let links open in read mode.
          if ((e.target as HTMLElement).closest('a')) return
          setEditing(true)
        }}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            setEditing(true)
          }
        }}
        className={`prose-editor block w-full rounded-lg text-left ${isEmptyDoc(value) ? 'bg-hover px-3 py-3 text-sm text-muted hover:bg-press' : 'px-0.5 hover:bg-hover/50'}`}
      >
        {isEmptyDoc(value) ? t.description.placeholder : <EditorContent editor={editor} />}
      </div>
    )
  }

  const tools = [
    { key: 'bold', icon: <Bold size={15} />, label: t.description.bold, run: () => editor?.chain().focus().toggleBold().run(), on: active?.bold },
    { key: 'italic', icon: <Italic size={15} />, label: t.description.italic, run: () => editor?.chain().focus().toggleItalic().run(), on: active?.italic },
    { key: 'strike', icon: <Strikethrough size={15} />, label: t.description.strike, run: () => editor?.chain().focus().toggleStrike().run(), on: active?.strike },
    { key: 'code', icon: <Code size={15} />, label: t.description.code, run: () => editor?.chain().focus().toggleCode().run(), on: active?.code },
    { key: 'ul', icon: <List size={15} />, label: t.description.list, run: () => editor?.chain().focus().toggleBulletList().run(), on: active?.bullet },
    { key: 'ol', icon: <ListOrdered size={15} />, label: t.description.ordered, run: () => editor?.chain().focus().toggleOrderedList().run(), on: active?.ordered },
  ]

  return (
    <div>
      <div className="rounded-lg border border-accent bg-surface focus-within:ring-2 focus-within:ring-accent-soft">
        <div className="flex gap-0.5 border-b border-line p-1">
          {tools.map((t) => (
            <button
              key={t.key}
              type="button"
              title={t.label}
              aria-label={t.label}
              aria-pressed={!!t.on}
              onMouseDown={(e) => e.preventDefault()}
              onClick={t.run}
              className={`rounded-md p-1.5 ${t.on ? 'bg-accent-soft text-accent-text' : 'text-muted hover:bg-hover hover:text-fg'}`}
            >
              {t.icon}
            </button>
          ))}
        </div>
        <div
          className="prose-editor max-h-[50vh] min-h-28 overflow-y-auto px-3 py-2"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setEditing(false)
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save()
          }}
        >
          <EditorContent editor={editor} />
        </div>
      </div>
      <div className="mt-2 flex gap-2">
        <Button variant="primary" size="sm" onClick={save}>
          {t.common.save}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
          {t.common.cancel}
        </Button>
      </div>
    </div>
  )
}
