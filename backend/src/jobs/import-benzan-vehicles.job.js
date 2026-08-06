import { SupercarrosSource } from '../vehicle-import/sources/supercarros.source.js'
import { importDealerVehicles } from '../vehicle-import/services/vehicle-import.service.js'

export async function runBenzanVehicleImport({ dryRun = false } = {}) {
  return importDealerVehicles({
    source: new SupercarrosSource({ dealerUrl: 'https://www.supercarros.com/Dealers/benzanautoimport/' }),
    dryRun,
  })
}
