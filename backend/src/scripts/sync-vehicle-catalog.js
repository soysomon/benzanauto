import 'dotenv/config'
import { connectDatabase, disconnectDatabase } from '../config/database.js'
import { syncCatalogFromInventory } from '../services/vehicleCatalog.service.js'
import { logger } from '../utils/logger.js'

// Registra en el catálogo administrable (VehicleBrand / VehicleModel) todas las
// marcas y modelos presentes en el inventario. Idempotente: nunca duplica ni
// modifica registros existentes. Uso: npm run catalog:sync [-- --inventory-only]
const scriptLogger = logger.child({ scope: 'script:sync-vehicle-catalog' })

async function run() {
  const includeDefaultMakes = !process.argv.includes('--inventory-only')
  await connectDatabase()
  const result = await syncCatalogFromInventory({ includeDefaultMakes })
  scriptLogger.info('vehicle_catalog_synced', { includeDefaultMakes, ...result })
  console.log(`Marcas creadas: ${result.brandsCreated} · Modelos creados: ${result.modelsCreated}`)
}

run()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await disconnectDatabase()
  })
