import VehicleTemplate from '../models/VehicleTemplate.js'

const CARQUERY_BASE = 'https://www.carqueryapi.com/api/0.3/'
const NHTSA_BASE = 'https://vpic.nhtsa.dot.gov/api/vehicles'
const FETCH_TIMEOUT_MS = 8_000

const TTL_DAYS_MAKES = 30
const TTL_DAYS_MODELS = 30
const TTL_DAYS_YEARS = 30
const TTL_DAYS_TRIMS = 30
const TTL_DAYS_VIN = 90

// Curated fallback — covers the Dominican market + common imports
const FALLBACK_MAKES = [
  'Acura', 'Alfa Romeo', 'Audi',
  'BMW', 'Buick',
  'Cadillac', 'Chevrolet', 'Chrysler', 'Citroën',
  'Daihatsu', 'Dodge',
  'Ferrari', 'Fiat', 'Ford',
  'Genesis', 'GMC',
  'Honda', 'Hyundai',
  'Infiniti', 'Isuzu',
  'Jaguar', 'Jeep',
  'Kia',
  'Land Rover', 'Lexus', 'Lincoln',
  'Mazda', 'Mercedes-Benz', 'Mini', 'Mitsubishi',
  'Nissan',
  'Peugeot', 'Porsche',
  'RAM', 'Renault',
  'Subaru', 'Suzuki',
  'Tesla', 'Toyota',
  'Volkswagen', 'Volvo',
]

// Curated model fallback for brands most common in DR
const FALLBACK_MODELS = {
  'Toyota': ['4Runner', 'Camry', 'Corolla', 'Fortuner', 'Highlander', 'Hilux', 'Land Cruiser', 'Prado', 'RAV4', 'Sequoia', 'Sienna', 'Tacoma', 'Tundra', 'Yaris'],
  'Honda': ['Accord', 'CR-V', 'Element', 'Fit', 'HR-V', 'Odyssey', 'Passport', 'Pilot', 'Ridgeline', 'Civic'],
  'Hyundai': ['Accent', 'Azera', 'Creta', 'Elantra', 'Ioniq 5', 'Kona', 'Palisade', 'Santa Cruz', 'Santa Fe', 'Sonata', 'Tucson', 'Veloster'],
  'Kia': ['Carnival', 'Cerato', 'EV6', 'K5', 'Niro', 'Rio', 'Seltos', 'Sorento', 'Soul', 'Sportage', 'Stinger', 'Telluride'],
  'Nissan': ['Altima', 'Armada', 'Frontier', 'Kicks', 'Maxima', 'Murano', 'Pathfinder', 'Rogue', 'Sentra', 'Titan', 'Versa', 'X-Trail'],
  'Mazda': ['CX-3', 'CX-30', 'CX-5', 'CX-9', 'CX-90', 'Mazda 2', 'Mazda 3', 'Mazda 6', 'MX-5 Miata'],
  'Mitsubishi': ['ASX', 'Eclipse Cross', 'L200', 'Lancer', 'Montero', 'Outlander', 'Pajero', 'Xpander'],
  'Suzuki': ['Baleno', 'Grand Vitara', 'Ignis', 'Jimny', 'S-Cross', 'Swift', 'Vitara'],
  'Ford': ['Bronco', 'Edge', 'Escape', 'Expedition', 'Explorer', 'F-150', 'Maverick', 'Mustang', 'Ranger', 'Territory'],
  'Chevrolet': ['Blazer', 'Camaro', 'Colorado', 'Equinox', 'Express', 'Silverado', 'Suburban', 'Tahoe', 'Trail Blazer', 'Traverse'],
  'Jeep': ['Cherokee', 'Compass', 'Gladiator', 'Grand Cherokee', 'Grand Wagoneer', 'Renegade', 'Wrangler'],
  'BMW': ['3 Series', '5 Series', '7 Series', 'M3', 'M5', 'X1', 'X2', 'X3', 'X5', 'X6', 'X7'],
  'Mercedes-Benz': ['A-Class', 'C-Class', 'E-Class', 'G-Class', 'GLA', 'GLB', 'GLC', 'GLE', 'GLS', 'S-Class'],
  'Lexus': ['ES', 'GX', 'IS', 'LC', 'LX', 'NX', 'RX', 'UX'],
  'Volkswagen': ['Atlas', 'Golf', 'ID.4', 'Jetta', 'Passat', 'Taos', 'Tiguan', 'Touareg'],
  'Audi': ['A3', 'A4', 'A6', 'Q3', 'Q5', 'Q7', 'Q8', 'RS5', 'S4'],
  'Subaru': ['Ascent', 'Crosstrek', 'Forester', 'Impreza', 'Legacy', 'Outback', 'WRX'],
  'Land Rover': ['Defender', 'Discovery', 'Discovery Sport', 'Range Rover', 'Range Rover Evoque', 'Range Rover Sport', 'Range Rover Velar'],
  'Dodge': ['Challenger', 'Charger', 'Durango', 'Ram 1500'],
  'RAM': ['1500', '2500', '3500', 'ProMaster'],
  'Acura': ['MDX', 'RDX', 'TLX'],
  'Infiniti': ['Q50', 'QX55', 'QX60', 'QX80'],
  'GMC': ['Acadia', 'Canyon', 'Sierra 1500', 'Terrain', 'Yukon'],
  'Volvo': ['S60', 'S90', 'V60', 'XC40', 'XC60', 'XC90'],
  'Porsche': ['Cayenne', 'Macan', 'Panamera', 'Taycan'],
  'Tesla': ['Model 3', 'Model S', 'Model X', 'Model Y'],
  'Renault': ['Duster', 'Fluence', 'Koleos', 'Logan', 'Sandero', 'Stepway'],
  'Peugeot': ['2008', '3008', '5008', '208'],
  'Isuzu': ['D-Max', 'MU-X', 'Trooper'],
  'Daihatsu': ['Boon', 'Hijet', 'Rocky', 'Terios'],
  'Buick': ['Enclave', 'Encore', 'Encore GX', 'Envision'],
  'Cadillac': ['CT5', 'Escalade', 'XT4', 'XT5', 'XT6'],
  'Lincoln': ['Aviator', 'Corsair', 'Navigator'],
  'Mini': ['Clubman', 'Countryman', 'Cooper', 'Paceman'],
  'Genesis': ['G70', 'G80', 'G90', 'GV70', 'GV80'],
}

