import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createFrontendServer } from './index.mjs'
import { buildVehicleSeo, escapeHtml, formatVehiclePrice, injectSeoHead, renderSeoHead } from './seo-head.mjs'

const TEMPLATE = `<!doctype html><html lang="es"><head>
    <meta charset="UTF-8" />
    <!-- seo:start: reemplazado por el servidor -->
    <meta property="og:title" content="Benzan Auto Import" />
    <meta property="og:image" content="/images/banner-desktop.webp" />
    <title>Benzan Auto Import</title>
    <!-- seo:end -->
    <script type="module" src="/assets/index-abc123.js"></script>
  </head><body><div id="root"></div></body></html>`

const SHARE = {
  slug: 'toyota-land-cruiser-2024',
  title: 'Toyota Land Cruiser 2024',
  brand: 'Toyota',
  model: 'Land Cruiser',
  year: 2024,
  price: 98500,
  currency: 'USD',
  mileage: 0,
  condition: 'Nuevo',
  transmission: 'Automático',
  fuelType: 'Diesel',
  description: 'Unidad 0 km con garantía oficial, asientos en piel y cámara 360. <script>alert(1)</script>',
  seoDescription: '',
  image: { url: 'https://cdn.example.com/vehicles/1/main.webp', width: 1600, height: 1200 },
  updatedAt: '2026-12-01T10:00:00.000Z',
}

let distDir
let server
let baseUrl
const apiCalls = []

function fakeFetch(url) {
  apiCalls.push(String(url))
  if (String(url).endsWith('/vehicles/toyota-land-cruiser-2024/share')) {
    return Promise.resolve(new Response(JSON.stringify({ share: SHARE }), { status: 200, headers: { 'content-type': 'application/json' } }))
  }
  if (String(url).endsWith('/vehicles/toyota-land-cruiser-2024/share-image')) {
    return Promise.resolve(new Response(Buffer.from([0xff, 0xd8, 0xff, 0xd9]), {
      status: 200,
      headers: { 'content-type': 'image/jpeg', etag: '"v1"', 'cache-control': 'public, max-age=3600' },
    }))
  }
  if (String(url).includes('/vehicles/api-caida/')) {
    return Promise.reject(new Error('ECONNREFUSED'))
  }
  return Promise.resolve(new Response(JSON.stringify({ error: { code: 'NOT_FOUND' } }), { status: 404 }))
}

