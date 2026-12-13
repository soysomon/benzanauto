import { Vehicle } from '../models/Vehicle.js'
import { VehicleBrand } from '../models/VehicleBrand.js'
import { VehicleModel } from '../models/VehicleModel.js'
import { VEHICLE_MAKES } from '../data/vehicleMakes.js'
import { conflict, notFound } from '../utils/api-error.js'
import { buildCatalogSlug, cleanCatalogName, normalizeCatalogKey } from '../utils/catalog-name.js'
import { logger } from '../utils/logger.js'
import { recordAuditLog } from './audit.service.js'
import { invalidatePublishedChatInventoryCache } from './chatInventory.service.js'
import { removeUploadFile } from './storage.service.js'

const catalogLogger = logger.child({ scope: 'vehicle_catalog' })
const PUBLIC_CACHE_TTL_MS = 60_000

let bootstrapPromise = null
let publicBrandsCache = null

// ── Utilidades ────────────────────────────────────────────────────────────

function isDuplicateKeyError(error) {
  return error?.code === 11000
}

export function invalidateCatalogCache() {
  publicBrandsCache = null
}

function actorId(actor) {
  return actor?.id ?? null
}

async function audit(actor, context, action, metadata) {
  await recordAuditLog({
    actorId: actorId(actor),
    actorRole: actor?.role ?? null,
    action,
    ip: context?.ipAddress ?? null,
    userAgent: context?.userAgent ?? null,
    metadata,
  })
}

async function buildUniqueBrandSlug(name, currentId = null) {
  const base = buildCatalogSlug(name) || 'marca'
  let candidate = base
  let counter = 2

  while (true) {
    const existing = await VehicleBrand.findOne({ slug: candidate }).select('_id').lean()
    if (!existing || String(existing._id) === String(currentId)) return candidate
    candidate = `${base}-${counter}`
    counter += 1
  }
}

function serializeLogo(logo) {
  if (!logo?.url) return null
  return {
    url: logo.url,
    mimeType: logo.mimeType,
    width: logo.width ?? null,
    height: logo.height ?? null,
    size: logo.size ?? 0,
    source: logo.source ?? 'upload',
    sourceUrl: logo.sourceUrl || '',
    license: logo.license || '',
    updatedAt: logo.updatedAt ?? null,
  }
}

export function serializeBrand(brand, extras = {}) {
  const plain = brand?.toObject ? brand.toObject() : brand
  return {
    id: String(plain._id),
    name: plain.name,
    slug: plain.slug,
    isActive: plain.isActive !== false,
    logo: serializeLogo(plain.logo),
    logoUrl: plain.logo?.url || '',
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
    ...extras,
  }
}

function serializeModel(model, extras = {}) {
  const plain = model?.toObject ? model.toObject() : model
  return {
    id: String(plain._id),
    brandId: String(plain.brand),
    name: plain.name,
    isActive: plain.isActive !== false,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
    ...extras,
  }
}

// ── Uso por vehículos (integridad) ────────────────────────────────────────
// Vehicle.brand / Vehicle.model son texto: se comparan por clave normalizada
// para contar y actualizar también variantes ("TOYOTA", "toyota ").

async function getVehicleBrandUsage() {
  const rows = await Vehicle.aggregate([
    { $group: { _id: '$brand', count: { $sum: 1 } } },
  ])

  const usage = new Map()
  for (const row of rows) {
    const key = normalizeCatalogKey(row._id)
    if (!key) continue
    const entry = usage.get(key) ?? { count: 0, variants: [] }
    entry.count += row.count
    entry.variants.push(row._id)
    usage.set(key, entry)
  }
  return usage
}

async function getVehicleModelUsage(brandName) {
  const brandKey = normalizeCatalogKey(brandName)
  const brandUsage = (await getVehicleBrandUsage()).get(brandKey)
  if (!brandUsage) return { brandVariants: [], models: new Map() }

  const rows = await Vehicle.aggregate([
    { $match: { brand: { $in: brandUsage.variants } } },
    { $group: { _id: '$model', count: { $sum: 1 } } },
  ])

  const models = new Map()
  for (const row of rows) {
    const key = normalizeCatalogKey(row._id)
    if (!key) continue
    const entry = models.get(key) ?? { count: 0, variants: [] }
    entry.count += row.count
    entry.variants.push(row._id)
    models.set(key, entry)
  }

  return { brandVariants: brandUsage.variants, models }
}

