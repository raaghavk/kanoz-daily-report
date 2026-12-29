import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  describeSaveError,
  describeUploadError,
  inferMimeType,
  isAllowedBillFile,
  prepareBillFile,
  uploadSparePartBill,
  withTimeout,
  PROXY_SAFE_BYTES,
} from '../billUpload'

describe('inferMimeType / isAllowedBillFile', () => {
  it('accepts a normal JPEG', () => {
    const file = { name: 'bill.jpg', type: 'image/jpeg', size: 1000 }
    expect(inferMimeType(file)).toBe('image/jpeg')
    expect(isAllowedBillFile(file)).toBe(true)
  })

  it('maps image/jpg and empty Android camera types from the extension', () => {
    expect(inferMimeType({ name: 'IMG_001.jpg', type: 'image/jpg', size: 10 })).toBe('image/jpeg')
    expect(inferMimeType({ name: 'IMG_001.JPG', type: '', size: 10 })).toBe('image/jpeg')
    expect(inferMimeType({ name: 'scan.pdf', type: 'application/octet-stream', size: 10 })).toBe('application/pdf')
    expect(isAllowedBillFile({ name: 'IMG_001.jpg', type: '', size: 10 })).toBe(true)
    expect(isAllowedBillFile({ name: 'notes.docx', type: '', size: 10 })).toBe(false)
  })
})

describe('describeUploadError / describeSaveError', () => {
  it('explains timeouts and network failures in plain language', () => {
    expect(describeUploadError(new Error('timed out'))).toMatch(/timed out/i)
    expect(describeUploadError(new Error('Failed to fetch'))).toMatch(/network/i)
    expect(describeUploadError(new Error('Payload too large'))).toMatch(/too large/i)
    expect(describeUploadError({ message: '' })).toMatch(/retry/i)
    expect(describeSaveError(new Error('Failed to fetch'))).toMatch(/already be uploaded/i)
    expect(describeSaveError(new Error('duplicate key'))).toBe('duplicate key')
  })
})

describe('withTimeout', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('rejects when the promise does not settle in time', async () => {
    const pending = new Promise(() => {})
    const result = withTimeout(pending, 1000, 'Loading timed out. Check your connection and retry.')
    const assertion = expect(result).rejects.toThrow(/loading timed out/i)
    await vi.advanceTimersByTimeAsync(1000)
    await assertion
  })

  it('resolves when the work finishes first', async () => {
    const result = withTimeout(Promise.resolve('ok'), 1000, 'timeout')
    await vi.advanceTimersByTimeAsync(10)
    await expect(result).resolves.toBe('ok')
  })
})

describe('prepareBillFile', () => {
  it('rejects disallowed types before upload', async () => {
    const out = await prepareBillFile({ name: 'x.txt', type: 'text/plain', size: 12 })
    expect(out.error).toMatch(/pdf or image/i)
  })

  it('compresses images and keeps PDFs as-is', async () => {
    const compress = vi.fn(async (file) => ({ ...file, size: 80_000, type: 'image/jpeg' }))
    const img = await prepareBillFile(
      { name: 'cam.jpg', type: '', size: 3_165_509 },
      { compress },
    )
    expect(compress).toHaveBeenCalled()
    expect(img.error).toBeUndefined()
    expect(img.ext).toBe('jpg')
    expect(img.contentType).toBe('image/jpeg')

    const pdf = await prepareBillFile(
      { name: 'bill.pdf', type: 'application/pdf', size: 120_000 },
      { compress },
    )
    expect(pdf.ext).toBe('pdf')
    expect(pdf.contentType).toBe('application/pdf')
  })

  it('rejects files that remain over the proxy body limit', async () => {
    const compress = vi.fn(async (file) => ({ ...file, size: PROXY_SAFE_BYTES + 1, type: 'image/jpeg' }))
    const out = await prepareBillFile(
      { name: 'huge.jpg', type: 'image/jpeg', size: 9_000_000 },
      { compress },
    )
    expect(out.error).toMatch(/too large/i)
  })
})

describe('uploadSparePartBill', () => {
  it('uploads to photos/spare-parts-bills and returns the public URL', async () => {
    const upload = vi.fn().mockResolvedValue({ error: null })
    const getPublicUrl = vi.fn().mockReturnValue({ data: { publicUrl: 'https://cdn.example/bill.jpg' } })
    const supabase = {
      storage: { from: vi.fn(() => ({ upload, getPublicUrl })) },
    }
    const url = await uploadSparePartBill(
      supabase,
      { name: 'bill.pdf', type: 'application/pdf', size: 20_000 },
      { compress: async (f) => f },
    )
    expect(url).toBe('https://cdn.example/bill.jpg')
    expect(supabase.storage.from).toHaveBeenCalledWith('photos')
    expect(upload.mock.calls[0][0]).toMatch(/^spare-parts-bills\/.+\.pdf$/)
    expect(upload.mock.calls[0][2]).toMatchObject({ contentType: 'application/pdf', upsert: false })
  })

  it('throws a readable error when storage returns an error', async () => {
    const supabase = {
      storage: {
        from: () => ({
          upload: vi.fn().mockResolvedValue({ error: { message: 'Failed to fetch' } }),
          getPublicUrl: vi.fn(),
        }),
      },
    }
    await expect(
      uploadSparePartBill(
        supabase,
        { name: 'bill.pdf', type: 'application/pdf', size: 20_000 },
        { compress: async (f) => f },
      ),
    ).rejects.toMatchObject({ message: 'Failed to fetch' })
  })
})
