import { slugify } from './slug.js'

/**
 * Limpia el nombre visible de una marca o modelo: recorta y colapsa espacios.
 * Respeta mayúsculas y signos tal como los escribe el administrador
 * ("Mercedes-Benz", "CX-5", "Range Rover Sport").
 */
export function cleanCatalogName(value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Clave de comparación usada para impedir duplicados. Ignora mayúsculas,
 * acentos, espacios y signos, de modo que "Mercedes-Benz", "mercedes benz" y
 * "MERCEDES BENZ" son la misma marca, y "CX-5" / "CX5" el mismo modelo.
 */
export function normalizeCatalogKey(value) {
  return cleanCatalogName(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
}

export function buildCatalogSlug(value) {
  return slugify(cleanCatalogName(value))
}
