import { useState } from 'react'
import { readableInk } from '../../lib/color'
import { avatarColor } from '../../lib/palette'
import { useSignedUrl } from '../../lib/images'
import type { Workspace } from '../../lib/types'

type IconSource = Pick<Workspace, 'name' | 'icon_color' | 'icon_path'>

/** Uploaded square image, or the first letter on the workspace color. */
export function WorkspaceIcon({ ws, size = 24, className = '' }: { ws: IconSource; size?: number; className?: string }) {
  const url = useSignedUrl(ws.icon_path, 'backgrounds')
  const [failed, setFailed] = useState<string | null>(null)
  const bg = avatarColor(ws.icon_color ?? 'blue')
  const showImage = !!url.data && failed !== url.data
  const radius = Math.max(4, Math.round(size * 0.22))
  return (
    <span
      aria-hidden
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden font-medium select-none ${className}`}
      style={{ width: size, height: size, borderRadius: radius, background: bg, color: readableInk(bg), fontSize: Math.round(size * 0.46) }}
    >
      {ws.name.trim()[0]?.toUpperCase() ?? '?'}
      {showImage ? (
        <img
          src={url.data}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => setFailed(url.data ?? null)}
        />
      ) : null}
    </span>
  )
}