// ── Normalization ─────────────────────────────────────────────────────────

function normalizeBodyType(val) {
  if (!val) return null
  const v = val.toLowerCase().trim()
  if (v.includes('sport utility') || v.includes('suv')) return 'SUV'
  if (v.includes('pickup') || v.includes('truck')) return 'Pickup'
  if (v.includes('hatchback') || v.includes('liftback') || v.includes('notchback')) return 'Hatchback'
  if (v.includes('crossover')) return 'Crossover'
  if (v.includes('sedan') || v.includes('saloon')) return 'Sedan'
  if (v.includes('convertible') || v.includes('cabriolet')) return 'Coupe'
  if (v.includes('coupe')) return 'Coupe'
  if (v.includes('minivan') || v.includes('cargo van') || v.includes('passenger van') || v.includes('van')) return 'Van'
  if (v.includes('wagon')) return 'Wagon'
  return null
}

function normalizeFuelType(val) {
  if (!val) return null
  const v = val.toLowerCase().trim()
  if (v.includes('diesel')) return 'Diesel'
  if (v.includes('plug-in') || v.includes('plug in')) return 'Híbrido'
  if (v.includes('hybrid')) return 'Híbrido'
  if (v.includes('electric')) return 'Eléctrico'
  if (v.includes('natural gas') || v.includes('cng')) return 'Gas natural'
  if (v.includes('lpg') || v.includes('propane') || v.includes('liquif')) return 'GLP'
  if (v.includes('flex') || v.includes('gasoline') || v.includes('petrol') || v === 'gas') return 'Gasolina'
  return null
}

