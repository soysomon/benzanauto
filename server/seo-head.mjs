// Generación de metadatos (Open Graph, Twitter Cards, canonical) para la
// respuesta HTML inicial. Módulo puro y sin dependencias: lo usa el servidor
// de producción y lo cubren las pruebas de server/*.test.mjs.

export const SITE_NAME = 'Benzan Auto Import'
export const DEFAULT_DESCRIPTION = 'Benzan Auto Import: inventario real, taller especializado y atención automotriz premium en República Dominicana.'
export const DEFAULT_OG_IMAGE_PATH = '/images/banner-desktop.webp'
export const SHARE_IMAGE_WIDTH = 1200
export const SHARE_IMAGE_HEIGHT = 630

const SEO_BLOCK_PATTERN = /<!--\s*seo:start\b[\s\S]*?-->[\s\S]*?<!--\s*seo:end\s*-->/
const CURRENCY_PREFIX = { USD: 'US$', DOP: 'RD$', EUR: '€' }
const OG_CONDITION = { Nuevo: 'new', Usado: 'used', Certificado: 'refurbished' }

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function normalizeAbsoluteUrl(rawValue) {
  if (typeof rawValue !== 'string') return ''
  const trimmed = rawValue.trim().replace(/\/+$/, '')
  if (!trimmed) return ''
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(trimmed)) return `http://${trimmed}`
  return `https://${trimmed}`
}

