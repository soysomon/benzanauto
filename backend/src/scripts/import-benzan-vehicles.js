import { connectDatabase, disconnectDatabase } from '../config/database.js'
import { runBenzanVehicleImport } from '../jobs/import-benzan-vehicles.job.js'
import { logger } from '../utils/logger.js'

const scriptLogger = logger.child({ scope: 'script:import-benzan-vehicles' })
const dryRun = process.argv.includes('--dry-run')

try {
  await connectDatabase()
  const summary = await runBenzanVehicleImport({ dryRun })
  scriptLogger.info('import_benzan_vehicles_finished', summary)
  process.exitCode = summary.failed > 0 ? 2 : 0
} catch (error) {
  scriptLogger.error('import_benzan_vehicles_fatal', { error })
  process.exitCode = 1
} finally {
  await disconnectDatabase().catch(() => {})
}
