import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'

let mongod
let Vehicle
let upsertImportedVehicle

const payload = {
  externalSource: 'supercarros', externalId: '1623831', title: 'Lexus NX 350 F SPORT 2023', slug: 'lexus-nx-350-f-sport-2023-1623831',
  brand: 'Lexus', model: 'NX 350 F SPORT', year: 2023, price: 59900, currency: 'USD', mileage: 52800,
  transmission: 'Automático', fuelType: 'Gasolina', bodyType: 'SUV', drivetrain: 'AWD', color: 'Blanco', condition: 'Usado',
  location: 'Benzan Auto Import', description: 'Unidad importada para revisión en el panel administrativo.', features: ['Bluetooth'], specs: {}, status: 'draft',
}

before(async () => {
  mongod = await MongoMemoryServer.create()
  await mongoose.connect(mongod.getUri())
  ;({ Vehicle } = await import('../../models/Vehicle.js'))
  ;({ upsertImportedVehicle } = await import('../repositories/vehicle.repository.js'))
})

after(async () => {
  await mongoose.disconnect()
  await mongod.stop()
})

beforeEach(async () => {
  await Vehicle.deleteMany({})
})

test('persiste de manera idempotente y nunca incorpora imágenes externas', async () => {
  assert.equal((await upsertImportedVehicle(payload)).action, 'created')
  assert.equal((await upsertImportedVehicle(payload)).action, 'skipped')
  const vehicle = await Vehicle.findOne({ externalSource: 'supercarros', externalId: '1623831' }).lean()
  assert.equal(await Vehicle.countDocuments(), 1)
  assert.deepEqual(vehicle.images, [])
  assert.equal(vehicle.mainImage, '')
  assert.equal(vehicle.status, 'draft')
})
