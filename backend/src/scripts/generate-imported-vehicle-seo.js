import { connectDatabase, disconnectDatabase } from '../config/database.js'
import { Vehicle } from '../models/Vehicle.js'
import { askGemini } from '../services/gemini.service.js'
import { recordAuditLog } from '../services/audit.service.js'
import { logger } from '../utils/logger.js'

const scriptLogger = logger.child({ scope: 'script:generate-imported-vehicle-seo' })
const requestedLimit = Number.parseInt(process.argv.find((arg) => arg.startsWith('--limit='))?.split('=')[1] ?? '', 10)
const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 500) : 500

function clean(value, max) {
  return String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/https?:\/\/\S+/gi, '').replace(/\s+/g, ' ').trim().slice(0, max)
}

function fallback(vehicle) {
  const details = [vehicle.year, vehicle.transmission, vehicle.fuelType, vehicle.color, vehicle.mileage ? `${vehicle.mileage.toLocaleString('es-DO')} km` : ''].filter(Boolean).join(' · ')
  return {
    description: clean(`${vehicle.title}. ${details}. Conoce esta unidad en Benzan Auto Import y coordina tu revisión con nuestro equipo.`, 5000),
    seoTitle: clean(`${vehicle.title} | Benzan Auto Import`, 70),
    seoDescription: clean(`${vehicle.title}. ${details}. Consulta disponibilidad en Benzan Auto Import.`, 160),
  }
}

function parseJson(response) {
  const match = String(response).match(/\{[\s\S]*\}/)
  if (!match) return null
  try { return JSON.parse(match[0]) } catch { return null }
}

function isSafeGenerated(content) {
  const combined = `${content?.description ?? ''} ${content?.seoTitle ?? ''} ${content?.seoDescription ?? ''}`
  return !/https?:\/\/|supercarros|disponib(?:le|ilidad)|en stock|importad[oa] de datos/i.test(combined)
}

async function generateSeo(vehicle) {
  const fallbackValue = fallback(vehicle)
  const facts = {
    title: vehicle.title, brand: vehicle.brand, model: vehicle.model, year: vehicle.year, price: vehicle.price,
    currency: vehicle.currency, mileage: vehicle.mileage, transmission: vehicle.transmission, fuelType: vehicle.fuelType,
    bodyType: vehicle.bodyType, drivetrain: vehicle.drivetrain, color: vehicle.color, features: vehicle.features, specs: Object.fromEntries(vehicle.specs ?? {}),
  }
  const response = await askGemini({
    systemPrompt: 'Eres redactor SEO automotriz para Benzan Auto Import en República Dominicana. Usa exclusivamente los datos entregados; no inventes equipamiento, condición, garantía, precio ni disponibilidad. No menciones sitios externos, importación de datos ni URLs. Responde sólo JSON válido.',
    message: `Crea contenido en español para este vehículo: ${JSON.stringify(facts)}. No declares ni sugieras disponibilidad, inventario, stock, contacto, garantía o precio promocional. Devuelve {"description":"90-130 palabras, natural y comercial","seoTitle":"máximo 70 caracteres","seoDescription":"máximo 160 caracteres"}.`,
  })
  const generated = parseJson(response)
  const content = {
    description: clean(generated?.description, 5000) || fallbackValue.description,
    seoTitle: clean(generated?.seoTitle, 70) || fallbackValue.seoTitle,
    seoDescription: clean(generated?.seoDescription, 160) || fallbackValue.seoDescription,
  }
  return isSafeGenerated(content) ? content : fallbackValue
}

try {
  await connectDatabase()
  const vehicles = await Vehicle.find({ externalSource: 'supercarros' }).sort({ createdAt: 1 }).limit(limit)
  let aiGenerated = 0
  let fallbackGenerated = 0
  let failed = 0

  for (const vehicle of vehicles) {
    try {
      let content
      try {
        content = await generateSeo(vehicle)
        aiGenerated += 1
      } catch (error) {
        content = fallback(vehicle)
        fallbackGenerated += 1
        scriptLogger.warn('vehicle_seo_ai_fallback', { vehicleId: String(vehicle._id), error })
      }
      vehicle.description = content.description
      vehicle.seoTitle = content.seoTitle
      vehicle.seoDescription = content.seoDescription
      await vehicle.save()
    } catch (error) {
      failed += 1
      scriptLogger.error('vehicle_seo_generation_failed', { vehicleId: String(vehicle._id), error })
    }
  }
  await recordAuditLog({ action: 'vehicle_import_seo_generated', metadata: { source: 'supercarros', processed: vehicles.length, aiGenerated, fallbackGenerated, failed } })
  scriptLogger.info('vehicle_seo_generation_completed', { processed: vehicles.length, aiGenerated, fallbackGenerated, failed })
} catch (error) {
  scriptLogger.error('vehicle_seo_generation_fatal', { error })
  process.exitCode = 1
} finally {
  await disconnectDatabase().catch(() => {})
}