// ── Inicialización ────────────────────────────────────────────────────────

/**
 * Migración idempotente: la primera vez que el catálogo está vacío lo puebla
 * con las marcas/modelos que ya existen en el inventario y con la lista base
 * de marcas comerciales. A partir de ahí la base de datos es la única fuente
 * de verdad y el panel la administra.
 */
export async function syncCatalogFromInventory({ includeDefaultMakes = true } = {}) {
  const [vehicleBrands, vehiclePairs] = await Promise.all([
    Vehicle.distinct('brand'),
    Vehicle.aggregate([{ $group: { _id: { brand: '$brand', model: '$model' } } }]),
  ])

  const brandNames = new Map()
  for (const name of [...(includeDefaultMakes ? VEHICLE_MAKES : []), ...vehicleBrands]) {
    const clean = cleanCatalogName(name)
    const key = normalizeCatalogKey(clean)
    if (key && !brandNames.has(key)) brandNames.set(key, clean)
  }

  let brandsCreated = 0
  for (const [key, name] of brandNames) {
    const exists = await VehicleBrand.exists({ normalizedName: key })
    if (exists) continue
    try {
      await VehicleBrand.create({ name, normalizedName: key, slug: await buildUniqueBrandSlug(name) })
      brandsCreated += 1
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error
    }
  }

  const brands = await VehicleBrand.find({}, { _id: 1, normalizedName: 1 }).lean()
  const brandIdByKey = new Map(brands.map((brand) => [brand.normalizedName, brand._id]))

  const modelOps = []
  for (const { _id: pair } of vehiclePairs) {
    const brandId = brandIdByKey.get(normalizeCatalogKey(pair?.brand))
    const modelName = cleanCatalogName(pair?.model)
    const modelKey = normalizeCatalogKey(modelName)
    if (!brandId || !modelKey) continue

    modelOps.push({
      updateOne: {
        filter: { brand: brandId, normalizedName: modelKey },
        update: { $setOnInsert: { brand: brandId, name: modelName, normalizedName: modelKey, isActive: true } },
        upsert: true,
      },
    })
  }

  let modelsCreated = 0
  if (modelOps.length > 0) {
    const result = await VehicleModel.bulkWrite(modelOps, { ordered: false })
    modelsCreated = result.upsertedCount ?? 0
  }

  invalidateCatalogCache()
  return { brandsCreated, modelsCreated }
}

export function ensureCatalogReady() {
  if (!bootstrapPromise) {
    bootstrapPromise = (async () => {
      // En producción autoIndex está desactivado: los índices únicos son la
      // barrera definitiva contra duplicados, así que se crean aquí (operación
      // idempotente que nunca elimina índices existentes).
      await Promise.all([VehicleBrand.createIndexes(), VehicleModel.createIndexes()])
      const count = await VehicleBrand.estimatedDocumentCount()
      if (count > 0) return
      const result = await syncCatalogFromInventory()
      catalogLogger.info('vehicle_catalog_bootstrapped', result)
    })().catch((error) => {
      bootstrapPromise = null
      throw error
    })
  }
  return bootstrapPromise
}

// ── Lectura pública ───────────────────────────────────────────────────────

export async function listPublicBrands() {
  if (publicBrandsCache && Date.now() - publicBrandsCache.createdAt < PUBLIC_CACHE_TTL_MS) {
    return publicBrandsCache.value
  }

  await ensureCatalogReady()
  const brands = await VehicleBrand.find({ isActive: true }).sort({ name: 1 }).collation({ locale: 'es' }).lean()
  const value = brands.map((brand) => ({
    id: String(brand._id),
    name: brand.name,
    slug: brand.slug,
    logoUrl: brand.logo?.url || '',
  }))

  publicBrandsCache = { value, createdAt: Date.now() }
  return value
}

export async function getBrandLogoLookup() {
  const brands = await listPublicBrands()
  return new Map(brands.map((brand) => [normalizeCatalogKey(brand.name), brand]))
}

