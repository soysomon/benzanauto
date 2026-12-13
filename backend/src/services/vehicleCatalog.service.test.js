import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import sharp from 'sharp'

// Catálogo de marcas/modelos + metadatos para compartir. Corre contra MongoDB en
// memoria; las variables se fijan antes de importar env.js (ver user.service.test.js).

let mongod
let Vehicle
let VehicleBrand
let VehicleModel
let catalog
let vehicleService
let shareImageService
let enrichment
let request
let app

const actor = { id: new mongoose.Types.ObjectId().toString(), role: 'admin' }

function vehiclePayload(overrides = {}) {
  return {
    title: '',
    brand: 'Toyota',
    model: 'Hilux',
    year: 2024,
    price: 45000,
    currency: 'USD',
    mileage: 0,
    transmission: 'Automático',
    fuelType: 'Diesel',
    bodyType: 'Pickup',
    color: 'Blanco',
    condition: 'Nuevo',
    location: 'San Juan de la Maguana',
    description: 'Unidad nueva, lista para entrega inmediata en Benzan Auto Import.',
    features: [],
    status: 'published',
    ...overrides,
  }
}

before(async () => {
  mongod = await MongoMemoryServer.create()
  process.env.MONGODB_URI = mongod.getUri()
  process.env.JWT_SECRET = `test-secret-${'a'.repeat(32)}`
  process.env.NODE_ENV = 'test'
  process.env.GEMINI_API_KEY = ''
  // Nunca tocar el almacenamiento real (backend/.env puede apuntar a S3 de producción).
  process.env.STORAGE_DRIVER = 'local'
  process.env.UPLOADS_BASE_URL = ''
  process.env.SUPERADMIN_NAME = ''
  process.env.SUPERADMIN_USERNAME = ''
  process.env.SUPERADMIN_PASSWORD = ''

  await mongoose.connect(process.env.MONGODB_URI)

  ;({ Vehicle } = await import('../models/Vehicle.js'))
  ;({ VehicleBrand } = await import('../models/VehicleBrand.js'))
  ;({ VehicleModel } = await import('../models/VehicleModel.js'))
  await Promise.all([VehicleBrand.init(), VehicleModel.init(), Vehicle.init()])

  catalog = await import('./vehicleCatalog.service.js')
  vehicleService = await import('./vehicle.service.js')
  shareImageService = await import('./vehicleShareImage.service.js')
  enrichment = await import('./vehicleEnrichment.service.js')
  request = (await import('supertest')).default
  app = (await import('../app.js')).createApp()
  // Consume el arranque automático una vez: cada prueba parte de un catálogo vacío.
  await catalog.ensureCatalogReady()
})

after(async () => {
  await mongoose.disconnect()
  await mongod.stop()
})

beforeEach(async () => {
  await Promise.all([
    Vehicle.deleteMany({}),
    VehicleBrand.deleteMany({}),
    VehicleModel.deleteMany({}),
  ])
  catalog.invalidateCatalogCache()
})

test('bootstrap: el catálogo vacío se puebla con el inventario sin duplicar variantes', async () => {
  await Vehicle.collection.insertMany([
    { ...vehiclePayload({ brand: 'TOYOTA', model: 'Land Cruiser' }), slug: 'a' },
    { ...vehiclePayload({ brand: 'toyota ', model: 'land cruiser' }), slug: 'b' },
    { ...vehiclePayload({ brand: 'Changan', model: 'CS55 Plus' }), slug: 'c' },
  ])

  const first = await catalog.syncCatalogFromInventory()
  const second = await catalog.syncCatalogFromInventory()

  assert.ok(first.brandsCreated > 10, 'incluye la base de marcas comerciales')
  assert.equal(second.brandsCreated, 0, 'idempotente')
  assert.equal(second.modelsCreated, 0, 'idempotente')
  assert.equal(await VehicleBrand.countDocuments({ normalizedName: 'toyota' }), 1)

  const toyota = await VehicleBrand.findOne({ normalizedName: 'toyota' })
  assert.equal(await VehicleModel.countDocuments({ brand: toyota._id }), 1, 'Land Cruiser una sola vez')
})

