import { useQuery } from '@tanstack/react-query'
import { tr } from '../i18n'
import { sb, unwrap } from './supabase'

// Private images (attachments, backgrounds, avatars): cached signed URLs and
// client-side resizing before upload.

export type Bucket = 'attachments' | 'backgrounds' | 'avatars'

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

const URL_TTL = 3600

/**
 * Signed URL for a private file, signed once per hour per path and shared by
 * every component that shows it (no re-signing on each render or refetch).
 */
export function useSignedUrl(path: string | null | undefined, bucket: Bucket = 'attachments') {
  return useQuery({
    queryKey: ['signed-url', bucket, path ?? ''],
    enabled: !!path,
    staleTime: 50 * 60 * 1000,
    gcTime: 55 * 60 * 1000,
    queryFn: async () => unwrap(await sb().storage.from(bucket).createSignedUrl(path!, URL_TTL)).signedUrl,
  })
}

interface ResizeOptions {
  /** Longest side in pixels; smaller images are not upscaled. */
  max: number
  /** Center-crop to a square first (avatars, workspace icons). */
  square?: boolean
  quality?: number
}

/** Decodes, optionally crops to a square, scales down and re-encodes as WebP (JPEG fallback). */
export async function resizeImage(file: Blob, { max, square = false, quality = 0.86 }: ResizeOptions): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  try {
    let sx = 0
    let sy = 0
    let sw = bitmap.width
    let sh = bitmap.height
    if (square) {
      const side = Math.min(sw, sh)
      sx = Math.round((sw - side) / 2)
      sy = Math.round((sh - side) / 2)
      sw = side
      sh = side
    }
    const scale = Math.min(1, max / Math.max(sw, sh))
    const w = Math.max(1, Math.round(sw * scale))
    const h = Math.max(1, Math.round(sh * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas unavailable')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, w, h)
    const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))
    const webp = await encode('image/webp')
    if (webp && webp.type === 'image/webp') return webp
    const jpeg = await encode('image/jpeg')
    if (!jpeg) throw new Error('encode failed')
    return jpeg
  } finally {
    bitmap.close()
  }
}

function extension(blob: Blob): string {
  return blob.type === 'image/webp' ? 'webp' : 'jpg'
}

/** Uploads a resized image and returns its storage path (`<folder>/<uuid>[-suffix].<ext>`). */
export async function uploadImage(bucket: Bucket, folder: string, blob: Blob, suffix = ''): Promise<string> {
  const path = `${folder}/${crypto.randomUUID()}${suffix}.${extension(blob)}`
  unwrap(await sb().storage.from(bucket).upload(path, blob, { contentType: blob.type, cacheControl: '31536000' }))
  return path
}

/** Best effort: removes stored images that are no longer used. */
export async function removeImages(bucket: Bucket, paths: (string | null | undefined)[]): Promise<void> {
  const list = paths.filter((p): p is string => !!p)
  if (!list.length) return
  try {
    await sb().storage.from(bucket).remove(list)
  } catch {
    // Leftover files only cost space; never block the user on cleanup.
  }
}

const MAX_STORED_BYTES = 5 * 1024 * 1024

/**
 * A large background (board, workspace banner) sized for the 5 MB bucket: the
 * Supabase free plan has no image transformations, so it steps down here until
 * the file fits.
 */
export async function fitBackground(file: Blob): Promise<Blob> {
  for (const opts of [{ max: 2560 }, { max: 2560, quality: 0.75 }, { max: 1920, quality: 0.75 }]) {
    const blob = await resizeImage(file, opts)
    if (blob.size <= MAX_STORED_BYTES) return blob
  }
  throw new Error(tr().backgroundPicker.tooBig)
}
