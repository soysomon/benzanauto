import crypto from 'node:crypto'
import path from 'node:path'
import sharp from 'sharp'
import { env } from '../config/env.js'
import { badRequest } from '../utils/api-error.js'
import { normalizeCatalogKey } from '../utils/catalog-name.js'
import { logger } from '../utils/logger.js'
import { MAX_SVG_BYTES, SvgValidationError, sanitizeAndOptimizeSvg } from '../utils/svg-sanitizer.js'
import { recordAuditLog } from './audit.service.js'
import { askGeminiJson, isGeminiAvailable, isGeminiConfigured } from './gemini.service.js'
import { removeUploadFile, storeUploadFile } from './storage.service.js'
import { findBrandOrFail, getAdminBrand, invalidateCatalogCache } from './vehicleCatalog.service.js'

const logoLogger = logger.child({ scope: 'brand_logo' })

const SIMPLE_ICONS_BASE = 'https://cdn.jsdelivr.net/npm/simple-icons@16/icons'
const WIKIMEDIA_API = 'https://commons.wikimedia.org/w/api.php'
const FETCH_TIMEOUT_MS = 6_000
const RASTER_LOGO_MAX_SIZE = 512
const MAX_CANDIDATES = 8
const USER_AGENT = 'BenzanAutoCatalog/1.0 (vehicle brand logo lookup)'

// Únicos orígenes desde los que el servidor descarga logos: evita SSRF.
const ALLOWED_IMPORT_SOURCES = [
  { host: 'cdn.jsdelivr.net', pathPrefix: '/npm/simple-icons@', source: 'simple-icons' },
  { host: 'upload.wikimedia.org', pathPrefix: '/wikipedia/commons/', source: 'wikimedia' },
]

const RASTER_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])

// ── Persistencia ──────────────────────────────────────────────────────────

async function persistBrandLogo(brand, { buffer, mimeType, width = null, height = null, source, sourceUrl = '', license = '' }) {
  const extension = mimeType === 'image/svg+xml' ? 'svg' : 'webp'
  const filename = `${Date.now()}-${crypto.randomUUID()}.${extension}`
  const relativePath = path.posix.join('brands', brand.id, filename)
  const stored = await storeUploadFile(relativePath, buffer, { contentType: mimeType })

  const previousPath = brand.logo?.path ?? ''
  brand.logo = {
    url: stored.url,
    path: stored.path,
    mimeType,
    width,
    height,
    size: buffer.length,
    source,
    sourceUrl,
    license,
  }
  await brand.save()
  invalidateCatalogCache()

  if (previousPath && previousPath !== stored.path) {
    await removeUploadFile(previousPath).catch((error) => {
      logoLogger.warn('brand_logo_previous_cleanup_failed', { brandId: brand.id, error: error.message })
    })
  }
}

function readSvgViewBox(buffer) {
  const match = buffer.toString('utf8').match(/viewBox="([^"]+)"/)
  if (!match) return { width: null, height: null }
  const [, , width, height] = match[1].split(/[\s,]+/).map(Number)
  return {
    width: Number.isFinite(width) ? Math.round(width) : null,
    height: Number.isFinite(height) ? Math.round(height) : null,
  }
}

function toSvgBuffer(buffer) {
  try {
    return sanitizeAndOptimizeSvg(buffer)
  } catch (error) {
    if (error instanceof SvgValidationError) throw badRequest(error.message)
    throw error
  }
}

async function toRasterLogo(buffer) {
  try {
    const { data, info } = await sharp(buffer, { limitInputPixels: env.SHARP_LIMIT_INPUT_PIXELS })
      .rotate()
      .trim({ threshold: 1 })
      .resize({ width: RASTER_LOGO_MAX_SIZE, height: RASTER_LOGO_MAX_SIZE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 90, alphaQuality: 100, effort: 5 })
      .toBuffer({ resolveWithObject: true })
    return { data, width: info.width, height: info.height }
  } catch {
    throw badRequest('No se pudo procesar la imagen del logo. Usa un SVG, PNG, JPG o WebP válido.')
  }
}

