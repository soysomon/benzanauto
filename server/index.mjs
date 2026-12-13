// Servidor de producción del frontend (sin dependencias).
//
// - Sirve el build de Vite (dist/) con caché e compresión adecuadas.
// - Fallback SPA: cualquier ruta sin archivo devuelve index.html.
// - Inserta en el HTML INICIAL los metadatos Open Graph / Twitter de cada
//   página. Para /vehiculo/:slug los obtiene de la API (marca, modelo, año,
//   precio, descripción e imagen), de modo que WhatsApp, Facebook, X, etc.
//   muestren la vista previa del vehículo sin ejecutar JavaScript.
// - /og/vehiculo/:slug.jpg entrega la imagen social 1200x630 desde el mismo
//   dominio del sitio.
//
// Variables: PORT, VITE_SITE_URL (dominio canónico), API_INTERNAL_URL o
// VITE_API_URL (backend), VITE_DEFAULT_OG_IMAGE, SEO_FETCH_TIMEOUT_MS.

import http from 'node:http'
import fs from 'node:fs/promises'
import path from 'node:path'
import zlib from 'node:zlib'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { STATIC_PUBLIC_ROUTES } from '../src/lib/seo.routes.js'
import {
  DEFAULT_OG_IMAGE_PATH,
  buildAbsoluteUrl,
  buildStaticSeo,
  buildVehicleSeo,
  injectSeoHead,
  normalizeAbsoluteUrl,
  renderSeoHead,
} from './seo-head.mjs'

const brotli = promisify(zlib.brotliCompress)
const gzip = promisify(zlib.gzip)

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
}

const COMPRESSIBLE = /^(text\/|application\/(json|xml|manifest\+json)|image\/svg\+xml)/
const VEHICLE_ROUTE = /^\/vehiculo\/([^/]+)\/?$/
const OG_IMAGE_ROUTE = /^\/og\/vehiculo\/([^/]+)\.jpg$/

function resolveApiBaseUrl(env) {
  const configured = normalizeAbsoluteUrl(env.API_INTERNAL_URL || env.VITE_API_URL || '')
  if (!configured) return ''
  return configured.endsWith('/api') ? configured : `${configured}/api`
}

function resolveSiteUrl(env) {
  return normalizeAbsoluteUrl(env.VITE_SITE_URL || '') || normalizeAbsoluteUrl(env.RAILWAY_PUBLIC_DOMAIN || '')
}

function siteUrlFromRequest(req) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim()
  if (!/^[a-z0-9.-]+(:\d+)?$/i.test(host)) return ''
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim()
    || (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? 'http' : 'https')
  return `${proto === 'http' ? 'http' : 'https'}://${host}`
}

function decodeSlug(raw) {
  try {
    const slug = decodeURIComponent(raw).trim()
    return slug && slug.length <= 220 && !/[/\\\0]/.test(slug) ? slug : ''
  } catch {
    return ''
  }
}

class TtlCache {
  constructor({ maxEntries = 300 } = {}) {
    this.maxEntries = maxEntries
    this.entries = new Map()
  }

  get(key) {
    const entry = this.entries.get(key)
    if (!entry) return undefined
    if (entry.expiresAt < Date.now()) {
      this.entries.delete(key)
      return undefined
    }
    return entry.value
  }

  set(key, value, ttlMs) {
    this.entries.delete(key)
    this.entries.set(key, { value, expiresAt: Date.now() + ttlMs })
    while (this.entries.size > this.maxEntries) {
      this.entries.delete(this.entries.keys().next().value)
    }
  }
}