test('crear marca: valida duplicados ignorando mayúsculas, acentos y signos', async () => {
  const brand = await catalog.createBrand({ name: '  Mercedes-Benz ' }, actor)
  assert.equal(brand.name, 'Mercedes-Benz')
  assert.equal(brand.slug, 'mercedes-benz')

  for (const duplicate of ['mercedes benz', 'MERCEDES BENZ', 'Mercedes–Benz', 'Mércedes Benz']) {
    await assert.rejects(() => catalog.createBrand({ name: duplicate }, actor), (error) => {
      assert.equal(error.statusCode, 409)
      return true
    })
  }
})

test('crear modelo: único por marca, permitido en marcas distintas', async () => {
  const kia = await catalog.createBrand({ name: 'Kia' }, actor)
  const hyundai = await catalog.createBrand({ name: 'Hyundai' }, actor)

  await catalog.createModel(kia.id, { name: 'CX-5' }, actor)
  await assert.rejects(() => catalog.createModel(kia.id, { name: 'cx5' }, actor), { statusCode: 409 })
  await assert.doesNotReject(() => catalog.createModel(hyundai.id, { name: 'CX-5' }, actor))
})

test('renombrar marca y modelo actualiza en cascada los vehículos existentes', async () => {
  await catalog.createBrand({ name: 'Toyota' }, actor)
  const vehicle = await vehicleService.createVehicle(vehiclePayload({ brand: 'toyota', model: 'hilux' }), actor)

  // El alta canonicaliza a los nombres del catálogo.
  assert.equal(vehicle.brand, 'Toyota')
  assert.equal(vehicle.model, 'hilux')

  const brandDoc = await VehicleBrand.findOne({ normalizedName: 'toyota' })
  const { vehiclesUpdated } = await catalog.updateBrand(brandDoc.id, { name: 'Toyota Motor' }, actor)
  assert.equal(vehiclesUpdated, 1)
  assert.equal((await Vehicle.findById(vehicle.id)).brand, 'Toyota Motor')

  const modelDoc = await VehicleModel.findOne({ brand: brandDoc._id, normalizedName: 'hilux' })
  const modelResult = await catalog.updateModel(brandDoc.id, modelDoc.id, { name: 'Hilux GR-Sport' }, actor)
  assert.equal(modelResult.vehiclesUpdated, 1)
  assert.equal((await Vehicle.findById(vehicle.id)).model, 'Hilux GR-Sport')
})

test('integridad: no se elimina una marca o modelo en uso; sí cuando está libre', async () => {
  await vehicleService.createVehicle(vehiclePayload({ brand: 'Isuzu', model: 'D-Max' }), actor)
  const isuzu = await VehicleBrand.findOne({ normalizedName: 'isuzu' })
  const dmax = await VehicleModel.findOne({ brand: isuzu._id, normalizedName: 'dmax' })
  const free = await catalog.createModel(isuzu.id, { name: 'MU-X' }, actor)

  await assert.rejects(() => catalog.deleteBrand(isuzu.id, actor), (error) => {
    assert.equal(error.statusCode, 409)
    assert.equal(error.details.vehiclesCount, 1)
    return true
  })
  await assert.rejects(() => catalog.deleteModel(isuzu.id, dmax.id, actor), { statusCode: 409 })
  await catalog.deleteModel(isuzu.id, free.id, actor)
  assert.equal(await VehicleModel.countDocuments({ _id: free.id }), 0)

  const unused = await catalog.createBrand({ name: 'Geely' }, actor)
  await catalog.createModel(unused.id, { name: 'Coolray' }, actor)
  await catalog.deleteBrand(unused.id, actor)
  assert.equal(await VehicleBrand.countDocuments({ _id: unused.id }), 0)
  assert.equal(await VehicleModel.countDocuments({ brand: unused.id }), 0, 'borra sus modelos')
})

