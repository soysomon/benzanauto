import { asyncHandler } from '../../utils/async-handler.js'
import {
  getPublicVehicleBySlug,
  getRelatedVehicles,
  getVehicleShareMetadata,
  incrementPublicVehicleContact,
  listFeaturedVehicles,
  listPublicVehicles,
} from '../../services/vehicle.service.js'
import { getVehicleShareImage } from '../../services/vehicleShareImage.service.js'

function setCatalogCacheHeaders(res, { maxAge = 30, staleWhileRevalidate = 120 } = {}) {
  res.setHeader('Cache-Control', `public, max-age=${maxAge}, stale-while-revalidate=${staleWhileRevalidate}`)
  res.setHeader('Vary', 'Origin, Accept-Encoding')
}

export const index = asyncHandler(async (req, res) => {
  const response = await listPublicVehicles(req.validated.query)
  setCatalogCacheHeaders(res, { maxAge: 30, staleWhileRevalidate: 180 })
  res.json(response)
})

export const featured = asyncHandler(async (_req, res) => {
  const vehicles = await listFeaturedVehicles()
  setCatalogCacheHeaders(res, { maxAge: 60, staleWhileRevalidate: 300 })
  res.json({ data: vehicles })
})

export const show = asyncHandler(async (req, res) => {
  const vehicle = await getPublicVehicleBySlug(req.validated.params.slug, {
    ipAddress: req.ip,
  })

  setCatalogCacheHeaders(res, { maxAge: 60, staleWhileRevalidate: 300 })
  res.json({ vehicle })
})

export const related = asyncHandler(async (req, res) => {
  const vehicles = await getRelatedVehicles(req.validated.params.slug, req.validated.query)
  setCatalogCacheHeaders(res, { maxAge: 60, staleWhileRevalidate: 300 })
  res.json({ data: vehicles })
})

export const contact = asyncHandler(async (req, res) => {
  const result = await incrementPublicVehicleContact(req.validated.params.slug)
  res.status(200).json(result)
})

export const shareMetadata = asyncHandler(async (req, res) => {
  const share = await getVehicleShareMetadata(req.validated.params.slug)
  setCatalogCacheHeaders(res, { maxAge: 60, staleWhileRevalidate: 300 })
  res.json({ share })
})

export const shareImage = asyncHandler(async (req, res) => {
  const image = await getVehicleShareImage(req.validated.params.slug)

  if (req.get('if-none-match') === image.etag) {
    return res.status(304).end()
  }

  res.setHeader('Content-Type', 'image/jpeg')
  res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400')
  res.setHeader('ETag', image.etag)
  res.setHeader('Last-Modified', image.lastModified.toUTCString())
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
  return res.send(image.buffer)
})