export async function listPublicModelsForBrand(brandName) {
  await ensureCatalogReady()
  const brand = await VehicleBrand.findOne({ normalizedName: normalizeCatalogKey(brandName), isActive: true }).lean()
  if (!brand) return []

  const models = await VehicleModel.find({ brand: brand._id, isActive: true })
    .sort({ name: 1 })
    .collation({ locale: 'es', numericOrdering: true })
    .lean()

  return models.map((model) => model.name)
}

// ── Sincronización con vehículos ──────────────────────────────────────────

/**
 * Garantiza que la marca y el modelo de un vehículo existan en el catálogo y
 * devuelve sus nombres canónicos. Así cualquier alta (panel o importador)
 * queda reflejada en formularios y filtros, sin duplicados por mayúsculas o
 * signos.
 */
export async function resolveCatalogNames({ brand, model }, actor = null) {
  const brandName = cleanCatalogName(brand)
  const modelName = cleanCatalogName(model)
  const brandKey = normalizeCatalogKey(brandName)
  if (!brandKey) return { brand: brandName, model: modelName }

  await ensureCatalogReady()

  let brandDoc = await VehicleBrand.findOne({ normalizedName: brandKey })
  if (!brandDoc) {
    try {
      brandDoc = await VehicleBrand.create({
        name: brandName,
        normalizedName: brandKey,
        slug: await buildUniqueBrandSlug(brandName),
        createdBy: actorId(actor),
        updatedBy: actorId(actor),
      })
      invalidateCatalogCache()
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error
      brandDoc = await VehicleBrand.findOne({ normalizedName: brandKey })
    }
  }

  const modelKey = normalizeCatalogKey(modelName)
  if (!modelKey) return { brand: brandDoc.name, model: modelName }

  const modelDoc = await VehicleModel.findOneAndUpdate(
    { brand: brandDoc._id, normalizedName: modelKey },
    {
      $setOnInsert: {
        brand: brandDoc._id,
        name: modelName,
        normalizedName: modelKey,
        isActive: true,
        createdBy: actorId(actor),
        updatedBy: actorId(actor),
      },
    },
    { upsert: true, new: true },
  ).lean()

  return { brand: brandDoc.name, model: modelDoc?.name ?? modelName }
}

// ── Administración de marcas ──────────────────────────────────────────────

export async function listAdminBrands({ q = '', status = 'all' } = {}) {
  await ensureCatalogReady()

  const filter = {}
  if (status === 'active') filter.isActive = true
  if (status === 'inactive') filter.isActive = false

  const [brands, usage, modelCounts] = await Promise.all([
    VehicleBrand.find(filter).sort({ name: 1 }).collation({ locale: 'es' }).lean(),
    getVehicleBrandUsage(),
    VehicleModel.aggregate([{ $group: { _id: '$brand', count: { $sum: 1 } } }]),
  ])

  const modelsByBrand = new Map(modelCounts.map((row) => [String(row._id), row.count]))
  const queryKey = normalizeCatalogKey(q)

  return brands
    .filter((brand) => !queryKey || brand.normalizedName.includes(queryKey))
    .map((brand) => serializeBrand(brand, {
      modelsCount: modelsByBrand.get(String(brand._id)) ?? 0,
      vehiclesCount: usage.get(brand.normalizedName)?.count ?? 0,
    }))
}

async function findBrandOrFail(id) {
  const brand = await VehicleBrand.findById(id)
  if (!brand) throw notFound('Marca no encontrada.')
  return brand
}

export async function getAdminBrand(id) {
  const brand = await findBrandOrFail(id)
  const [models, usage] = await Promise.all([
    VehicleModel.find({ brand: brand._id }).sort({ name: 1 }).collation({ locale: 'es', numericOrdering: true }).lean(),
    getVehicleModelUsage(brand.name),
  ])

  const vehiclesCount = (await getVehicleBrandUsage()).get(brand.normalizedName)?.count ?? 0

  return serializeBrand(brand, {
    vehiclesCount,
    modelsCount: models.length,
    models: models.map((model) => serializeModel(model, {
      vehiclesCount: usage.models.get(model.normalizedName)?.count ?? 0,
    })),
  })
}

