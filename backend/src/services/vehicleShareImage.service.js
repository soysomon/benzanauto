import fs from 'node:fs/promises'
import sharp from 'sharp'
import { env } from '../config/env.js'
import { Vehicle } from '../models/Vehicle.js'
import { notFound } from '../utils/api-error.js'
import { isValidObjectId } from '../utils/object-id.js'
import { getAbsoluteUploadPath } from './storage.service.js'

// Formato recomendado por Facebook/WhatsApp/X para summary_large_image.
export const SHARE_IMAGE_WIDTH = 1200
export const SHARE_IMAGE_HEIGHT = 630

const REMOTE_FETCH_TIMEOUT_MS = 8_000
const REMOTE_MAX_BYTES = 15 * 1024 * 1024
const CACHE_MAX_ENTRIES = 40

const renderedCache = new Map()

function buildLookup(identifier) {
  const value = String(identifier).trim()
  return {
    status: 'published',
    $or: [
      { slug: value },
      ...(/^\d+$/.test(value) ? [{ legacyId: Number.parseInt(value, 10) }] : []),
      ...(isValidObjectId(value) ? [{ _id: value }] : []),
    ],
  }
}

function pickMainImage(vehicle) {
  const images = [...(vehicle.images ?? [])].sort((left, right) => left.order - right.order)
  return images.find((image) => image.url === vehicle.mainImage)
    ?? images.find((image) => image.isMain)
    ?? images[0]
    ?? null
}

async function readRemoteImage(url) {
  if (!/^https?:\/\//i.test(url)) return null

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REMOTE_FETCH_TIMEOUT_MS)
  try {
    const response = await fetch(url, { signal: controller.signal })
    if (!response.ok) return null
    const declared = Number(response.headers.get('content-length'))
    if (Number.isFinite(declared) && declared > REMOTE_MAX_BYTES) return null
    const buffer = Buffer.from(await response.arrayBuffer())
    return buffer.length > REMOTE_MAX_BYTES ? null : buffer
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function readSourceImage(image) {
  const storedPath = String(image.path ?? '')
  const isRemote = storedPath.startsWith('s3:') || storedPath.startsWith('external:')

  if (storedPath && !isRemote) {
    try {
      return await fs.readFile(getAbsoluteUploadPath(storedPath))
    } catch {
      // Si el archivo local no existe, intenta por URL pública.
    }
  }

  return readRemoteImage(image.url)
}

function remember(key, value) {
  renderedCache.delete(key)
  renderedCache.set(key, value)
  while (renderedCache.size > CACHE_MAX_ENTRIES) {
    renderedCache.delete(renderedCache.keys().next().value)
  }
}

/**
 * Genera (y cachea por versión del vehículo) la imagen social 1200x630 en
 * JPEG a partir de la foto principal. JPEG garantiza compatibilidad con
 * WhatsApp, Facebook, X, LinkedIn, Telegram e iMessage.
 */
export async function getVehicleShareImage(identifier) {
  const vehicle = await Vehicle.findOne(buildLookup(identifier), {
    slug: 1,
    mainImage: 1,
    images: 1,
    updatedAt: 1,
  }).lean()

  if (!vehicle) throw notFound('Vehiculo no encontrado.')

  const image = pickMainImage(vehicle)
  if (!image) throw notFound('El vehiculo no tiene imagen principal.')

  const version = `${vehicle.slug}:${image._id ?? image.url}:${new Date(vehicle.updatedAt ?? 0).getTime()}`
  const cached = renderedCache.get(version)
  if (cached) return cached

  const source = await readSourceImage(image)
  if (!source) throw notFound('No se pudo leer la imagen principal del vehiculo.')

  const buffer = await sharp(source, { limitInputPixels: env.SHARP_LIMIT_INPUT_PIXELS })
    .rotate()
    .resize({
      width: SHARE_IMAGE_WIDTH,
      height: SHARE_IMAGE_HEIGHT,
      fit: 'cover',
      position: 'attention',
    })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 82, mozjpeg: true, progressive: true })
    .toBuffer()

  const result = {
    buffer,
    etag: `"${Buffer.from(version).toString('base64url').slice(0, 60)}"`,
    lastModified: new Date(vehicle.updatedAt ?? Date.now()),
  }
  remember(version, result)
  return result
}
