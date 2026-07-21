import 'dotenv/config'
import { connectDatabase, disconnectDatabase } from '../config/database.js'
import VehicleTemplate from '../models/VehicleTemplate.js'
import { logger } from '../utils/logger.js'

const scriptLogger = logger.child({ scope: 'script:clear-vehicle-template-cache' })

function readArg(name) {
  const index = process.argv.indexOf(`--${name}`)
  if (index === -1) return null
  return process.argv[index + 1] ?? null
}

async function run() {
  const cacheKey = readArg('key')
  const type = readArg('type')
  const all = process.argv.includes('--all')

  if (!cacheKey && !type && !all) {
    throw new Error(
      'Especifica --key <cacheKey> (ej. "makes"), --type <type> (ej. "makes"), o --all para borrar todo el caché de VehicleTemplate.',
    )
  }

  await connectDatabase()

  const filter = all ? {} : cacheKey ? { cacheKey } : { type }

  const before = await VehicleTemplate.find(filter, { cacheKey: 1, type: 1, source: 1, updatedAt: 1 }).lean()
  const result = await VehicleTemplate.deleteMany(filter)

  scriptLogger.warn('vehicle_template_cache_cleared', {
    filter,
    matchedDocuments: before,
    deletedCount: result.deletedCount,
  })

  console.log(`Documentos encontrados: ${before.length}`)
  for (const doc of before) {
    console.log(`  - cacheKey=${doc.cacheKey} type=${doc.type} source=${doc.source} updatedAt=${doc.updatedAt?.toISOString()}`)
  }
  console.log(`Documentos eliminados: ${result.deletedCount}`)
}

run()
  .then(async () => {
    await disconnectDatabase().catch(() => {})
    process.exit(0)
  })
  .catch(async (error) => {
    scriptLogger.error('vehicle_template_cache_clear_failed', { error })
    console.error(error.message)
    await disconnectDatabase().catch(() => {})
    process.exit(1)
  })
