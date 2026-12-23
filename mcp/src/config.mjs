import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// mcp/.env is optional: variables already set in the environment win.
const envPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.env')
if (existsSync(envPath)) process.loadEnvFile(envPath)

/** Logs to stderr only: stdout is the MCP channel. */
export function log(...parts) {
  process.stderr.write(`[gamedev-board-mcp] ${parts.join(' ')}\n`)
}

export const config = {
  url: (process.env.GAMEDEV_SUPABASE_URL ?? '').trim(),
  key: (process.env.GAMEDEV_SUPABASE_KEY ?? '').trim(),
  username: (process.env.GAMEDEV_USERNAME ?? 'claude').trim().toLowerCase(),
  password: process.env.GAMEDEV_PASSWORD ?? '',
}

/** True when the key grants more than the publishable key (never accepted). */
function isPrivilegedKey(key) {
  if (/^sb_secret_/i.test(key)) return true
  const parts = key.split('.')
  if (parts.length !== 3) return false
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    return payload?.role === 'service_role'
  } catch {
    return false
  }
}

/**
 * True when mcp/.env sets the password without quotes and with a "#": Node's
 * env parser cuts the value there (comment), so the login would fail.
 */
function passwordCutByHash() {
  if (!existsSync(envPath)) return false
  const line = readFileSync(envPath, 'utf8').split(/\r?\n/).find((l) => /^\s*(export\s+)?GAMEDEV_PASSWORD\s*=/.test(l))
  const value = line?.slice(line.indexOf('=') + 1).trim() ?? ''
  return value.includes('#') && !/^["'`]/.test(value)
}

/** A readable problem with the configuration, or null when it is usable. */
export function configProblem() {
  if (passwordCutByHash()) {
    return 'GAMEDEV_PASSWORD in mcp/.env has a "#" and no quotes: everything after "#" is read as a comment. Put the password in double quotes.'
  }
  const missing = []
  if (!config.url) missing.push('GAMEDEV_SUPABASE_URL')
  if (!config.key) missing.push('GAMEDEV_SUPABASE_KEY')
  if (!config.password) missing.push('GAMEDEV_PASSWORD')
  if (missing.length) return `Missing configuration: ${missing.join(', ')}. Fill mcp/.env (see mcp/.env.example) or the MCP server env.`
  if (/^(COLE_A_SENHA_AQUI|your-password)$/.test(config.password)) {
    return 'GAMEDEV_PASSWORD in mcp/.env is still the placeholder: put the password of the claude account there (in double quotes).'
  }
  try {
    const u = new URL(config.url)
    if (u.protocol !== 'https:' && u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') {
      return 'GAMEDEV_SUPABASE_URL must be https (or a localhost address).'
    }
  } catch {
    return 'GAMEDEV_SUPABASE_URL is not a valid URL.'
  }
  if (isPrivilegedKey(config.key)) {
    return 'GAMEDEV_SUPABASE_KEY looks like a secret/service role key. Use the publishable key: this server must go through RLS like the website.'
  }
  return null
}