async function assertBrandNameAvailable(name, currentId = null) {
  const key = normalizeCatalogKey(name)
  if (!key) throw conflict('El nombre de la marca no es válido.')

  const existing = await VehicleBrand.findOne({ normalizedName: key }).select('_id name').lean()
  if (existing && String(existing._id) !== String(currentId)) {
    throw conflict(`Ya existe la marca "${existing.name}".`, { field: 'name', existingId: String(existing._id) })
  }
  return key
}

export async function createBrand(payload, actor, context = {}) {
  await ensureCatalogReady()
  const name = cleanCatalogName(payload.name)
  const normalizedName = await assertBrandNameAvailable(name)

  let brand
  try {
    brand = await VehicleBrand.create({
      name,
      normalizedName,
      slug: await buildUniqueBrandSlug(name),
      isActive: payload.isActive ?? true,
      createdBy: actorId(actor),
      updatedBy: actorId(actor),
    })
  } catch (error) {
    if (isDuplicateKeyError(error)) throw conflict(`Ya existe la marca "${name}".`, { field: 'name' })
    throw error
  }

  invalidateCatalogCache()
  await audit(actor, context, 'vehicle_brand_created', { brandId: brand.id, name })
  return serializeBrand(brand, { vehiclesCount: 0, modelsCount: 0, models: [] })
}

export async function updateBrand(id, payload, actor, context = {}) {
  const brand = await findBrandOrFail(id)
  const previousName = brand.name
  const previousKey = brand.normalizedName
  let vehiclesUpdated = 0

  if (payload.name !== undefined) {
    const nextName = cleanCatalogName(payload.name)
    const nextKey = await assertBrandNameAvailable(nextName, brand.id)

    if (nextName !== previousName) {
      brand.name = nextName
      brand.normalizedName = nextKey
      brand.slug = await buildUniqueBrandSlug(nextName, brand.id)
    }
  }

  if (payload.isActive !== undefined) brand.isActive = payload.isActive
  brand.updatedBy = actorId(actor)

  try {
    await brand.save()
  } catch (error) {
    if (isDuplicateKeyError(error)) throw conflict(`Ya existe la marca "${brand.name}".`, { field: 'name' })
    throw error
  }

  // Renombrado en cascada: los vehículos existentes conservan su marca.
  if (brand.name !== previousName) {
    const usage = (await getVehicleBrandUsage()).get(previousKey)
    if (usage?.variants.length) {
      try {
        const result = await Vehicle.updateMany({ brand: { $in: usage.variants } }, { $set: { brand: brand.name } })
        vehiclesUpdated = result.modifiedCount ?? 0
        invalidatePublishedChatInventoryCache()
      } catch (error) {
        // Revertir para no dejar vehículos huérfanos de su marca.
        brand.name = previousName
        brand.normalizedName = previousKey
        await brand.save()
        throw error
      }
    }
  }

  invalidateCatalogCache()
  await audit(actor, context, 'vehicle_brand_updated', {
    brandId: brand.id,
    previousName,
    name: brand.name,
    isActive: brand.isActive,
    vehiclesUpdated,
  })

  return { brand: await getAdminBrand(brand.id), vehiclesUpdated }
}

export async function deleteBrand(id, actor, context = {}) {
  const brand = await findBrandOrFail(id)
  const vehiclesCount = (await getVehicleBrandUsage()).get(brand.normalizedName)?.count ?? 0

  if (vehiclesCount > 0) {
    throw conflict(
      `No se puede eliminar "${brand.name}": ${vehiclesCount} vehículo(s) la utilizan. Reasígnalos o desactiva la marca.`,
      { vehiclesCount },
    )
  }

  const logoPath = brand.logo?.path ?? ''
  const { deletedCount: modelsDeleted } = await VehicleModel.deleteMany({ brand: brand._id })
  await brand.deleteOne()

  if (logoPath) {
    await removeUploadFile(logoPath).catch((error) => {
      catalogLogger.warn('vehicle_brand_logo_cleanup_failed', { brandId: brand.id, error: error.message })
    })
  }

  invalidateCatalogCache()
  await audit(actor, context, 'vehicle_brand_deleted', { brandId: brand.id, name: brand.name, modelsDeleted })
}

// ── Administración de modelos ─────────────────────────────────────────────

