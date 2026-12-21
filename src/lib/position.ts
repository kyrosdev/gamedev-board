import { generateKeyBetween } from 'fractional-indexing'

/** Byte-wise comparison, matching the "C" collation used in the database. */
export function byPosition<T extends { position: string; id: string }>(a: T, b: T): number {
  if (a.position < b.position) return -1
  if (a.position > b.position) return 1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/** A key between two neighbours (either may be missing). */
export function keyBetween(before: string | null | undefined, after: string | null | undefined): string {
  try {
    return generateKeyBetween(before ?? null, after ?? null)
  } catch {
    // Two neighbours with equal keys (concurrent inserts): place after `before`.
    return generateKeyBetween(before ?? null, null)
  }
}

/** Key for appending after the last item of a sorted array. */
export function keyAfterLast(items: { position: string }[]): string {
  return keyBetween(items.length ? items[items.length - 1].position : null, null)
}

/**
 * Key for placing an item at `index` in `items` (sorted, without the moving
 * item itself).
 */
export function keyAtIndex(items: { position: string }[], index: number): string {
  const before = index > 0 ? items[index - 1]?.position : null
  const after = items[index]?.position ?? null
  return keyBetween(before, after)
}