function normalizeTransmission(val) {
  if (!val) return null
  const v = val.toLowerCase().trim()
  if (v.includes('e-cvt') || v.includes('ecvt')) return 'eCVT'
  if (v.includes('cvt') || v.includes('continuously variable')) return 'CVT'
  if (v.includes('dual clutch') || v.includes('dct')) return 'DCT'
  if (v.includes('semi') || v.includes('automated manual') || v === 'amt') return 'Semi-automático'
  if (v.includes('automatic') || v.includes('auto')) return 'Automático'
  if (v.includes('manual')) return 'Manual'
  return null
}

function normalizeDrivetrain(val) {
  if (!val) return null
  const v = val.toLowerCase().trim()
  if (v.includes('awd') || v.includes('all wheel') || v.includes('all-wheel')) return 'AWD'
  if (v.includes('4wd') || v.includes('4x4') || v.includes('four wheel') || v.includes('four-wheel')) return '4x4'
  if (v.includes('fwd') || v.includes('front wheel') || v.includes('front-wheel') || v === 'front') return 'FWD'
  if (v.includes('rwd') || v.includes('rear wheel') || v.includes('rear-wheel') || v === 'rear') return 'RWD'
  if (v === '2wd' || v.includes('2-wheel')) return 'FWD'
  return null
}

function titleCase(str) {
  return str.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
}

// ── Cache helpers ─────────────────────────────────────────────────────────

function daysFromNow(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000)
}

async function getCached(key) {
  try {
    const doc = await VehicleTemplate.findOne({ cacheKey: key })
    if (!doc) return null
    if (doc.expiresAt < new Date()) return null
    return doc.data
  } catch {
    return null
  }
}

async function setCache(key, type, source, data, ttlDays) {
  try {
    await VehicleTemplate.findOneAndUpdate(
      { cacheKey: key },
      { cacheKey: key, type, source, data, expiresAt: daysFromNow(ttlDays) },
      { upsert: true, new: true },
    )
  } catch {
    // non-critical — cache failure should not break the response
  }
}