// ── Carga manual ──────────────────────────────────────────────────────────

export async function uploadBrandLogo(brandId, file, actor, context = {}) {
  if (!file?.buffer?.length) throw badRequest('Selecciona un archivo para el logo.')

  const brand = await findBrandOrFail(brandId)
  const isSvg = file.mimetype === 'image/svg+xml' || /\.svg$/i.test(file.originalname ?? '')

  if (isSvg) {
    const svg = toSvgBuffer(file.buffer)
    await persistBrandLogo(brand, { buffer: svg, mimeType: 'image/svg+xml', ...readSvgViewBox(svg), source: 'upload' })
  } else if (RASTER_MIME_TYPES.has(file.mimetype)) {
    const raster = await toRasterLogo(file.buffer)
    await persistBrandLogo(brand, {
      buffer: raster.data,
      mimeType: 'image/webp',
      width: raster.width,
      height: raster.height,
      source: 'upload',
    })
  } else {
    throw badRequest('Formato no permitido. Usa SVG, PNG, JPG o WebP.')
  }

  await recordAuditLog({
    actorId: actor?.id ?? null,
    actorRole: actor?.role ?? null,
    action: 'vehicle_brand_logo_uploaded',
    ip: context.ipAddress,
    userAgent: context.userAgent,
    metadata: { brandId: brand.id, mimeType: brand.logo.mimeType, size: brand.logo.size },
  })

  return getAdminBrand(brand.id)
}

export async function removeBrandLogo(brandId, actor, context = {}) {
  const brand = await findBrandOrFail(brandId)
  if (!brand.logo?.path) throw badRequest('La marca no tiene logo para eliminar.')

  const previousPath = brand.logo.path
  brand.logo = null
  await brand.save()
  invalidateCatalogCache()
  await removeUploadFile(previousPath).catch((error) => {
    logoLogger.warn('brand_logo_cleanup_failed', { brandId: brand.id, error: error.message })
  })

  await recordAuditLog({
    actorId: actor?.id ?? null,
    actorRole: actor?.role ?? null,
    action: 'vehicle_brand_logo_removed',
    ip: context.ipAddress,
    userAgent: context.userAgent,
    metadata: { brandId: brand.id },
  })

  return getAdminBrand(brand.id)
}

// ── Descargas seguras ─────────────────────────────────────────────────────

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    return await fetch(url, {
      ...options,
      redirect: 'error',
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, ...(options.headers ?? {}) },
    })
  } finally {
    clearTimeout(timer)
  }
}

async function readLimitedBody(response, maxBytes) {
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw badRequest('El archivo remoto supera el tamaño permitido.')
  }

  const reader = response.body.getReader()
  const chunks = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.length
    if (total > maxBytes) {
      await reader.cancel()
      throw badRequest('El archivo remoto supera el tamaño permitido.')
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)))
}

export function resolveAllowedLogoSource(rawUrl) {
  let url
  try {
    url = new URL(String(rawUrl ?? ''))
  } catch {
    return null
  }

  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null
  if (!/\.svg$/i.test(url.pathname)) return null

  const match = ALLOWED_IMPORT_SOURCES.find((entry) => url.hostname === entry.host && url.pathname.startsWith(entry.pathPrefix))
  if (!match) return null

  return { url: `${url.origin}${url.pathname}`, source: match.source }
}

// ── Búsqueda de candidatos ────────────────────────────────────────────────

export function buildSimpleIconsSlugs(brandName) {
  const base = String(brandName ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\+/g, 'plus')
    .replace(/&/g, 'and')
    .replace(/\./g, 'dot')

  const full = base.replace(/[^a-z0-9]/g, '')
  const firstWord = base.split(/[\s-]+/)[0]?.replace(/[^a-z0-9]/g, '') ?? ''
  return [...new Set([full, firstWord].filter((slug) => slug.length >= 2))]
}

