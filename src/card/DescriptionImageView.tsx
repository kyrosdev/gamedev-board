import { useState } from 'react'
import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { ImageOff } from 'lucide-react'
import { useT } from '../i18n'
import { useSignedUrl } from '../lib/images'

/** Renders a description image from its storage path (see descriptionImage.ts). */
export function DescriptionImageView({ node, selected }: ReactNodeViewProps) {
  const t = useT()
  const path = node.attrs.path as string | null
  const alt = (node.attrs.alt as string | null) ?? ''
  const url = useSignedUrl(path, 'attachments')
  // A cached signed URL of a file deleted since then fails to load.
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const broken = url.isError || !path || (!!url.data && failedUrl === url.data)
  return (
    <NodeViewWrapper className="desc-image" data-drag-handle="">
      {url.data && !broken ? (
        <img
          onError={() => setFailedUrl(url.data ?? null)}
          src={url.data}
          alt={alt}
          draggable={false}
          className={`max-h-[28rem] max-w-full rounded-lg border border-line ${selected ? 'ring-2 ring-accent' : ''}`}
        />
      ) : broken ? (
        <span className="flex items-center gap-2 rounded-lg border border-dashed border-line px-3 py-4 text-sm text-muted">
          <ImageOff size={16} /> {t.description.imageMissing}
        </span>
      ) : (
        <span className="block h-40 w-full max-w-md animate-pulse rounded-lg bg-hover" aria-label={t.common.loading} />
      )}
    </NodeViewWrapper>
  )
}
