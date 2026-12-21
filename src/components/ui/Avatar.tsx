import { useState } from 'react'
import { useT } from '../../i18n'
import { useSignedUrl } from '../../lib/images'
import { avatarColor } from '../../lib/palette'

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const first = parts[0][0] ?? ''
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : ''
  return (first + last).toUpperCase()
}

interface AvatarProps {
  name: string | null | undefined
  color?: string | null
  /** Photo in the private "avatars" bucket; initials on color show until it loads. */
  path?: string | null
  size?: number
  className?: string
}

export function Avatar({ name, color, path, size = 28, className = '' }: AvatarProps) {
  const t = useT()
  const label = name ?? t.common.formerMember
  const { data: url } = useSignedUrl(path, 'avatars')
  // Remember which URL failed so a new photo (new URL) gets a fresh try.
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null)
  const showImage = !!url && failedUrl !== url
  const imageReady = showImage && loadedUrl === url
  return (
    <span
      title={label}
      aria-label={label}
      role="img"
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold text-white select-none ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.4),
        background: name ? avatarColor(color) : 'var(--line-strong)',
      }}
    >
      {imageReady ? null : name ? initials(name) : '?'}
      {showImage ? (
        <img
          src={url}
          alt=""
          draggable={false}
          onLoad={() => setLoadedUrl(url)}
          onError={() => setFailedUrl(url)}
          className={`absolute inset-0 h-full w-full rounded-full object-cover transition-opacity duration-150 ${imageReady ? 'opacity-100' : 'opacity-0'}`}
        />
      ) : null}
    </span>
  )
}