async function findSimpleIconsCandidates(brandName) {
  const results = await Promise.all(buildSimpleIconsSlugs(brandName).map(async (slug) => {
    const url = `${SIMPLE_ICONS_BASE}/${slug}.svg`
    try {
      const response = await fetchWithTimeout(url, { method: 'HEAD' })
      if (!response.ok) return null
      return {
        id: `simple-icons:${slug}`,
        source: 'simple-icons',
        title: `${brandName} — Simple Icons (${slug})`,
        url,
        previewUrl: url,
        license: 'CC0 1.0 (Simple Icons)',
        description: 'Versión monocromática optimizada del logotipo oficial.',
      }
    } catch {
      return null
    }
  }))

  return results.filter(Boolean)
}

function stripHtml(value) {
  return String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240)
}

async function findWikimediaCandidates(brandName) {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch: `${brandName} logo filemime:image/svg+xml`,
    gsrlimit: '10',
    prop: 'imageinfo',
    iiprop: 'url|mime|size|extmetadata',
    iiextmetadatafilter: 'LicenseShortName|ImageDescription',
    iiurlwidth: '256',
  })

  try {
    const response = await fetchWithTimeout(`${WIKIMEDIA_API}?${params}`)
    if (!response.ok) return []
    const data = await response.json()

    return Object.values(data?.query?.pages ?? {})
      .sort((left, right) => (left.index ?? 0) - (right.index ?? 0))
      .map((page) => {
        const info = page.imageinfo?.[0]
        if (!info || info.mime !== 'image/svg+xml' || info.size > MAX_SVG_BYTES) return null
        const allowed = resolveAllowedLogoSource(info.url)
        if (!allowed) return null

        return {
          id: `wikimedia:${page.pageid}`,
          source: 'wikimedia',
          title: String(page.title ?? '').replace(/^File:/, ''),
          url: allowed.url,
          previewUrl: info.thumburl || allowed.url,
          license: info.extmetadata?.LicenseShortName?.value ?? '',
          description: stripHtml(info.extmetadata?.ImageDescription?.value),
        }
      })
      .filter(Boolean)
  } catch {
    return []
  }
}

const OUTDATED_PATTERN = /\b(old|former|historic|vintage|classic|19\d\d|200\d|201[0-5]|antiguo|retro)\b/i
const OFF_TOPIC_PATTERN = /\b(team|racing|f1|motorsport|dealer|dealership|club|museum|flag|map|bank|financial|finance|insurance|leasing|mobility|service|services|tsusho|industries|boshoku|stadium|arena|tires?|motorcycles?|division|foundation|group)\b/i

export function scoreLogoCandidate(brandName, candidate) {
  const brandKey = normalizeCatalogKey(brandName)
  const titleKey = normalizeCatalogKey(candidate.title)
  let score = 0

  if (candidate.source === 'simple-icons') score += 45
  if (titleKey.includes(brandKey)) score += 30
  if (/logo/i.test(candidate.title)) score += 15
  if (/(emblem|symbol|badge)/i.test(candidate.title)) score += 5
  if (OUTDATED_PATTERN.test(candidate.title)) score -= 30
  if (OFF_TOPIC_PATTERN.test(candidate.title)) score -= 35
  if (/public domain|cc0|pd/i.test(candidate.license)) score += 5

  return score
}

