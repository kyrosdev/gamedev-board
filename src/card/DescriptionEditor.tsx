import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor, useEditorState, type Editor, type JSONContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Placeholder } from '@tiptap/extensions'
import { Bold, Code, ImagePlus, Italic, List, ListOrdered, Strikethrough } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '../components/ui/Button'
import { useT } from '../i18n'
import { isEmptyDoc } from '../lib/doc'
import { IMAGE_TYPES } from '../lib/images'
import { DescriptionImage } from './descriptionImage'
import type { Transaction } from '@tiptap/pm/state'

interface DescriptionEditorProps {
  value: JSONContent | null
  onSave: (doc: JSONContent | null) => void
  /** Viewers: the read view only, never the editor. */
  readOnly?: boolean
  /** Uploads a pasted, dropped or picked image as a card attachment. Without it, no images can be added. */
  onUploadImage?: (file: File) => Promise<{ path: string }>
}

/**
 * Read view until clicked, then an editor with Save/Cancel. Stored as
 * Tiptap JSON in cards.description.
 */
export function DescriptionEditor({ value, onSave, readOnly = false, onUploadImage }: DescriptionEditorProps) {
  const t = useT()
  const [editing, setEditing] = useState(false)
  const [uploading, setUploading] = useState(0)
  const fileInput = useRef<HTMLInputElement>(null)
  // The editor's paste/drop handlers are created once per mode: they read the latest uploader here.
  const insertRef = useRef<(files: File[], at?: number) => boolean>(() => false)

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({
          heading: { levels: [2, 3] },
          link: { openOnClick: !editing, autolink: true, defaultProtocol: 'https' },
        }),
        Placeholder.configure({ placeholder: t.description.placeholder }),
        DescriptionImage,
      ],
      editorProps: {
        handlePaste: (_view, event) => {
          // Office and spreadsheets put a picture of the cells next to the text: paste the text.
          if (event.clipboardData?.getData('text/plain').trim()) return false
          return insertRef.current(Array.from(event.clipboardData?.files ?? []))
        },
        handleDrop: (view, event, _slice, moved) => {
          if (moved) return false
          const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos
          return insertRef.current(Array.from(event.dataTransfer?.files ?? []), at)
        },
      },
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
    // A destroyed editor (switching between read and edit mode recreates it) has no commands.
    if (!editor || editor.isDestroyed || editing) return
    if (JSON.stringify(editor.getJSON()) === JSON.stringify(value ?? '')) return
    editor.commands.setContent(value ?? '', { emitUpdate: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, editing, valueKey])

  // Uploads the images one by one as attachments, then puts them, in order, where they were
  // pasted or dropped. The spot follows edits made meanwhile; a selection is never replaced.
  const insertImages = (files: File[], at?: number): boolean => {
    const images = files.filter((f) => f.type.startsWith('image/'))
    if (!editing || !onUploadImage || !editor || !images.length) return false
    const usable = images.filter((f) => IMAGE_TYPES.includes(f.type))
    if (usable.length < images.length) toast.error(t.description.notImage)
    if (!usable.length) return true
    const target: Editor = editor
    let pos = at ?? target.state.selection.to
    const follow = ({ transaction }: { transaction: Transaction }) => {
      pos = transaction.mapping.map(pos)
    }
    target.on('transaction', follow)
    setUploading((n) => n + usable.length)
    void (async () => {
      for (const file of usable) {
        try {
          const { path } = await onUploadImage(file)
          if (target.isDestroyed) continue
          const alt = file.name.replace(/[[\]\\\r\n]/g, '').slice(0, 120)
          target.chain().insertContentAt(Math.min(pos, target.state.doc.content.size), { type: 'image', attrs: { path, alt } }).run()
        } catch {
          // The upload mutation already shows its error as a toast.
        } finally {
          setUploading((n) => n - 1)
        }
      }
      target.off('transaction', follow)
    })()
    return true
  }
  useEffect(() => {
    insertRef.current = insertImages
  })

  // Leaving edit mode while an image uploads would drop it: wait for it.
  const busy = uploading > 0
  const save = () => {
    if (!editor || busy) return
    const doc = editor.getJSON()
    onSave(isEmptyDoc(doc) ? null : doc)
    setEditing(false)
  }

  if (readOnly) {
    return isEmptyDoc(value) ? null : (
      <div
        className="prose-editor block w-full px-0.5"
        onClick={(e) => {
          const img = (e.target as HTMLElement).closest<HTMLImageElement>('.desc-image img')
          if (img) window.open(img.src, '_blank', 'noopener')
        }}
      >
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
          // Let links open in read mode; an image opens full size in a new tab.
          if ((e.target as HTMLElement).closest('a')) return
          const img = (e.target as HTMLElement).closest<HTMLImageElement>('.desc-image img')
          if (img) return void window.open(img.src, '_blank', 'noopener')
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
          {onUploadImage ? (
            <>
              <button
                type="button"
                title={t.description.image}
                aria-label={t.description.image}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => fileInput.current?.click()}
                className="rounded-md p-1.5 text-muted hover:bg-hover hover:text-fg"
              >
                <ImagePlus size={15} />
              </button>
              <input
                ref={fileInput}
                type="file"
                accept={IMAGE_TYPES.join(',')}
                multiple
                hidden
                onChange={(e) => {
                  insertImages(Array.from(e.target.files ?? []))
                  e.target.value = ''
                }}
              />
            </>
          ) : null}
          {uploading > 0 ? (
            <span className="ml-auto flex items-center gap-2 px-2 text-xs text-muted" role="status">
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-line-strong border-t-accent" />
              {t.description.uploading}
            </span>
          ) : null}
        </div>
        <div
          className="prose-editor max-h-[50vh] min-h-28 overflow-y-auto px-3 py-2"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !busy) setEditing(false)
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save()
          }}
        >
          <EditorContent editor={editor} />
        </div>
      </div>
      <div className="mt-2 flex gap-2">
        <Button variant="primary" size="sm" onClick={save} disabled={busy}>
          {t.common.save}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setEditing(false)} disabled={busy}>
          {t.common.cancel}
        </Button>
      </div>
    </div>
  )
}
