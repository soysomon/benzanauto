import { createVehicleBodySchema } from '../../validators/vehicle.validators.js'

const ALLOWED_SPEC_KEYS = new Set([
  'Precio', 'Motor', 'Exterior', 'Interior', 'Tipo', 'Uso', 'Combustible', 'Carga',
  'Transmisión', 'Puertas', 'Tracción', 'Pasajeros', 'sourceUrl', 'importedSource',
])

function cleanText(value, max = 5000) {
  return String(value ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

export function validateImportedVehicle(mapped) {
  const sanitized = {
    ...mapped,
    externalSource: cleanText(mapped.externalSource, 40),
    externalId: cleanText(mapped.externalId, 80),
    title: cleanText(mapped.title, 180),
    brand: cleanText(mapped.brand, 80),
    model: cleanText(mapped.model, 120),
    color: cleanText(mapped.color, 60),
    drivetrain: cleanText(mapped.drivetrain, 40),
    location: cleanText(mapped.location, 160),
    description: cleanText(mapped.description, 5000),
    features: [...new Set((mapped.features ?? []).map((item) => cleanText(item, 120)).filter(Boolean))].slice(0, 50),
    specs: Object.fromEntries(Object.entries(mapped.specs ?? {})
      .filter(([key]) => ALLOWED_SPEC_KEYS.has(key))
      .map(([key, value]) => [cleanText(key, 120), cleanText(value, 120)])
      .filter(([key, value]) => key && value)),
    images: [],
    mainImage: '',
  }
  if (!sanitized.externalSource || !sanitized.externalId) {
    return { success: false, error: new Error('La publicación no contiene identificador externo.') }
  }
  const result = createVehicleBodySchema.safeParse(sanitized)
  return result.success ? { success: true, data: { ...result.data, externalSource: sanitized.externalSource, externalId: sanitized.externalId } } : result
}
