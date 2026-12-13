import { connectDatabase, disconnectDatabase } from '../config/database.js'
import { Vehicle } from '../models/Vehicle.js'
import { VehicleBrand } from '../models/VehicleBrand.js'
import { VehicleModel } from '../models/VehicleModel.js'
import { logger } from '../utils/logger.js'

const indexLogger = logger.child({ scope: 'script:sync-indexes' })

const MODELS = [Vehicle, VehicleBrand, VehicleModel]

function printDiff(modelName, diff) {
  const toCreate = Array.isArray(diff?.toCreate) ? diff.toCreate : []
  const toDrop = Array.isArray(diff?.toDrop) ? diff.toDrop : []

  indexLogger.info('vehicle_index_diff', {
    model: modelName,
    createCount: toCreate.length,
    dropCount: toDrop.length,
    toCreate,
    toDrop,
  })
}

async function run() {
  const shouldApply = process.argv.includes('--apply')

  await connectDatabase()

  try {
    for (const Model of MODELS) {
      const diff = await Model.diffIndexes()
      printDiff(Model.modelName, diff)

      if (!shouldApply) continue

      const result = await Model.syncIndexes()
      indexLogger.info('vehicle_indexes_synced', {
        model: Model.modelName,
        result,
      })
    }

    if (!shouldApply) {
      indexLogger.info('vehicle_index_diff_dry_run')
    }
  } finally {
    await disconnectDatabase()
  }
}

run().catch((error) => {
  indexLogger.error('vehicle_index_sync_failed', {
    error,
  })
  process.exitCode = 1
})
