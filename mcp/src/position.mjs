import { generateKeyBetween } from 'fractional-indexing'

// Same helpers as src/lib/position.ts: fractional-indexing keys compared
// byte-wise ("C" collation in the database).

export function byPosition(a, b) {
  if (a.position < b.position) return -1
  if (a.position > b.position) return 1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/** A key between two neighbours (either may be missing). */
export function keyBetween(before, after) {
  try {
    return generateKeyBetween(before ?? null, after ?? null)
  } catch {
    // Two neighbours with equal keys (concurrent inserts): place after `before`.
    return generateKeyBetween(before ?? null, null)
  }
}

/** `n` consecutive keys after `last`. */
export function keysAfter(last, n) {
  const out = []
  let prev = last ?? null
  for (let i = 0; i < n; i++) {
    prev = keyBetween(prev, null)
    out.push(prev)
  }
  return out
}
