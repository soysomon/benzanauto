import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sanitizeAndOptimizeSvg, SvgValidationError } from '../utils/svg-sanitizer.js'
import { normalizeCatalogKey } from '../utils/catalog-name.js'

process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:1/benzan-test'
process.env.JWT_SECRET ||= `test-secret-${'a'.repeat(32)}`
process.env.NODE_ENV = 'test'
process.env.STORAGE_DRIVER = 'local'

const { buildSimpleIconsSlugs, resolveAllowedLogoSource, scoreLogoCandidate } = await import('./brandLogo.service.js')

test('normalizeCatalogKey trata como iguales variantes de escritura', () => {
  assert.equal(normalizeCatalogKey('Mercedes-Benz'), normalizeCatalogKey('mercedes benz'))
  assert.equal(normalizeCatalogKey('Citroën'), 'citroen')
  assert.equal(normalizeCatalogKey(' CX-5 '), normalizeCatalogKey('cx5'))
  assert.notEqual(normalizeCatalogKey('Model 3'), normalizeCatalogKey('Model S'))
})

test('SVG: elimina scripts, eventos, HTML incrustado y referencias externas', () => {
  const dirty = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="200" height="100" onload="alert(1)">
    <script>alert(1)</script>
    <foreignObject><body xmlns="http://www.w3.org/1999/xhtml"><iframe src="https://evil"/></body></foreignObject>
    <image href="https://evil/pixel.png" width="1" height="1"/>
    <use xlink:href="https://evil/sprite.svg#a"/>
    <path d="M0 0h50v50z" fill="url(https://evil/x)" onclick="steal()"/>
    <rect x="60" width="40" height="40" style="fill:red"/>
  </svg>`

  const clean = sanitizeAndOptimizeSvg(dirty).toString()
  assert.match(clean, /^<svg/)
  assert.match(clean, /viewBox="0 0 200 100"/)
  for (const forbidden of ['script', 'onload', 'onclick', 'foreignObject', 'iframe', 'evil', '<image']) {
    assert.ok(!clean.includes(forbidden), `no debe contener ${forbidden}`)
  }
  assert.ok(!/width="200"/.test(clean), 'sin dimensiones fijas: escala con su contenedor')
})

test('SVG: rechaza DOCTYPE/ENTITY, archivos no SVG y SVG sin gráficos', () => {
  assert.throws(() => sanitizeAndOptimizeSvg('<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg>&x;</svg>'), SvgValidationError)
  assert.throws(() => sanitizeAndOptimizeSvg('<!DOCTYPE svg [<!ELEMENT svg ANY>]><svg/>'), SvgValidationError)
  const withStandardDoctype = '<?xml version="1.0"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h10v10z"/></svg>'
  assert.ok(!sanitizeAndOptimizeSvg(withStandardDoctype).toString().includes('DOCTYPE'))
  assert.throws(() => sanitizeAndOptimizeSvg('<html><body>hola</body></html>'), SvgValidationError)
  assert.throws(() => sanitizeAndOptimizeSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>x</script></svg>'), SvgValidationError)
  assert.throws(() => sanitizeAndOptimizeSvg(Buffer.alloc(0)), SvgValidationError)
})

test('importación de logos: solo HTTPS y orígenes permitidos (anti-SSRF)', () => {
  assert.deepEqual(
    resolveAllowedLogoSource('https://upload.wikimedia.org/wikipedia/commons/4/49/Isuzu.svg?utm_source=commons'),
    { url: 'https://upload.wikimedia.org/wikipedia/commons/4/49/Isuzu.svg', source: 'wikimedia' },
  )
  assert.equal(resolveAllowedLogoSource('https://cdn.jsdelivr.net/npm/simple-icons@16/icons/toyota.svg').source, 'simple-icons')

  for (const blocked of [
    'http://upload.wikimedia.org/wikipedia/commons/a.svg',
    'https://169.254.169.254/latest/meta-data.svg',
    'https://localhost/x.svg',
    'https://upload.wikimedia.org.evil.com/wikipedia/commons/a.svg',
    'https://cdn.jsdelivr.net/gh/evil/repo/a.svg',
    'https://upload.wikimedia.org/wikipedia/commons/a.png',
    'https://user:pass@upload.wikimedia.org/wikipedia/commons/a.svg',
    'file:///etc/passwd',
    'not a url',
  ]) {
    assert.equal(resolveAllowedLogoSource(blocked), null, blocked)
  }
})

test('slugs de Simple Icons y ranking heurístico de candidatos', () => {
  assert.deepEqual(buildSimpleIconsSlugs('Land Rover'), ['landrover', 'land'])
  assert.deepEqual(buildSimpleIconsSlugs('Citroën'), ['citroen'])

  const official = scoreLogoCandidate('Toyota', { source: 'wikimedia', title: 'Toyota carlogo.svg', license: 'Public domain' })
  const racing = scoreLogoCandidate('Toyota', { source: 'wikimedia', title: 'Toyota Racing logo 1990.svg', license: '' })
  const subsidiary = scoreLogoCandidate('Toyota', { source: 'wikimedia', title: 'Logo of TOYOTA MOBILITY SERVICE.svg', license: '' })
  assert.ok(official > racing)
  assert.ok(official > subsidiary)
})
