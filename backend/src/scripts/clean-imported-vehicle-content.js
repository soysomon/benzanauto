import { connectDatabase, disconnectDatabase } from '../config/database.js'
import { Vehicle } from '../models/Vehicle.js'
import { recordAuditLog } from '../services/audit.service.js'
import { logger } from '../utils/logger.js'

const scriptLogger = logger.child({ scope: 'script:clean-imported-vehicle-content' })
const sourceAttributionPattern = /\s*(?:Publicación externa:\s*https?:\/\/\S+|Vehículo importado de Supercarros\.?|Supercarros\.?)/gi

try {
  await connectDatabase()
  const vehicles = await Vehicle.find({ externalSource: 'supercarros' })
  const operations = vehicles.map((vehicle) => {
    const description = String(vehicle.description ?? '')
      .replace(sourceAttributionPattern, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim()
    const specs = vehicle.specs instanceof Map ? Object.fromEntries(vehicle.specs) : { ...(vehicle.specs ?? {}) }
    delete specs.sourceUrl
    delete specs.importedSource

    return {
      updateOne: {
        filter: { _id: vehicle._id },
        update: {
          $set: {
            description: description.length >= 20 ? description : 'Vehículo disponible para revisión y publicación en Benzan Auto Import.',
            specs,
          },
        },
      },
    }
  })

  if (operations.length > 0) await Vehicle.bulkWrite(operations, { ordered: false })
  await recordAuditLog({ action: 'vehicle_import_source_content_cleaned', metadata: { source: 'supercarros', affectedVehicles: operations.length } })
  scriptLogger.info('imported_vehicle_content_cleaned', { affectedVehicles: operations.length })
} catch (error) {
  scriptLogger.error('imported_vehicle_content_clean_failed', { error })
  process.exitCode = 1
} finally {
  await disconnectDatabase().catch(() => {})
}
