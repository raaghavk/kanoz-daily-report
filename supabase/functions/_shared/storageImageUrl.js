/**
 * Allowlist + rewrite for extract-receipt image fetches.
 *
 * Production uploads store public URLs via the Vercel India proxy:
 *   https://app.kanoz.in/supabase/storage/v1/object/public/...
 * The edge function must fetch the real project Storage origin instead,
 * without opening SSRF to arbitrary hosts.
 *
 * Deno-import-free so vitest can cover the rewrite.
 */

export const APP_STORAGE_PROXY_HOST = 'app.kanoz.in'
const STORAGE_OBJECT_PREFIX = '/storage/v1/object/'
const PROXY_STORAGE_PREFIX = '/supabase/storage/v1/object/'

function isPrivateHost(host) {
  if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')) return true
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|169\.254\.)/.test(host)
}

/**
 * @param {string} imageUrl
 * @param {string} supabaseUrl this project's SUPABASE_URL
 * @returns {string | null} URL the function may fetch, or null if rejected
 */
export function resolveStorageFetchUrl(imageUrl, supabaseUrl) {
  let parsed
  try { parsed = new URL(imageUrl) } catch { return null }
  if (parsed.protocol !== 'https:') return null
  if (parsed.username || parsed.password) return null

  const host = parsed.hostname.toLowerCase()
  if (isPrivateHost(host)) return null

  let project
  try { project = new URL(supabaseUrl) } catch { return null }
  if (project.protocol !== 'https:') return null
  const projectHost = project.hostname.toLowerCase()
  if (!projectHost) return null

  if (host === projectHost) {
    if (!parsed.pathname.startsWith(STORAGE_OBJECT_PREFIX)) return null
    return parsed.toString()
  }

  if (host === APP_STORAGE_PROXY_HOST && parsed.pathname.startsWith(PROXY_STORAGE_PREFIX)) {
    const storagePath = parsed.pathname.slice('/supabase'.length)
    if (!storagePath.startsWith(STORAGE_OBJECT_PREFIX)) return null
    const rewritten = new URL(storagePath + parsed.search, project.origin)
    if (rewritten.protocol !== 'https:') return null
    if (rewritten.hostname.toLowerCase() !== projectHost) return null
    if (!rewritten.pathname.startsWith(STORAGE_OBJECT_PREFIX)) return null
    return rewritten.toString()
  }

  return null
}