before(async () => {
  distDir = await fs.mkdtemp(path.join(os.tmpdir(), 'benzan-dist-'))
  await fs.mkdir(path.join(distDir, 'assets'))
  await fs.mkdir(path.join(distDir, 'images'))
  await fs.writeFile(path.join(distDir, 'index.html'), TEMPLATE)
  await fs.writeFile(path.join(distDir, 'assets', 'index-abc123.js'), 'console.log("app");'.repeat(200))
  await fs.writeFile(path.join(distDir, 'robots.txt'), 'User-agent: *')
  await fs.writeFile(path.join(os.tmpdir(), 'secret.txt'), 'no')

  server = createFrontendServer({
    distDir,
    env: { VITE_SITE_URL: 'https://benzanautoimport.com', VITE_API_URL: 'https://api.example.com' },
    fetchImpl: fakeFetch,
    logger: { warn() {}, error() {} },
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await new Promise((resolve) => server.close(resolve))
  await fs.rm(distDir, { recursive: true, force: true })
})

function readMeta(html, attribute, key) {
  const match = html.match(new RegExp(`<meta ${attribute}="${key.replace(/[:]/g, '\\:')}" content="([^"]*)"`))
  return match?.[1] ?? null
}

test('formatea precios y escapa HTML', () => {
  assert.equal(formatVehiclePrice(98500, 'USD'), 'US$98,500')
  assert.equal(formatVehiclePrice(2500000, 'DOP'), 'RD$2,500,000')
  assert.equal(formatVehiclePrice(0, 'USD'), '')
  assert.equal(escapeHtml('"><script>'), '&quot;&gt;&lt;script&gt;')
})

test('vehículo: el HTML inicial trae imagen, marca, modelo, año, precio, descripción y URL', async () => {
  const response = await fetch(`${baseUrl}/vehiculo/toyota-land-cruiser-2024`)
  assert.equal(response.status, 200)
  const html = await response.text()

  assert.equal(readMeta(html, 'property', 'og:title'), 'Toyota Land Cruiser 2024 — US$98,500')
  assert.equal(readMeta(html, 'property', 'og:type'), 'product')
  assert.equal(readMeta(html, 'property', 'og:url'), 'https://benzanautoimport.com/vehiculo/toyota-land-cruiser-2024')
  assert.equal(
    readMeta(html, 'property', 'og:image'),
    `https://benzanautoimport.com/og/vehiculo/toyota-land-cruiser-2024.jpg?v=${Date.parse(SHARE.updatedAt)}`,
  )
  assert.equal(readMeta(html, 'property', 'og:image:width'), '1200')
  assert.equal(readMeta(html, 'property', 'og:image:height'), '630')
  assert.equal(readMeta(html, 'property', 'product:price:amount'), '98500')
  assert.equal(readMeta(html, 'property', 'product:price:currency'), 'USD')
  assert.equal(readMeta(html, 'name', 'twitter:card'), 'summary_large_image')
  assert.equal(readMeta(html, 'name', 'twitter:data1'), 'US$98,500')
  assert.equal(readMeta(html, 'name', 'twitter:data2'), '2024')

  const description = readMeta(html, 'property', 'og:description')
  assert.match(description, /^Precio: US\$98,500\. Nuevo · 0 km · Automático · Diesel\. Unidad 0 km/)
  assert.ok(description.length <= 200)
  assert.ok(!html.includes('<script>alert(1)</script>'), 'la descripción se escapa')
  assert.match(html, /<link rel="canonical" href="https:\/\/benzanautoimport.com\/vehiculo\/toyota-land-cruiser-2024" \/>/)
  assert.match(html, /<title>Toyota Land Cruiser 2024 · US\$98,500 \| Benzan Auto Import<\/title>/)

  // Los valores genéricos del portal ya no están y la app se sigue cargando.
  assert.ok(!html.includes('content="/images/banner-desktop.webp"'))
  assert.equal((html.match(/property="og:title"/g) ?? []).length, 1)
  assert.ok(html.includes('<script type="module" src="/assets/index-abc123.js"></script>'))
})

test('vehículo: consultas repetidas usan caché (no se martilla la API)', async () => {
  const before = apiCalls.filter((url) => url.endsWith('/share')).length
  await fetch(`${baseUrl}/vehiculo/toyota-land-cruiser-2024`)
  await fetch(`${baseUrl}/vehiculo/toyota-land-cruiser-2024/`)
  assert.equal(apiCalls.filter((url) => url.endsWith('/share')).length, before)
})

test('vehículo inexistente: 404 con noindex; la SPA sigue respondiendo', async () => {
  const response = await fetch(`${baseUrl}/vehiculo/no-existe`)
  assert.equal(response.status, 404)
  const html = await response.text()
  assert.equal(readMeta(html, 'name', 'robots'), 'noindex,nofollow,noarchive')
  assert.ok(html.includes('<div id="root"></div>'))
})

test('si la API falla, se sirve la página con metadatos generales absolutos', async () => {
  const response = await fetch(`${baseUrl}/vehiculo/api-caida`)
  assert.equal(response.status, 200)
  const html = await response.text()
  assert.equal(readMeta(html, 'property', 'og:image'), 'https://benzanautoimport.com/images/banner-desktop.webp')
})

test('rutas estáticas usan su título y canonical; admin no se indexa', async () => {
  const inventory = await (await fetch(`${baseUrl}/inventario`)).text()
  assert.match(readMeta(inventory, 'property', 'og:title'), /^Inventario de vehículos/)
  assert.equal(readMeta(inventory, 'property', 'og:url'), 'https://benzanautoimport.com/inventario')

  const admin = await (await fetch(`${baseUrl}/admin/catalog`)).text()
  assert.equal(readMeta(admin, 'name', 'robots'), 'noindex,nofollow,noarchive')
})

test('imagen social se entrega desde el dominio del sitio', async () => {
  const response = await fetch(`${baseUrl}/og/vehiculo/toyota-land-cruiser-2024.jpg?v=1`)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'image/jpeg')
  assert.equal(response.headers.get('etag'), '"v1"')

  const missing = await fetch(`${baseUrl}/og/vehiculo/no-existe.jpg`, { redirect: 'manual' })
  assert.equal(missing.status, 302)
  assert.equal(missing.headers.get('location'), 'https://benzanautoimport.com/images/banner-desktop.webp')
})

test('estáticos: caché inmutable, compresión, 404 reales y sin path traversal', async () => {
  const asset = await fetch(`${baseUrl}/assets/index-abc123.js`, { headers: { 'Accept-Encoding': 'br' } })
  assert.equal(asset.status, 200)
  assert.equal(asset.headers.get('cache-control'), 'public, max-age=31536000, immutable')
  assert.equal(asset.headers.get('content-encoding'), 'br')
  assert.match(asset.headers.get('content-type'), /text\/javascript/)

  assert.equal((await fetch(`${baseUrl}/assets/no-existe.js`)).status, 404)
  assert.equal((await fetch(`${baseUrl}/robots.txt`)).status, 200)

  for (const attack of ['/..%2fsecret.txt', '/%2e%2e/secret.txt', '/assets/..%2f..%2fsecret.txt']) {
    const response = await fetch(`${baseUrl}${attack}`)
    assert.notEqual(await response.text(), 'no', attack)
  }

  assert.equal((await fetch(`${baseUrl}/`, { method: 'POST' })).status, 405)
})

test('injectSeoHead reemplaza solo el bloque marcado', () => {
  const seo = buildVehicleSeo(SHARE, { siteUrl: 'https://x.com', imageUrl: 'https://x.com/og.jpg' })
  const html = injectSeoHead(TEMPLATE, renderSeoHead(seo, { siteUrl: 'https://x.com' }))
  assert.equal((html.match(/<title>/g) ?? []).length, 1)
  assert.ok(html.includes('<meta charset="UTF-8" />'))
})