export function buildAbsoluteUrl(pathOrUrl, siteUrl) {
  const value = String(pathOrUrl ?? '').trim()
  if (/^https?:\/\//i.test(value)) return value
  if (!siteUrl) return value
  return new URL(value.startsWith('/') ? value : `/${value}`, `${siteUrl}/`).toString()
}

export function collapseText(text, maxLength) {
  const normalized = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (normalized.length <= maxLength) return normalized
  const cut = normalized.slice(0, maxLength - 1)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:–-]+$/, '')}…`
}

export function formatVehiclePrice(price, currency = 'USD') {
  const amount = Number(price)
  if (!Number.isFinite(amount) || amount <= 0) return ''
  const prefix = CURRENCY_PREFIX[currency] ?? `${currency} `
  return `${prefix}${Math.round(amount).toLocaleString('en-US')}`
}

function formatMileage(mileage) {
  const value = Number(mileage)
  if (!Number.isFinite(value)) return ''
  return value === 0 ? '0 km' : `${Math.round(value).toLocaleString('en-US')} km`
}

/**
 * Convierte la respuesta de GET /api/vehicles/:slug/share en los valores de
 * la vista previa: título con marca/modelo/año y precio, y una descripción
 * breve con los datos clave del vehículo.
 */
export function buildVehicleSeo(share, { siteUrl, imageUrl } = {}) {
  const name = [share.brand, share.model, share.year].filter(Boolean).join(' ')
  const price = formatVehiclePrice(share.price, share.currency)
  const highlights = [
    share.condition,
    formatMileage(share.mileage),
    share.transmission,
    share.fuelType,
  ].filter(Boolean).join(' · ')

  const summary = share.seoDescription || share.description || ''
  const description = collapseText(
    [price ? `Precio: ${price}.` : '', highlights ? `${highlights}.` : '', summary].filter(Boolean).join(' '),
    200,
  )

  const pathname = `/vehiculo/${encodeURIComponent(share.slug)}`

  return {
    title: price ? `${name} — ${price}` : name,
    documentTitle: `${name}${price ? ` · ${price}` : ''} | ${SITE_NAME}`,
    description,
    url: buildAbsoluteUrl(pathname, siteUrl),
    type: 'product',
    image: imageUrl
      ? { url: imageUrl, width: SHARE_IMAGE_WIDTH, height: SHARE_IMAGE_HEIGHT, type: 'image/jpeg', alt: `${name} en venta en ${SITE_NAME}` }
      : null,
    product: {
      brand: share.brand,
      amount: Number(share.price) > 0 ? String(share.price) : '',
      currency: share.currency || 'USD',
      condition: OG_CONDITION[share.condition] ?? '',
    },
    twitterData: [
      price ? ['Precio', price] : null,
      share.year ? ['Año', String(share.year)] : null,
    ].filter(Boolean),
  }
}

export function buildStaticSeo(route, { siteUrl, pathname }) {
  const title = route?.title ? `${route.title} | ${SITE_NAME}` : SITE_NAME
  return {
    title,
    documentTitle: title,
    description: collapseText(route?.description || DEFAULT_DESCRIPTION, 200),
    url: buildAbsoluteUrl(pathname, siteUrl),
    type: 'website',
    image: null,
    product: null,
    twitterData: [],
  }
}

/**
 * Genera el bloque <head> que sustituye al marcado entre
 * <!-- seo:start --> y <!-- seo:end --> en index.html.
 */
export function renderSeoHead(seo, { siteUrl, defaultImagePath = DEFAULT_OG_IMAGE_PATH, noIndex = false } = {}) {
  const image = seo.image ?? { url: buildAbsoluteUrl(defaultImagePath, siteUrl), alt: SITE_NAME }
  const tags = [
    `<title>${escapeHtml(seo.documentTitle)}</title>`,
    `<meta name="description" content="${escapeHtml(seo.description)}" />`,
    `<meta name="robots" content="${noIndex ? 'noindex,nofollow,noarchive' : 'index,follow,max-image-preview:large'}" />`,
    seo.url ? `<link rel="canonical" href="${escapeHtml(seo.url)}" />` : '',
    '<meta property="og:locale" content="es_DO" />',
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:type" content="${escapeHtml(seo.type)}" />`,
    `<meta property="og:title" content="${escapeHtml(seo.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(seo.description)}" />`,
    seo.url ? `<meta property="og:url" content="${escapeHtml(seo.url)}" />` : '',
    `<meta property="og:image" content="${escapeHtml(image.url)}" />`,
    /^https:/i.test(image.url) ? `<meta property="og:image:secure_url" content="${escapeHtml(image.url)}" />` : '',
    image.type ? `<meta property="og:image:type" content="${escapeHtml(image.type)}" />` : '',
    image.width ? `<meta property="og:image:width" content="${image.width}" />` : '',
    image.height ? `<meta property="og:image:height" content="${image.height}" />` : '',
    `<meta property="og:image:alt" content="${escapeHtml(image.alt || seo.title)}" />`,
  ]

  if (seo.product) {
    if (seo.product.brand) tags.push(`<meta property="product:brand" content="${escapeHtml(seo.product.brand)}" />`)
    if (seo.product.amount) {
      tags.push(`<meta property="product:price:amount" content="${escapeHtml(seo.product.amount)}" />`)
      tags.push(`<meta property="product:price:currency" content="${escapeHtml(seo.product.currency)}" />`)
    }
    if (seo.product.condition) tags.push(`<meta property="product:condition" content="${seo.product.condition}" />`)
    tags.push('<meta property="product:availability" content="in stock" />')
  }

  tags.push(
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${escapeHtml(seo.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(seo.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(image.url)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(image.alt || seo.title)}" />`,
  )

  seo.twitterData.forEach(([label, data], index) => {
    tags.push(`<meta name="twitter:label${index + 1}" content="${escapeHtml(label)}" />`)
    tags.push(`<meta name="twitter:data${index + 1}" content="${escapeHtml(data)}" />`)
  })

  return tags.filter(Boolean).join('\n    ')
}

export function injectSeoHead(template, headHtml) {
  if (!SEO_BLOCK_PATTERN.test(template)) {
    // Plantilla sin marcadores: se antepone al cierre de <head>.
    return template.replace('</head>', `    ${headHtml}\n  </head>`)
  }
  return template.replace(SEO_BLOCK_PATTERN, () => `<!-- seo:start -->\n    ${headHtml}\n    <!-- seo:end -->`)
}
