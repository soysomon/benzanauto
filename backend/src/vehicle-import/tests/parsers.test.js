import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDealerList } from '../parsers/dealer-list.parser.js'
import { parseVehicleDetail } from '../parsers/vehicle-detail.parser.js'

test('detecta anuncios y paginación del dealer sin consumir imágenes', () => {
  const result = parseDealerList(`
    <a href="/lexus-nx/1623831/"><img src="https://img.supercarros.com/a.jpg">Lexus</a>
    <a href="/Dealers/benzanautoimport/?PagingPageSkip=1">2</a>
    <a href="/Dealers/benzanautoimport/contact">Contacto</a>`, 'https://www.supercarros.com/Dealers/benzanautoimport/')
  assert.deepEqual(result.listings, [{ externalId: '1623831', url: 'https://www.supercarros.com/lexus-nx/1623831/' }])
  assert.equal(result.pages[0], 'https://www.supercarros.com/Dealers/benzanautoimport/?PagingPageSkip=1')
})

test('extrae solamente texto estructurado del detalle', () => {
  const vehicle = parseVehicleDetail(`
    <div id="detail-ad-header"><h1>Lexus NX 350 F SPORT 2023</h1><h3>US$ 59,900</h3></div>
    <h3>Datos Generales</h3><table><tr><td><label>Uso:</label></td><td>52,800 Km</td><td><label>Tipo:</label></td><td>Jeep</td></tr><tr><td><label>Combustible:</label></td><td>Gasolina</td><td><label>Transmisión:</label></td><td>Automática</td></tr></table>
    <h3>Accesorios</h3><ul><li>Bluetooth</li><li>Sunroof</li><li style="display:none">telemetría</li></ul></div><div class="detail-ad-info-specs-block">
    <h3>Observaciones</h3><p>Excelente estado &amp; mantenimiento al día.</p>`, 'https://www.supercarros.com/lexus-nx/1623831/')
  assert.equal(vehicle.externalId, '1623831')
  assert.equal(vehicle.price, 59900)
  assert.equal(vehicle.currency, 'USD')
  assert.equal(vehicle.attributes.Uso, '52,800 Km')
  assert.deepEqual(vehicle.features, ['Bluetooth', 'Sunroof'])
  assert.equal(vehicle.description, 'Excelente estado & mantenimiento al día.')
  assert.equal('images' in vehicle, false)
})
