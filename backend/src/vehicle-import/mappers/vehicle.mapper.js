import { BODY_TYPES, FUEL_TYPES, TRANSMISSIONS } from '../../types/vehicle.js'
import { VEHICLE_MAKES } from '../../data/vehicleMakes.js'
import { slugify } from '../../utils/slug.js'

const normalize = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const first = (...values) => values.find((value) => String(value ?? '').trim()) ?? ''
const number = (value) => Number(String(value ?? '').replace(/[^\d.]/g, ''))

function matchEnum(value, values, aliases = {}) {
  const normalized = normalize(value)
  const result = Object.entries(aliases).find(([key]) => normalized.includes(key))?.[1]
    ?? values.find((item) => normalize(item) === normalized || normalized.includes(normalize(item)))
  return result ?? null
}

function splitTitle(title) {
  const year = Number(title.match(/\b(19\d{2}|20\d{2})\b/)?.[1])
  const aliases = { 'Mitsubishi Motors': 'Mitsubishi', 'Mercedes Benz': 'Mercedes-Benz' }
  const make = VEHICLE_MAKES.slice().sort((a, b) => b.length - a.length).find((item) => new RegExp(`^${item.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(title))
    ?? Object.entries(aliases).find(([alias]) => new RegExp(`^${alias}\\b`, 'i').test(title))?.[1]
    ?? title.split(/\s+/)[0]
  const model = title.replace(new RegExp(`^${make ? make.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : ''}\\s*`, 'i'), '').replace(/\b(19\d{2}|20\d{2})\b/, '').trim()
  return { brand: make ?? '', model, year }
}

export function mapImportedVehicle(imported) {
  const { attributes } = imported
  const identity = splitTitle(imported.title)
  const mileage = number(first(attributes.Uso, attributes.Kilometraje))
  const transmission = matchEnum(first(attributes.Transmisión, attributes.Transmision), TRANSMISSIONS, { automatic: 'Automático', automatica: 'Automático', mecánica: 'Manual', manual: 'Manual' })
  const fuelType = matchEnum(attributes.Combustible, FUEL_TYPES, { gasolina: 'Gasolina', diesel: 'Diesel', hibrido: 'Híbrido', electrico: 'Eléctrico' })
  const rawType = normalize(attributes.Tipo)
  const bodyType = rawType.includes('jeep') || rawType.includes('suv') ? 'SUV'
    : rawType.includes('camioneta') || rawType.includes('pickup') ? 'Pickup'
      : rawType.includes('sedan') ? 'Sedan' : rawType.includes('van') ? 'Van' : rawType.includes('coupe') ? 'Coupe' : 'Otro'
  const rawDescription = imported.description.trim()
  const description = rawDescription.length >= 20
    ? rawDescription
    : `${rawDescription ? `${rawDescription}. ` : ''}Vehículo importado de Supercarros. Publicación externa: ${imported.sourceUrl}`
  return {
    externalSource: imported.source,
    externalId: imported.externalId,
    title: imported.title,
    slug: `${slugify(imported.title)}-${imported.externalId}`,
    brand: identity.brand,
    model: identity.model,
    year: identity.year,
    price: imported.price,
    currency: imported.currency,
    mileage: Number.isFinite(mileage) ? mileage : 0,
    transmission: transmission ?? 'Otro',
    fuelType: fuelType ?? 'Otro',
    bodyType,
    drivetrain: first(attributes.Tracción, attributes.Traccion),
    color: first(attributes.Exterior, attributes.Color, 'No especificado'),
    condition: 'Usado',
    location: 'Benzan Auto Import',
    description,
    features: imported.features,
    specs: { ...attributes, sourceUrl: imported.sourceUrl, importedSource: 'Supercarros' },
    status: 'draft',
  }
}