// ── HTTP helpers ──────────────────────────────────────────────────────────

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const res = await fetch(url, { ...options, signal: controller.signal })
    return res
  } finally {
    clearTimeout(timer)
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

const YEAR_PROBE_CHUNK_SIZE = 8
const YEAR_PROBE_CHUNK_DELAY_MS = 150

async function probeYearsInChunks(make, model, candidateYears) {
  const results = []
  for (let i = 0; i < candidateYears.length; i += YEAR_PROBE_CHUNK_SIZE) {
    const chunk = candidateYears.slice(i, i + YEAR_PROBE_CHUNK_SIZE)
    const chunkResults = await Promise.all(
      chunk.map(async (year) => {
        try {
          const url = `${NHTSA_BASE}/GetModelsForMakeYear/make/${encodeURIComponent(make)}/modelyear/${year}?format=json`
          const res = await fetchWithTimeout(url)
          if (!res.ok) return null
          const data = await res.json()
          const hasModel = (data.Results ?? []).some(
            (m) => m.Model_Name?.toLowerCase() === model.toLowerCase(),
          )
          return hasModel ? year : null
        } catch {
          return null
        }
      }),
    )
    results.push(...chunkResults)
    if (i + YEAR_PROBE_CHUNK_SIZE < candidateYears.length) {
      await sleep(YEAR_PROBE_CHUNK_DELAY_MS)
    }
  }
  return results
}

async function fetchCarQuery(params) {
  const search = new URLSearchParams({ ...params, callback: 'q' }).toString()
  const url = `${CARQUERY_BASE}?${search}`
  const res = await fetchWithTimeout(url)
  if (!res.ok) throw new Error(`CarQuery HTTP ${res.status}`)
  const body = await res.text()
  // Strip JSONP wrapper: q({...});
  const json = body.replace(/^\w+\s*\(/, '').replace(/\);\s*$/, '')
  return JSON.parse(json)
}

// ── Stat helper: pick most common non-null value across trims ─────────────

function mostCommon(trims, extract, normalize) {
  const counts = {}
  for (const t of trims) {
    const normalized = normalize(extract(t))
    if (normalized) counts[normalized] = (counts[normalized] ?? 0) + 1
  }
  const sorted = Object.keys(counts).sort((a, b) => counts[b] - counts[a])
  return sorted[0] ?? null
}

// ── Public API ────────────────────────────────────────────────────────────

// GetAllMakes returns every registered manufacturer NHTSA tracks (industrial
// equipment, trailers, custom/artisan assemblers, etc.) — thousands of
// irrelevant entries for a car-dealership form. Restricting to these vehicle
// types keeps only real passenger cars, trucks, and SUVs/vans.
const MAKES_VEHICLE_TYPES = ['car', 'truck', 'multipurpose passenger vehicle (mpv)']

export async function getMakes() {
  const cached = await getCached('makes')
  if (cached) return cached

  try {
    const responses = await Promise.all(
      MAKES_VEHICLE_TYPES.map(async (vehicleType) => {
        const url = `${NHTSA_BASE}/GetMakesForVehicleType/${encodeURIComponent(vehicleType)}?format=json`
        const res = await fetchWithTimeout(url)
        if (!res.ok) throw new Error(`NHTSA HTTP ${res.status}`)
        const data = await res.json()
        return data.Results ?? []
      }),
    )

    const byName = new Map()
    for (const entry of responses.flat()) {
      const name = titleCase(entry.MakeName ?? '')
      if (!name || byName.has(name)) continue
      byName.set(name, { id: entry.MakeId, name })
    }

    const makes = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name))

    if (makes.length > 0) {
      const result = { makes }
      await setCache('makes', 'makes', 'nhtsa', result, TTL_DAYS_MAKES)
      return result
    }
  } catch {
    // fall through to hardcoded fallback
  }

  const result = {
    makes: FALLBACK_MAKES.map((name) => ({
      id: name.toLowerCase().replace(/\s+/g, '-'),
      name,
    })),
  }
  await setCache('makes', 'makes', 'fallback', result, 1)
  return result
}

export async function getModels(make) {
  if (!make) return { models: [] }

  const cacheKey = `models:${make.toLowerCase().replace(/\s+/g, '_')}`
  const cached = await getCached(cacheKey)
  if (cached) return cached

  try {
    const url = `${NHTSA_BASE}/GetModelsForMake/${encodeURIComponent(make)}?format=json`
    const res = await fetchWithTimeout(url)
    if (!res.ok) throw new Error(`NHTSA HTTP ${res.status}`)
    const data = await res.json()

    const seen = new Set()
    const models = (data.Results ?? [])
      .map((m) => titleCase(m.Model_Name))
      .filter((name) => {
        if (seen.has(name)) return false
        seen.add(name)
        return true
      })
      .sort((a, b) => a.localeCompare(b))
      // NHTSA doesn't expose per-model year ranges; getYears() falls back to a generous range when both are 0
      .map((name) => ({ name, yearBegin: 0, yearEnd: 0 }))

    if (models.length > 0) {
      const result = { models }
      await setCache(cacheKey, 'models', 'nhtsa', result, TTL_DAYS_MODELS)
      return result
    }
  } catch {
    // fall through to hardcoded fallback
  }

  // Curated fallback for popular brands
  const currentYear = new Date().getFullYear()
  const fallbackNames = FALLBACK_MODELS[make] ?? []
  const result = {
    models: fallbackNames.map((name) => ({ name, yearBegin: 2010, yearEnd: currentYear })),
  }
  if (result.models.length > 0) {
    await setCache(cacheKey, 'models', 'fallback', result, 1)
  }
  return result
}