async function assertModelNameAvailable(brandId, name, currentId = null) {
  const key = normalizeCatalogKey(name)
  if (!key) throw conflict('El nombre del modelo no es válido.')

  const existing = await VehicleModel.findOne({ brand: brandId, normalizedName: key }).select('_id name').lean()
  if (existing && String(existing._id) !== String(currentId)) {
    throw conflict(`El modelo "${existing.name}" ya existe para esta marca.`, { field: 'name', existingId: String(existing._id) })
  }
  return key
}

async function findModelOrFail(brandId, modelId) {
  const model = await VehicleModel.findOne({ _id: modelId, brand: brandId })
  if (!model) throw notFound('Modelo no encontrado.')
  return model
}

export async function createModel(brandId, payload, actor, context = {}) {
  const brand = await findBrandOrFail(brandId)
  const name = cleanCatalogName(payload.name)
  const normalizedName = await assertModelNameAvailable(brand._id, name)

  let model
  try {
    model = await VehicleModel.create({
      brand: brand._id,
      name,
      normalizedName,
      isActive: payload.isActive ?? true,
      createdBy: actorId(actor),
      updatedBy: actorId(actor),
    })
  } catch (error) {
    if (isDuplicateKeyError(error)) throw conflict(`El modelo "${name}" ya existe para esta marca.`, { field: 'name' })
    throw error
  }

  await audit(actor, context, 'vehicle_model_created', { brandId: brand.id, modelId: model.id, name })
  return serializeModel(model, { vehiclesCount: 0 })
}

export async function updateModel(brandId, modelId, payload, actor, context = {}) {
  const brand = await findBrandOrFail(brandId)
  const model = await findModelOrFail(brand._id, modelId)
  const previousName = model.name
  const previousKey = model.normalizedName
  let vehiclesUpdated = 0

  if (payload.name !== undefined) {
    const nextName = cleanCatalogName(payload.name)
    const nextKey = await assertModelNameAvailable(brand._id, nextName, model.id)
    model.name = nextName
    model.normalizedName = nextKey
  }

  if (payload.isActive !== undefined) model.isActive = payload.isActive
  model.updatedBy = actorId(actor)

  try {
    await model.save()
  } catch (error) {
    if (isDuplicateKeyError(error)) throw conflict(`El modelo "${model.name}" ya existe para esta marca.`, { field: 'name' })
    throw error
  }

  if (model.name !== previousName) {
    const usage = await getVehicleModelUsage(brand.name)
    const variants = usage.models.get(previousKey)?.variants ?? []
    if (variants.length > 0) {
      try {
        const result = await Vehicle.updateMany(
          { brand: { $in: usage.brandVariants }, model: { $in: variants } },
          { $set: { model: model.name } },
        )
        vehiclesUpdated = result.modifiedCount ?? 0
        invalidatePublishedChatInventoryCache()
      } catch (error) {
        model.name = previousName
        model.normalizedName = previousKey
        await model.save()
        throw error
      }
    }
  }

  await audit(actor, context, 'vehicle_model_updated', {
    brandId: brand.id,
    modelId: model.id,
    previousName,
    name: model.name,
    isActive: model.isActive,
    vehiclesUpdated,
  })

  const usage = await getVehicleModelUsage(brand.name)
  return {
    model: serializeModel(model, { vehiclesCount: usage.models.get(model.normalizedName)?.count ?? 0 }),
    vehiclesUpdated,
  }
}

export async function deleteModel(brandId, modelId, actor, context = {}) {
  const brand = await findBrandOrFail(brandId)
  const model = await findModelOrFail(brand._id, modelId)
  const usage = await getVehicleModelUsage(brand.name)
  const vehiclesCount = usage.models.get(model.normalizedName)?.count ?? 0

  if (vehiclesCount > 0) {
    throw conflict(
      `No se puede eliminar "${model.name}": ${vehiclesCount} vehículo(s) lo utilizan. Reasígnalos o desactiva el modelo.`,
      { vehiclesCount },
    )
  }

  await model.deleteOne()
  await audit(actor, context, 'vehicle_model_deleted', { brandId: brand.id, modelId: model.id, name: model.name })
}

export { findBrandOrFail }