test('formularios públicos: las marcas inactivas no aparecen y los modelos del catálogo van primero', async () => {
  const brand = await catalog.createBrand({ name: 'Jetour' }, actor)
  await catalog.createModel(brand.id, { name: 'Dashing' }, actor)
  const hidden = await catalog.createBrand({ name: 'Oculta' }, actor)
  await catalog.updateBrand(hidden.id, { isActive: false }, actor)

  const { makes } = await enrichment.getMakes()
  assert.ok(makes.some((make) => make.name === 'Jetour'))
  assert.ok(!makes.some((make) => make.name === 'Oculta'))

  const catalogModels = await catalog.listPublicModelsForBrand('jetour')
  assert.deepEqual(catalogModels, ['Dashing'])
})

test('facetas del inventario incluyen el logo de la marca', async () => {
  const brand = await catalog.createBrand({ name: 'Toyota' }, actor)
  await VehicleBrand.updateOne({ _id: brand.id }, {
    logo: { url: '/uploads/brands/x/logo.svg', path: 'brands/x/logo.svg', mimeType: 'image/svg+xml', source: 'upload' },
  })
  catalog.invalidateCatalogCache()
  await vehicleService.createVehicle(vehiclePayload(), actor)

  const { facets } = await vehicleService.listPublicVehicles({})
  assert.deepEqual(facets.brands, [{ value: 'Toyota', count: 1, logoUrl: '/uploads/brands/x/logo.svg' }])
})

test('API de compartir: metadatos sin contar visitas, 404 para borradores', async () => {
  const created = await vehicleService.createVehicle(vehiclePayload({ seoDescription: 'Hilux 0 km con garantía.' }), actor)
  const draft = await vehicleService.createVehicle(vehiclePayload({ model: 'Fortuner', status: 'draft' }), actor)

  const response = await request(app).get(`/api/vehicles/${created.slug}/share`).expect(200)
  assert.equal(response.body.share.brand, 'Toyota')
  assert.equal(response.body.share.model, 'Hilux')
  assert.equal(response.body.share.year, 2024)
  assert.equal(response.body.share.price, 45000)
  assert.equal(response.body.share.seoDescription, 'Hilux 0 km con garantía.')
  assert.equal((await Vehicle.findById(created.id)).views, 0, 'los rastreadores no inflan visitas')

  await request(app).get(`/api/vehicles/${draft.slug}/share`).expect(404)
})

test('imagen social: JPEG 1200x630 generado desde la foto principal', async () => {
  const created = await vehicleService.createVehicle(vehiclePayload(), actor)
  const source = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#d4001a' } }).webp().toBuffer()
  const { storeUploadFile } = await import('./storage.service.js')
  const stored = await storeUploadFile(`vehicles/test-${created.id}/main.webp`, source, { contentType: 'image/webp' })

  await Vehicle.updateOne({ _id: created.id }, {
    images: [{ url: stored.url, path: stored.path, filename: 'main.webp', width: 1600, height: 1200, size: source.length, order: 0, isMain: true }],
    mainImage: stored.url,
  })

  const response = await request(app).get(`/api/vehicles/${created.slug}/share-image`).expect(200)
  assert.equal(response.headers['content-type'], 'image/jpeg')
  const meta = await sharp(response.body).metadata()
  assert.equal(meta.width, shareImageService.SHARE_IMAGE_WIDTH)
  assert.equal(meta.height, shareImageService.SHARE_IMAGE_HEIGHT)

  await request(app)
    .get(`/api/vehicles/${created.slug}/share-image`)
    .set('If-None-Match', response.headers.etag)
    .expect(304)

  const { removeUploadFile } = await import('./storage.service.js')
  await removeUploadFile(stored.path)
})

test('rutas admin del catálogo exigen autenticación', async () => {
  await request(app).get('/api/admin/catalog/brands').expect(401)
  await request(app).post('/api/admin/catalog/brands').send({ name: 'X' }).expect(401)
})