export function createFrontendServer({
  distDir = fileURLToPath(new URL('../dist/', import.meta.url)),
  env = process.env,
  fetchImpl = globalThis.fetch,
  logger = console,
} = {}) {
  const apiBaseUrl = resolveApiBaseUrl(env)
  const configuredSiteUrl = resolveSiteUrl(env)
  const defaultImagePath = env.VITE_DEFAULT_OG_IMAGE?.trim() || DEFAULT_OG_IMAGE_PATH
  const fetchTimeoutMs = Number.parseInt(env.SEO_FETCH_TIMEOUT_MS ?? '', 10) || 2500
  const staticRoutes = new Map(STATIC_PUBLIC_ROUTES.map((route) => [route.path, route]))
  const shareCache = new TtlCache()
  const compressedCache = new Map()
  const distRoot = path.resolve(distDir)
  let templatePromise = null

  if (!apiBaseUrl) {
    logger.warn('[frontend-server] VITE_API_URL/API_INTERNAL_URL no definido: las vistas previas usarán los metadatos generales.')
  }

  function loadTemplate() {
    if (!templatePromise) {
      templatePromise = fs.readFile(path.join(distRoot, 'index.html'), 'utf8').catch((error) => {
        templatePromise = null
        throw error
      })
    }
    return templatePromise
  }

  async function fetchJson(url) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), fetchTimeoutMs)
    try {
      const response = await fetchImpl(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'BenzanFrontendSEO/1.0' },
        signal: controller.signal,
      })
      if (response.status === 404) return { notFound: true }
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return { data: await response.json() }
    } finally {
      clearTimeout(timer)
    }
  }

  async function getShareData(slug) {
    const cached = shareCache.get(slug)
    if (cached !== undefined) return cached

    if (!apiBaseUrl) return null

    try {
      const result = await fetchJson(`${apiBaseUrl}/vehicles/${encodeURIComponent(slug)}/share`)
      const value = result.notFound ? { notFound: true } : (result.data?.share ?? null)
      shareCache.set(slug, value, result.notFound ? 30_000 : 60_000)
      return value
    } catch (error) {
      // La página sigue funcionando con metadatos generales si la API falla.
      logger.warn(`[frontend-server] share metadata unavailable for "${slug}": ${error.message}`)
      shareCache.set(slug, null, 10_000)
      return null
    }
  }

  async function renderHtml(pathname, siteUrl) {
    const template = await loadTemplate()
    const vehicleMatch = pathname.match(VEHICLE_ROUTE)

    if (vehicleMatch) {
      const slug = decodeSlug(vehicleMatch[1])
      const share = slug ? await getShareData(slug) : { notFound: true }

      if (share && !share.notFound) {
        const version = share.updatedAt ? new Date(share.updatedAt).getTime() : ''
        const imageUrl = share.image
          ? buildAbsoluteUrl(`/og/vehiculo/${encodeURIComponent(share.slug)}.jpg${version ? `?v=${version}` : ''}`, siteUrl)
          : ''
        const seo = buildVehicleSeo(share, { siteUrl, imageUrl })
        return { status: 200, html: injectSeoHead(template, renderSeoHead(seo, { siteUrl, defaultImagePath })) }
      }

      if (share?.notFound) {
        const seo = buildStaticSeo({ title: 'Vehículo no disponible', description: 'La unidad que buscas ya no está publicada. Explora el inventario actualizado de Benzan Auto Import.' }, { siteUrl, pathname: '/inventario' })
        return { status: 404, html: injectSeoHead(template, renderSeoHead(seo, { siteUrl, defaultImagePath, noIndex: true })) }
      }
    }

    const normalizedPath = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
    const route = staticRoutes.get(normalizedPath)
    const isAdmin = normalizedPath.startsWith('/admin') || normalizedPath === '/dashboard' || normalizedPath === '/login'
    const seo = buildStaticSeo(route, { siteUrl, pathname: route ? normalizedPath : '/' })
    return { status: 200, html: injectSeoHead(template, renderSeoHead(seo, { siteUrl, defaultImagePath, noIndex: isAdmin })) }
  }

  async function maybeCompress(req, key, body, contentType) {
    if (!COMPRESSIBLE.test(contentType) || body.length < 1024) return { body, encoding: null }
    const accept = String(req.headers['accept-encoding'] || '')
    const encoding = /\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : null
    if (!encoding) return { body, encoding: null }

    const cacheKey = key ? `${encoding}:${key}` : null
    if (cacheKey && compressedCache.has(cacheKey)) return { body: compressedCache.get(cacheKey), encoding }

    const compressed = encoding === 'br'
      ? await brotli(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: key ? 9 : 5 } })
      : await gzip(body)
    if (cacheKey) compressedCache.set(cacheKey, compressed)
    return { body: compressed, encoding }
  }

  async function send(req, res, { status = 200, body, contentType, cacheControl, cacheKey = null, extraHeaders = {} }) {
    const { body: payload, encoding } = await maybeCompress(req, cacheKey, body, contentType)
    const headers = {
      'Content-Type': contentType,
      'Content-Length': payload.length,
      'Cache-Control': cacheControl,
      Vary: 'Accept-Encoding',
      ...extraHeaders,
    }
    if (encoding) headers['Content-Encoding'] = encoding
    res.writeHead(status, headers)
    res.end(req.method === 'HEAD' ? undefined : payload)
  }

  async function serveStatic(req, res, pathname) {
    let decoded
    try {
      decoded = decodeURIComponent(pathname)
    } catch {
      return false
    }
    if (decoded.includes('\0')) return false

    const filePath = path.resolve(distRoot, `.${decoded}`)
    if (filePath !== distRoot && !filePath.startsWith(`${distRoot}${path.sep}`)) return false
    if (path.basename(filePath) === 'index.html') return false

    let stat
    try {
      stat = await fs.stat(filePath)
    } catch {
      return false
    }
    if (!stat.isFile()) return false

    const contentType = MIME_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream'
    const isHashedAsset = decoded.startsWith('/assets/')
    const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`

    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag })
      res.end()
      return true
    }

    const body = await fs.readFile(filePath)
    await send(req, res, {
      body,
      contentType,
      cacheControl: isHashedAsset ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
      cacheKey: `${filePath}:${etag}`,
      extraHeaders: { ETag: etag },
    })
    return true
  }

  async function proxyShareImage(req, res, slug) {
    const fallback = buildAbsoluteUrl(defaultImagePath, configuredSiteUrl || siteUrlFromRequest(req))
    if (!apiBaseUrl || !slug) {
      res.writeHead(302, { Location: fallback, 'Cache-Control': 'public, max-age=300' })
      return res.end()
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 10_000)
    try {
      const upstream = await fetchImpl(`${apiBaseUrl}/vehicles/${encodeURIComponent(slug)}/share-image`, {
        headers: {
          'User-Agent': 'BenzanFrontendSEO/1.0',
          ...(req.headers['if-none-match'] ? { 'If-None-Match': req.headers['if-none-match'] } : {}),
        },
        signal: controller.signal,
      })

      if (upstream.status === 304) {
        res.writeHead(304, { ETag: upstream.headers.get('etag') ?? '' })
        return res.end()
      }

      if (!upstream.ok) {
        res.writeHead(302, { Location: fallback, 'Cache-Control': 'public, max-age=300' })
        return res.end()
      }

      const body = Buffer.from(await upstream.arrayBuffer())
      res.writeHead(200, {
        'Content-Type': 'image/jpeg',
        'Content-Length': body.length,
        'Cache-Control': upstream.headers.get('cache-control') ?? 'public, max-age=3600',
        ...(upstream.headers.get('etag') ? { ETag: upstream.headers.get('etag') } : {}),
        ...(upstream.headers.get('last-modified') ? { 'Last-Modified': upstream.headers.get('last-modified') } : {}),
      })
      return res.end(req.method === 'HEAD' ? undefined : body)
    } catch (error) {
      logger.warn(`[frontend-server] share image unavailable for "${slug}": ${error.message}`)
      res.writeHead(302, { Location: fallback, 'Cache-Control': 'no-store' })
      return res.end()
    } finally {
      clearTimeout(timer)
    }
  }

  async function handle(req, res) {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.setHeader('X-Frame-Options', 'SAMEORIGIN')

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' })
      return res.end('Method Not Allowed')
    }

    const url = new URL(req.url ?? '/', 'http://localhost')
    const { pathname } = url

    if (pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
      return res.end('ok')
    }

    const ogMatch = pathname.match(OG_IMAGE_ROUTE)
    if (ogMatch) return proxyShareImage(req, res, decodeSlug(ogMatch[1]))

    if (await serveStatic(req, res, pathname)) return undefined

    // Archivos inexistentes con extensión (p. ej. /assets/x.js) no deben
    // devolver la SPA: un 404 real evita errores de MIME en el navegador.
    if (/\.[a-z0-9]{1,8}$/i.test(pathname)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
      return res.end('Not Found')
    }

    const siteUrl = configuredSiteUrl || siteUrlFromRequest(req)
    const { status, html } = await renderHtml(pathname, siteUrl)
    return send(req, res, {
      status,
      body: Buffer.from(html, 'utf8'),
      contentType: 'text/html; charset=utf-8',
      cacheControl: 'no-cache',
    })
  }

  return http.createServer((req, res) => {
    handle(req, res).catch((error) => {
      logger.error(`[frontend-server] ${req.method} ${req.url} failed: ${error.stack ?? error.message}`)
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
      }
      res.end('Internal Server Error')
    })
  })
}

const isEntryPoint = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isEntryPoint) {
  const port = Number.parseInt(process.env.PORT ?? '', 10) || 4173
  const server = createFrontendServer()
  server.listen(port, '0.0.0.0', () => {
    console.log(`[frontend-server] Benzan Auto Import listo en http://0.0.0.0:${port}`)
  })

  const shutdown = () => server.close(() => process.exit(0))
  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}
