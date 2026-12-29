import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { resolveStorageFetchUrl } from '../../../supabase/functions/_shared/storageImageUrl.js'

const PROJECT = 'https://coguzmhpfmjkxmuasuoj.supabase.co'
const SRC = resolve('supabase/functions/extract-receipt/index.ts')
const AUTH = resolve('supabase/functions/_shared/callerAuth.ts')

describe('resolveStorageFetchUrl', () => {
  it('rewrites the app Vercel proxy prefix to this project Storage path', () => {
    const proxied = 'https://app.kanoz.in/supabase/storage/v1/object/public/photos/katta/slip.jpg'
    expect(resolveStorageFetchUrl(proxied, PROJECT)).toBe(
      'https://coguzmhpfmjkxmuasuoj.supabase.co/storage/v1/object/public/photos/katta/slip.jpg',
    )
  })

  it('keeps query strings when rewriting a proxied URL', () => {
    const proxied = 'https://app.kanoz.in/supabase/storage/v1/object/sign/photos/bill.jpg?token=abc'
    expect(resolveStorageFetchUrl(proxied, PROJECT)).toBe(
      'https://coguzmhpfmjkxmuasuoj.supabase.co/storage/v1/object/sign/photos/bill.jpg?token=abc',
    )
  })

  it('allows a direct URL on this project Storage host', () => {
    const direct = `${PROJECT}/storage/v1/object/public/photos/diesel/receipt.jpg`
    expect(resolveStorageFetchUrl(direct, PROJECT)).toBe(direct)
  })

  it('rejects other hosts, including other supabase.co projects', () => {
    expect(resolveStorageFetchUrl(
      'https://evil.supabase.co/storage/v1/object/public/photos/x.jpg',
      PROJECT,
    )).toBeNull()
    expect(resolveStorageFetchUrl(
      'https://example.com/supabase/storage/v1/object/public/photos/x.jpg',
      PROJECT,
    )).toBeNull()
    expect(resolveStorageFetchUrl(
      'http://app.kanoz.in/supabase/storage/v1/object/public/photos/x.jpg',
      PROJECT,
    )).toBeNull()
    expect(resolveStorageFetchUrl(
      'https://app.kanoz.in/supabase/rest/v1/raw_material_purchases',
      PROJECT,
    )).toBeNull()
    expect(resolveStorageFetchUrl(
      'https://169.254.169.254/latest/meta-data',
      PROJECT,
    )).toBeNull()
  })
})

describe('extract-receipt callers and auth', () => {
  it('fetches the rewritten Storage URL, not the raw proxy host', () => {
    const src = readFileSync(SRC, 'utf8')
    expect(src).toMatch(/resolveStorageFetchUrl/)
    expect(src).toMatch(/const fetchUrl = resolveImageFetchUrl\(imageUrl\)/)
    expect(src).toMatch(/await fetchImage\(fetchUrl\)/)
    expect(src).not.toMatch(/await fetchImage\(imageUrl\)/)
  })

  it('still requires a signed-in employee via requireCaller (not loosened)', () => {
    const src = readFileSync(SRC, 'utf8')
    const auth = readFileSync(AUTH, 'utf8')
    expect(src).toMatch(/const caller = await requireCaller\(req\)/)
    expect(src).toMatch(/if \(caller instanceof Response\) return caller/)
    expect(auth).toMatch(/callerClient\.auth\.getUser\(\)/)
    expect(auth).toMatch(/\.from\('employees'\)/)
    expect(auth).toMatch(/\.eq\('auth_user_id', user\.id\)/)
    expect(auth).toMatch(/\.eq\('is_active', true\)/)
    expect(auth).toMatch(/if \(!employee\?\.org_id\) return jsonResponse\(\{ error: 'No employee profile' \}, 403\)/)
  })
})