export async function getYears(make, model) {
  if (!make || !model) return { years: [] }

  const cacheKey = `years:${make.toLowerCase().replace(/\s+/g, '_')}:${model.toLowerCase().replace(/\s+/g, '_')}`
  const cached = await getCached(cacheKey)
  if (cached) return cached

  const currentYear = new Date().getFullYear()
  const candidateYears = []
  for (let y = currentYear + 1; y >= 1995; y--) candidateYears.push(y)

  try {
    // NHTSA has no single "years for model" endpoint — probe GetModelsForMakeYear
    // per candidate year, in bounded-concurrency chunks (not all-at-once) to avoid
    // tripping NHTSA rate limiting under concurrent multi-user traffic. Result is
    // cached for 30 days, so this cost is paid once per make+model.
    const perYear = await probeYearsInChunks(make, model, candidateYears)
    const years = perYear.filter((y) => y !== null).sort((a, b) => b - a)
    if (years.length > 0) {
      const result = { years }
      await setCache(cacheKey, 'years', 'nhtsa', result, TTL_DAYS_YEARS)
      return result
    }
  } catch {
    // fall through to fallback range
  }

  // Fallback: generous range (1995 → current year)
  const years = []
  for (let y = currentYear; y >= 1995; y--) years.push(y)
  return { years }
}

export async function enrichVehicle(make, model, year) {
  if (!make || !model || !year) return { suggestions: null }

  const cacheKey = `trims:${make.toLowerCase().replace(/\s+/g, '_')}:${model.toLowerCase().replace(/\s+/g, '_')}:${year}`
  const cached = await getCached(cacheKey)
  if (cached) return cached

  try {
    const data = await fetchCarQuery({ cmd: 'getTrims', make, model, year })
    const trims = data.Trims ?? []
    if (!trims.length) return { suggestions: null }

    const bodyType = mostCommon(trims, (t) => t.model_body, normalizeBodyType)
    const fuelType = mostCommon(trims, (t) => t.model_engine_fuel, normalizeFuelType)
    const transmission = mostCommon(trims, (t) => t.model_transmission_type, normalizeTransmission)
    const drivetrain = mostCommon(trims, (t) => t.model_drive, normalizeDrivetrain)

    const first = trims[0]
    const cylinders = first?.model_engine_cyl ? Number(first.model_engine_cyl) : null
    const doors = first?.model_doors ? Number(first.model_doors) : null

    const suggestions = { bodyType, fuelType, transmission, drivetrain, cylinders, doors }
    const result = { suggestions }

    await setCache(cacheKey, 'trims', 'carquery', result, TTL_DAYS_TRIMS)
    return result
  } catch {
    return { suggestions: null }
  }
}

export async function decodeVin(vin) {
  if (!vin) return { vehicle: null }

  const normalized = vin.toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, '')
  const cacheKey = `vin:${normalized}`
  const cached = await getCached(cacheKey)
  if (cached) return cached

  try {
    const url = `${NHTSA_BASE}/DecodeVin/${encodeURIComponent(normalized)}?format=json`
    const res = await fetchWithTimeout(url)
    if (!res.ok) throw new Error(`NHTSA HTTP ${res.status}`)

    const data = await res.json()
    const results = data.Results ?? []

    const get = (variable) => {
      const entry = results.find((r) => r.Variable === variable)
      const v = entry?.Value
      if (!v || v === 'Not Applicable' || v === '0' || v === 'null' || v === '') return null
      return v
    }

    const brandRaw = get('Make')
    const modelRaw = get('Model')
    const yearRaw = get('Model Year')

    const vehicle = {
      brand: brandRaw ? titleCase(brandRaw) : null,
      model: modelRaw ? titleCase(modelRaw) : null,
      year: yearRaw ? Number(yearRaw) : null,
      bodyType: normalizeBodyType(get('Body Class')),
      fuelType: normalizeFuelType(get('Fuel Type - Primary')),
      transmission: normalizeTransmission(get('Transmission Style')),
      drivetrain: normalizeDrivetrain(get('Drive Type')),
      cylinders: get('Engine Number of Cylinders') ? Number(get('Engine Number of Cylinders')) : null,
    }

    const result = { vehicle }
    await setCache(cacheKey, 'vin', 'nhtsa', result, TTL_DAYS_VIN)
    return result
  } catch {
    return { vehicle: null }
  }
}
