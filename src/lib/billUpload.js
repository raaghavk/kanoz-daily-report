/**
 * Spare-parts bill upload helpers.
 *
 * Production bills go through the Vercel /supabase proxy on mobile data.
 * Uncompressed camera JPEGs (3MB+) can take >60s; the stock-in page used to
 * swallow the error as "Upload failed" with no retry, and a full-page spinner
 * hid the form if `plant` identity changed mid-upload.
 */

export const ALLOWED_BILL_MIMES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]

export const MAX_BILL_BYTES = 10 * 1024 * 1024
/** Stay under Vercel's ~4.5MB request body limit for the /supabase rewrite. */
export const PROXY_SAFE_BYTES = 4 * 1024 * 1024
export const LOAD_TIMEOUT_MS = 20000
export const UPLOAD_TIMEOUT_MS = 60000

const EXT_TO_MIME = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
}

export function fileExtension(name) {
  const parts = String(name || '').split('.')
  return parts.length > 1 ? parts.pop().toLowerCase() : ''
}

/** Android camera captures often have an empty type or `image/jpg`. */
export function inferMimeType(file) {
  const raw = (file?.type || '').toLowerCase()
  if (raw === 'image/jpg') return 'image/jpeg'
  if (raw && raw !== 'application/octet-stream') return raw
  return EXT_TO_MIME[fileExtension(file?.name)] || ''
}

export function isAllowedBillFile(file) {
  return ALLOWED_BILL_MIMES.includes(inferMimeType(file))
}

function errorMessage(err) {
  if (err && typeof err === 'object' && 'message' in err) return String(err.message || '').trim()
  return String(err || '').trim()
}

export function describeUploadError(err) {
  const msg = errorMessage(err)
  const lower = msg.toLowerCase()
  if (!msg) return 'Upload failed. Check your connection and retry.'
  if (lower.includes('timeout') || lower.includes('timed out')) {
    return 'Upload timed out on a slow connection. Retry, or take a closer photo of the bill.'
  }
  if (lower.includes('too large') || lower.includes('maximum allowed size') || lower.includes('payload') || lower.includes('413')) {
    return 'File is too large to upload. Take a closer photo of the bill and retry.'
  }
  if (lower.includes('network') || lower.includes('fetch') || lower.includes('failed to fetch')) {
    return 'Network error while uploading. Check mobile data and retry.'
  }
  if (lower.includes('not allowed') || lower.includes('mime') || lower.includes('pdf or image')) {
    return msg
  }
  return msg.length > 140 ? 'Upload failed. Check your connection and retry.' : msg
}

export function describeSaveError(err) {
  const msg = errorMessage(err)
  if (!msg) return 'Failed to save purchase. Check your connection and retry.'
  const lower = msg.toLowerCase()
  if (lower.includes('network') || lower.includes('fetch') || lower.includes('timed out') || lower.includes('timeout')) {
    return 'Could not save — network error. The bill may already be uploaded; tap Confirm & Save again.'
  }
  return msg.length > 160 ? 'Failed to save purchase. Retry.' : msg
}

export function withTimeout(promise, ms, message) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

const MAX_WIDTH = 1600
const JPEG_QUALITY = 0.72

export function compressImageFile(file, { createImage, createCanvas } = {}) {
  const mime = inferMimeType(file)
  if (!mime.startsWith('image/') || mime === 'image/heic' || mime === 'image/heif') {
    return Promise.resolve(file)
  }
  const ImageCtor = createImage || (typeof window !== 'undefined' ? window.Image : null)
  const canvasFn = createCanvas || (() => document.createElement('canvas'))
  if (!ImageCtor) return Promise.resolve(file)

  return new Promise((resolve) => {
    const img = new ImageCtor()
    img.onload = () => {
      let { width, height } = img
      if (!width || !height) { resolve(file); return }
      if (width > MAX_WIDTH) {
        height = Math.round((height * MAX_WIDTH) / width)
        width = MAX_WIDTH
      }
      const canvas = canvasFn()
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) { resolve(file); return }
      ctx.drawImage(img, 0, 0, width, height)
      canvas.toBlob((blob) => resolve(blob || file), 'image/jpeg', JPEG_QUALITY)
    }
    img.onerror = () => resolve(file)
    img.src = URL.createObjectURL(file)
  })
}

export async function prepareBillFile(file, { compress = compressImageFile } = {}) {
  if (!file) return { error: 'No file selected' }
  if (!isAllowedBillFile(file)) {
    return { error: 'Only PDF or image files allowed' }
  }
  if (file.size > MAX_BILL_BYTES) {
    return { error: 'File must be under 10MB' }
  }
  const mime = inferMimeType(file)
  const isPdf = mime === 'application/pdf'
  const prepared = isPdf ? file : await compress(file)
  const contentType = isPdf ? 'application/pdf' : (inferMimeType(prepared) || 'image/jpeg')
  const size = prepared.size ?? prepared.byteLength ?? file.size
  if (size > PROXY_SAFE_BYTES) {
    return { error: 'Photo is still too large after compression. Take a closer photo of the bill.' }
  }
  const ext = isPdf ? 'pdf' : 'jpg'
  return { blob: prepared, contentType, ext }
}

export async function uploadSparePartBill(supabase, file, { timeoutMs = UPLOAD_TIMEOUT_MS, compress } = {}) {
  const prepared = await prepareBillFile(file, { compress })
  if (prepared.error) {
    const err = new Error(prepared.error)
    throw err
  }
  const fileName = `${Date.now()}_${Math.random().toString(36).slice(2)}.${prepared.ext}`
  const filePath = `spare-parts-bills/${fileName}`
  const upload = supabase.storage
    .from('photos')
    .upload(filePath, prepared.blob, {
      cacheControl: '3600',
      upsert: false,
      contentType: prepared.contentType,
    })
  const { error } = await withTimeout(
    upload,
    timeoutMs,
    'Upload timed out on a slow connection. Retry, or take a closer photo of the bill.',
  )
  if (error) throw error
  const { data: urlData } = supabase.storage.from('photos').getPublicUrl(filePath)
  return urlData.publicUrl
}
