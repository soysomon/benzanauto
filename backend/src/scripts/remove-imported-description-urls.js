import { connectDatabase, disconnectDatabase } from '../config/database.js'
import { Vehicle } from '../models/Vehicle.js'
import { recordAuditLog } from '../services/audit.service.js'
import { logger } from '../utils/logger.js'

const scriptLogger = logger.child({ scope: 'script:remove-imported-description-urls' })
const externalUrlPattern = /\s*Publicación externa:\s*https?:\/\/\S+\s*/gi

try {
  await connectDatabase()
  const vehicles = await Vehicle.find({
    externalSource: 'supercarros',
    description: externalUrlPattern,
  })

  const operations = vehicles.map((vehicle) => {
    const description = vehicle.description
      .replace(externalUrlPattern, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim()

    return {
      updateOne: {
        filter: { _id: vehicle._id },
        update: { $set: { description: description.length >= 20 ? description : 'Vehículo importado de Supercarros. Pendiente de revisión administrativa.' } },
      },
    }
  })

  if (operations.length > 0) {
    await Vehicle.bulkWrite(operations, { ordered: false })
  }

  await recordAuditLog({
    action: 'vehicle_import_description_urls_removed',
    metadata: { source: 'supercarros', affectedVehicles: operations.length },
  })
  scriptLogger.info('imported_description_urls_removed', { affectedVehicles: operations.length })
} catch (error) {
  scriptLogger.error('imported_description_urls_remove_failed', { error })
  process.exitCode = 1
} finally {
  await disconnectDatabase().catch(() => {})
}
