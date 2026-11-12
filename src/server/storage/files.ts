import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import {
  MAX_IMAGE_BYTES,
  MAX_PDF_BYTES,
  PDF_ALLOWED_FILE_KINDS,
  type FileKind,
} from '@/lib/validation/verification'
import { ValidationError } from '../services/errors'
import { getPrivateStorageRoot, resolvePrivateStoragePath } from './paths'

export type DetectedFileType =
  | { mimeType: 'image/jpeg'; ext: 'jpg'; isImage: true }
  | { mimeType: 'image/png'; ext: 'png'; isImage: true }
  | { mimeType: 'image/webp'; ext: 'webp'; isImage: true }
  | { mimeType: 'application/pdf'; ext: 'pdf'; isImage: false }

const BLOCKED_EXTENSIONS = new Set([
  '.svg',
  '.svgz',
  '.html',
  '.htm',
  '.js',
  '.mjs',
  '.cjs',
  '.exe',
  '.dll',
  '.bat',
  '.cmd',
  '.sh',
  '.ps1',
  '.php',
  '.py',
])

const ALLOWED_EXTENSIONS_BY_MIME: Record<DetectedFileType['mimeType'], ReadonlySet<string>> = {
  'image/jpeg': new Set(['.jpg', '.jpeg']),
  'image/png': new Set(['.png']),
  'image/webp': new Set(['.webp']),
  'application/pdf': new Set(['.pdf']),
}

export function sanitizeDisplayFilename(rawName: string): string {
  const base = path.basename(rawName || 'upload')
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/_{2,}/g, '_')
  return (cleaned || 'upload').slice(0, 120)
}

/**
 * Inspect magic bytes directly on the server; never trust client MIME headers.
 */
export function detectFileTypeFromBytes(buffer: Buffer): DetectedFileType | null {
  if (buffer.length < 12) return null

  // Reject SVG / XML / HTML payloads explicitly even if disguised.
  const headText = buffer.subarray(0, 512).toString('utf8').trimStart().toLowerCase()
  if (
    headText.startsWith('<svg') ||
    headText.startsWith('<?xml') ||
    headText.startsWith('<!doctype html') ||
    headText.startsWith('<html')
  ) {
    return null
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg', isImage: true }
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png', isImage: true }
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: 'webp', isImage: true }
  }

  // PDF: %PDF-
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { mimeType: 'application/pdf', ext: 'pdf', isImage: false }
  }

  return null
}

export interface ProcessedPrivateFile {
  storageKey: string
  originalNameSanitized: string
  mimeType: DetectedFileType['mimeType']
  sizeBytes: number
}

/**
 * Validate, re-encode images with Sharp (stripping EXIF/GPS metadata),
 * and write bytes under a random UUID filename in PRIVATE_STORAGE_DIR.
 */
export async function processAndStorePrivateFile(params: {
  kind: FileKind
  originalFilename: string
  buffer: Buffer
}): Promise<ProcessedPrivateFile> {
  const { kind, originalFilename, buffer } = params
  if (buffer.length === 0) {
    throw new ValidationError('Uploaded file is empty.')
  }

  const extLower = path.extname(originalFilename || '').toLowerCase()
  if (BLOCKED_EXTENSIONS.has(extLower)) {
    throw new ValidationError('Unsupported or unsafe file extension.')
  }

  const detected = detectFileTypeFromBytes(buffer)
  if (!detected) {
    throw new ValidationError('Unsupported file format. Upload a valid JPEG, PNG, or WebP image.')
  }

  if (extLower && !ALLOWED_EXTENSIONS_BY_MIME[detected.mimeType].has(extLower)) {
    throw new ValidationError('File extension does not match file contents.')
  }

  if (!detected.isImage && !PDF_ALLOWED_FILE_KINDS.has(kind)) {
    throw new ValidationError('PDF files are not allowed for this upload type. Use JPEG, PNG, or WebP.')
  }

  const maxBytes = detected.isImage ? MAX_IMAGE_BYTES : MAX_PDF_BYTES
  if (buffer.length > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024))
    throw new ValidationError(`File exceeds the ${limitMb} MB size limit.`)
  }

  let outputBuffer: Buffer
  if (detected.isImage) {
    try {
      // Auto-orient from EXIF before re-encoding; omitting .withMetadata() strips all EXIF/GPS tags.
      const pipeline = sharp(buffer, { limitInputPixels: 25_000_000 }).rotate()
      if (detected.mimeType === 'image/jpeg') {
        outputBuffer = await pipeline.jpeg({ quality: 88, mozjpeg: true }).toBuffer()
      } else if (detected.mimeType === 'image/png') {
        outputBuffer = await pipeline.png({ compressionLevel: 9 }).toBuffer()
      } else {
        outputBuffer = await pipeline.webp({ quality: 88 }).toBuffer()
      }
    } catch {
      throw new ValidationError('Image could not be decoded. Upload a valid JPEG, PNG, or WebP file.')
    }
  } else {
    outputBuffer = buffer
  }

  const storageKey = `${crypto.randomUUID()}.${detected.ext}`
  const destinationPath = resolvePrivateStoragePath(storageKey)
  await fs.mkdir(getPrivateStorageRoot(), { recursive: true })
  await fs.writeFile(destinationPath, outputBuffer, { mode: 0o600 })

  return {
    storageKey,
    originalNameSanitized: sanitizeDisplayFilename(originalFilename),
    mimeType: detected.mimeType,
    sizeBytes: outputBuffer.length,
  }
}

export async function readPrivateFileBytes(storageKey: string): Promise<Buffer> {
  const fullPath = resolvePrivateStoragePath(storageKey)
  return fs.readFile(fullPath)
}

export async function deletePrivateFileBytes(storageKey: string): Promise<void> {
  const fullPath = resolvePrivateStoragePath(storageKey)
  await fs.unlink(fullPath).catch(() => undefined)
}

export type ImageVariant = 'thumb' | 'medium' | 'large'

const VARIANT_MAX_WIDTH: Record<ImageVariant, number> = {
  thumb: 420,
  medium: 960,
  large: 1600,
}

/**
 * Resize an authorized image buffer on demand into thumb/medium/large variants.
 * Returns original bytes untouched for non-image MIME types (e.g. PDF).
 */
export async function resizeImageVariant(
  buffer: Buffer,
  mimeType: string,
  variant?: ImageVariant | null,
): Promise<Buffer> {
  if (!variant || !(variant in VARIANT_MAX_WIDTH)) {
    return buffer
  }
  if (!mimeType.startsWith('image/')) {
    return buffer
  }

  const pipeline = sharp(buffer, { limitInputPixels: 25_000_000 }).resize({
    width: VARIANT_MAX_WIDTH[variant],
    withoutEnlargement: true,
  })

  if (mimeType === 'image/jpeg') {
    return pipeline.jpeg({ quality: 82 }).toBuffer()
  }
  if (mimeType === 'image/png') {
    return pipeline.png().toBuffer()
  }
  if (mimeType === 'image/webp') {
    return pipeline.webp({ quality: 82 }).toBuffer()
  }
  return buffer
}

/**
 * Verify an already-stored image can still be decoded cleanly by Sharp
 * (used by the simulated identity pre-check).
 */
export async function canDecodeStoredImage(storageKey: string): Promise<boolean> {
  try {
    const buf = await readPrivateFileBytes(storageKey)
    const meta = await sharp(buf, { limitInputPixels: 25_000_000 }).metadata()
    return Boolean(meta.width && meta.height)
  } catch {
    return false
  }
}
