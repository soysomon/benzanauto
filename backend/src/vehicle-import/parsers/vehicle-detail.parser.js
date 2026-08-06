import { createImportedVehicle } from '../dto/imported-vehicle.dto.js'
import { decodeHtml } from './html.js'

function matchText(html, pattern) {
  const match = html.match(pattern)
  return match ? decodeHtml(match[1]) : ''
}

function parseMoney(value) {
  const match = String(value).match(/\b(US\$|RD\$|EUR|€)\s*([\d,.]+)/i)
  if (!match) return { currency: '', price: NaN }
  return {
    currency: /^RD\$/i.test(match[1]) ? 'DOP' : /^(EUR|€)$/i.test(match[1]) ? 'EUR' : 'USD',
    price: Number(match[2].replace(/,/g, '')),
  }
}

export function parseVehicleDetail(html, sourceUrl) {
  const title = matchText(html, /<div\s+id=["']detail-ad-header["'][\s\S]*?<h1[^>]*>([\s\S]*?)<\/h1>/i)
  const headerPrice = matchText(html, /<div\s+id=["']detail-ad-header["'][\s\S]*?<h3[^>]*>([\s\S]*?)<\/h3>/i)
  const externalId = sourceUrl.match(/\/(\d+)\/?(?:\?.*)?$/)?.[1] ?? matchText(html, /Anuncio\s*<b>\s*#(\d+)/i)
  const attributes = {}
  const table = html.match(/<h3>\s*Datos Generales\s*<\/h3>[\s\S]*?<table[^>]*>([\s\S]*?)<\/table>/i)?.[1] ?? ''
  for (const row of table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1].matchAll(/<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi)].map((cell) => decodeHtml(cell[1]))
    for (let index = 0; index + 1 < cells.length; index += 2) {
      const key = cells[index].replace(/:$/, '').trim()
      if (key && cells[index + 1] && !/^N\/D$/i.test(cells[index + 1])) attributes[key] = cells[index + 1]
    }
  }
  const accessories = html.match(/<h3>\s*Accesorios\s*<\/h3>([\s\S]*?)(?=<div\s+class=["']detail-ad-info-specs-block|<\/div>\s*<\/div>)/i)?.[1] ?? ''
  const features = []
  for (const entry of accessories.matchAll(/<(li|p)([^>]*)>([\s\S]*?)<\/\1>/gi)) {
    // La página añade elementos invisibles de atribución/telemetría; no son
    // características del vehículo y nunca se conservan.
    if (/display\s*:\s*none/i.test(entry[2])) continue
    const feature = decodeHtml(entry[3])
    if (feature) features.push(feature)
  }
  const description = matchText(html, /<h3>\s*Observaciones\s*<\/h3>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i)
  const { currency, price } = parseMoney(headerPrice || attributes.Precio)
  return createImportedVehicle({ externalId, sourceUrl, title, price, currency, attributes, features, description })
}