async function rankWithAi(brandName, candidates) {
  const prompt = JSON.stringify({
    brand: brandName,
    candidates: candidates.map(({ id, source, title, license, description }) => ({ id, source, title, license, description })),
  })

  const systemPrompt = [
    'Eres un asistente de catálogo para un concesionario de vehículos en República Dominicana.',
    'Recibes una marca automotriz y archivos SVG candidatos (Wikimedia Commons o Simple Icons).',
    'Ordena los candidatos según la probabilidad de ser el logotipo OFICIAL y VIGENTE de la marca de vehículos',
    '(no equipos de carreras, divisiones, concesionarios, versiones históricas ni otras empresas homónimas).',
    'Responde SOLO JSON con la forma {"ranking":[{"id":"...","score":0-100,"reason":"motivo breve en español"}]}.',
    'Incluye solo ids recibidos. Score 0 para candidatos que no correspondan a la marca.',
  ].join(' ')

  const response = await askGeminiJson({ prompt, systemPrompt, timeoutMs: 6_000 })
  const ranking = Array.isArray(response?.ranking) ? response.ranking : []
  const byId = new Map(ranking
    .filter((entry) => typeof entry?.id === 'string' && Number.isFinite(Number(entry.score)))
    .map((entry) => [entry.id, { score: Number(entry.score), reason: String(entry.reason ?? '').slice(0, 200) }]))

  if (byId.size === 0) throw new Error('Respuesta de IA sin ranking utilizable.')
  return byId
}

/**
 * Busca logotipos SVG de la marca en fuentes abiertas y los ordena con IA
 * (Gemini) cuando está configurada; si no, con un ranking heurístico. Nunca
 * guarda nada: el administrador elige el candidato y confirma la importación.
 */
export async function findBrandLogoCandidates(brandId) {
  const brand = await findBrandOrFail(brandId)
  const [simpleIcons, wikimedia] = await Promise.all([
    findSimpleIconsCandidates(brand.name),
    findWikimediaCandidates(brand.name),
  ])

  let candidates = [...simpleIcons, ...wikimedia]
    .map((candidate) => ({ ...candidate, score: scoreLogoCandidate(brand.name, candidate), reason: '' }))

  let ranking = 'heuristic'
  if (candidates.length > 1 && isGeminiConfigured() && isGeminiAvailable()) {
    try {
      const aiScores = await rankWithAi(brand.name, candidates)
      candidates = candidates.map((candidate) => {
        const ai = aiScores.get(candidate.id)
        return ai ? { ...candidate, score: ai.score, reason: ai.reason } : { ...candidate, score: Math.min(candidate.score, 10) }
      })
      ranking = 'ai'
    } catch (error) {
      logoLogger.warn('brand_logo_ai_ranking_failed', { brandId: brand.id, error: error.message })
    }
  }

  candidates = candidates
    .filter((candidate) => candidate.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, MAX_CANDIDATES)
    .map((candidate, index) => ({ ...candidate, recommended: index === 0 }))

  return { brandId: brand.id, brandName: brand.name, ranking, candidates }
}

export async function importBrandLogoFromSource(brandId, { url: rawUrl, license = '' }, actor, context = {}) {
  const brand = await findBrandOrFail(brandId)
  const allowed = resolveAllowedLogoSource(rawUrl)
  if (!allowed) {
    throw badRequest('Origen de logo no permitido. Solo se aceptan SVG de Wikimedia Commons o Simple Icons.')
  }

  let buffer
  try {
    const response = await fetchWithTimeout(allowed.url)
    if (!response.ok) throw badRequest('No se pudo descargar el logo seleccionado.')
    buffer = await readLimitedBody(response, MAX_SVG_BYTES)
  } catch (error) {
    if (error?.statusCode) throw error
    throw badRequest('No se pudo descargar el logo seleccionado. Intenta de nuevo.')
  }

  const svg = toSvgBuffer(buffer)
  await persistBrandLogo(brand, {
    buffer: svg,
    mimeType: 'image/svg+xml',
    ...readSvgViewBox(svg),
    source: allowed.source,
    sourceUrl: allowed.url,
    license: String(license ?? '').slice(0, 160),
  })

  await recordAuditLog({
    actorId: actor?.id ?? null,
    actorRole: actor?.role ?? null,
    action: 'vehicle_brand_logo_imported',
    ip: context.ipAddress,
    userAgent: context.userAgent,
    metadata: { brandId: brand.id, source: allowed.source, sourceUrl: allowed.url, size: svg.length },
  })

  return getAdminBrand(brand.id)
}
