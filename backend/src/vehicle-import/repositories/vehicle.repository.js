import { Vehicle } from '../../models/Vehicle.js'

export async function findByExternalId(source, externalId) {
  return Vehicle.findOne({ externalSource: source, externalId })
}

export async function upsertImportedVehicle(payload) {
  const existing = await findByExternalId(payload.externalSource, payload.externalId)
  if (!existing) {
    const vehicle = await Vehicle.create(payload)
    return { vehicle, action: 'created' }
  }

  // Las fotografías y los campos operativos del panel pertenecen al administrador.
  // La sincronización sólo refresca los datos procedentes de la fuente.
  const sourceFields = ['title', 'brand', 'model', 'year', 'price', 'currency', 'mileage', 'transmission', 'fuelType', 'bodyType', 'drivetrain', 'color', 'location', 'description', 'features', 'specs']
  let changed = false
  for (const field of sourceFields) {
    const next = payload[field]
    if (JSON.stringify(existing[field]) !== JSON.stringify(next)) {
      existing[field] = next
      changed = true
    }
  }
  if (!changed) return { vehicle: existing, action: 'skipped' }
  await existing.save()
  return { vehicle: existing, action: 'updated' }
}
