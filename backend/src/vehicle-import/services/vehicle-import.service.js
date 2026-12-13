import { recordAuditLog } from '../../services/audit.service.js'
import { logger } from '../../utils/logger.js'
import { parseDealerList } from '../parsers/dealer-list.parser.js'
import { parseVehicleDetail } from '../parsers/vehicle-detail.parser.js'
import { mapImportedVehicle } from '../mappers/vehicle.mapper.js'
import { validateImportedVehicle } from '../validators/imported-vehicle.validator.js'
import { upsertImportedVehicle } from '../repositories/vehicle.repository.js'
import { syncCatalogFromInventory } from '../../services/vehicleCatalog.service.js'

const importLogger = logger.child({ scope: 'vehicle-import:supercarros' })

export async function importDealerVehicles({ source, dryRun = false } = {}) {
  const summary = { detected: 0, created: 0, updated: 0, skipped: 0, failed: 0, failures: [] }
  const pendingPages = [source.dealerUrl]
  const visitedPages = new Set()
  const listings = new Map()

  while (pendingPages.length) {
    if (visitedPages.size >= 25) throw new Error('La paginación del dealer excede el límite de seguridad de 25 páginas.')
    const pageUrl = pendingPages.shift()
    if (visitedPages.has(pageUrl)) continue
    visitedPages.add(pageUrl)
    const parsed = parseDealerList(await source.fetchHtml(pageUrl), source.dealerUrl)
    parsed.listings.forEach((listing) => listings.set(listing.externalId, listing))
    parsed.pages.filter((url) => !visitedPages.has(url)).forEach((url) => pendingPages.push(url))
  }
  summary.detected = listings.size

  for (const listing of listings.values()) {
    try {
      const imported = parseVehicleDetail(await source.fetchHtml(listing.url), listing.url)
      const validation = validateImportedVehicle(mapImportedVehicle(imported))
      if (!validation.success) throw new Error(validation.error?.issues?.map((issue) => issue.message).join('; ') || validation.error?.message || 'Datos inválidos')
      if (dryRun) { summary.skipped += 1; continue }
      const { action } = await upsertImportedVehicle(validation.data)
      summary[action] += 1
      await recordAuditLog({ action: `vehicle_import_${action}`, metadata: { source: 'supercarros', externalId: imported.externalId, sourceUrl: imported.sourceUrl } })
    } catch (error) {
      summary.failed += 1
      const failure = { externalId: listing.externalId, sourceUrl: listing.url, message: error.message }
      summary.failures.push(failure)
      importLogger.error('vehicle_import_failed', { failure, error })
      await recordAuditLog({ action: 'vehicle_import_failed', metadata: { source: 'supercarros', ...failure } }).catch(() => {})
    }
  }
  if (!dryRun && (summary.created > 0 || summary.updated > 0)) {
    // Registra en el catálogo administrable las marcas/modelos nuevos que
    // trajo la importación, para que aparezcan en formularios y filtros.
    summary.catalog = await syncCatalogFromInventory({ includeDefaultMakes: false }).catch((error) => {
      importLogger.warn('vehicle_import_catalog_sync_failed', { error: error.message })
      return null
    })
  }
  importLogger.info('vehicle_import_completed', summary)
  await recordAuditLog({ action: 'vehicle_import_completed', metadata: { source: 'supercarros', ...summary, failures: summary.failures.slice(0, 25) } })
  return summary
}
