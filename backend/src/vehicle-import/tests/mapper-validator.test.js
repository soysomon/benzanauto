import test from 'node:test'
import assert from 'node:assert/strict'
import { mapImportedVehicle } from '../mappers/vehicle.mapper.js'
import { validateImportedVehicle } from '../validators/imported-vehicle.validator.js'

test('mapea y valida un vehículo importado sin HTML ni imágenes', () => {
  const mapped = mapImportedVehicle({
    source: 'supercarros', externalId: '1623831', sourceUrl: 'https://example.test/1623831/',
    title: 'Lexus NX 350 F SPORT 2023', price: 59900, currency: 'USD', description: 'Unidad con mantenimiento registrado y excelente estado general.',
    features: ['<b>Bluetooth</b>', 'Bluetooth'],
    attributes: { Uso: '52,800 Km', Combustible: 'Gasolina', Transmisión: 'Automática', Exterior: 'Blanco', Tipo: 'Jeep', Tracción: 'AWD' },
  })
  const result = validateImportedVehicle(mapped)
  assert.equal(result.success, true)
  assert.equal(result.data.brand, 'Lexus')
  assert.equal(result.data.model, 'NX 350 F SPORT')
  assert.equal(result.data.mileage, 52800)
  assert.equal(result.data.status, 'draft')
  assert.deepEqual(result.data.features, ['Bluetooth'])
  assert.equal('images' in result.data, false)
})
