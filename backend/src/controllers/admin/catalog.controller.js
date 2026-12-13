import { asyncHandler } from '../../utils/async-handler.js'
import {
  createBrand,
  createModel,
  deleteBrand,
  deleteModel,
  getAdminBrand,
  listAdminBrands,
  updateBrand,
  updateModel,
} from '../../services/vehicleCatalog.service.js'
import {
  findBrandLogoCandidates,
  importBrandLogoFromSource,
  removeBrandLogo,
  uploadBrandLogo,
} from '../../services/brandLogo.service.js'

function getActorContext(req) {
  return {
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
  }
}

export const listBrands = asyncHandler(async (req, res) => {
  const data = await listAdminBrands(req.validated.query)
  res.json({ data })
})

export const showBrand = asyncHandler(async (req, res) => {
  const brand = await getAdminBrand(req.validated.params.brandId)
  res.json({ brand })
})

export const storeBrand = asyncHandler(async (req, res) => {
  const brand = await createBrand(req.validated.body, req.auth.user, getActorContext(req))
  res.status(201).json({ message: 'Marca creada correctamente.', brand })
})

export const updateBrandHandler = asyncHandler(async (req, res) => {
  const { brand, vehiclesUpdated } = await updateBrand(
    req.validated.params.brandId,
    req.validated.body,
    req.auth.user,
    getActorContext(req),
  )
  res.json({
    message: vehiclesUpdated > 0
      ? `Marca actualizada. ${vehiclesUpdated} vehículo(s) actualizados con el nuevo nombre.`
      : 'Marca actualizada correctamente.',
    brand,
    vehiclesUpdated,
  })
})

export const destroyBrand = asyncHandler(async (req, res) => {
  await deleteBrand(req.validated.params.brandId, req.auth.user, getActorContext(req))
  res.status(204).send()
})

export const storeModel = asyncHandler(async (req, res) => {
  const model = await createModel(req.validated.params.brandId, req.validated.body, req.auth.user, getActorContext(req))
  res.status(201).json({ message: 'Modelo creado correctamente.', model })
})

export const updateModelHandler = asyncHandler(async (req, res) => {
  const { model, vehiclesUpdated } = await updateModel(
    req.validated.params.brandId,
    req.validated.params.modelId,
    req.validated.body,
    req.auth.user,
    getActorContext(req),
  )
  res.json({
    message: vehiclesUpdated > 0
      ? `Modelo actualizado. ${vehiclesUpdated} vehículo(s) actualizados con el nuevo nombre.`
      : 'Modelo actualizado correctamente.',
    model,
    vehiclesUpdated,
  })
})

export const destroyModel = asyncHandler(async (req, res) => {
  await deleteModel(req.validated.params.brandId, req.validated.params.modelId, req.auth.user, getActorContext(req))
  res.status(204).send()
})

export const uploadLogo = asyncHandler(async (req, res) => {
  const brand = await uploadBrandLogo(req.validated.params.brandId, req.file, req.auth.user, getActorContext(req))
  res.status(201).json({ message: 'Logo actualizado correctamente.', brand })
})

export const destroyLogo = asyncHandler(async (req, res) => {
  const brand = await removeBrandLogo(req.validated.params.brandId, req.auth.user, getActorContext(req))
  res.json({ message: 'Logo eliminado.', brand })
})

export const logoCandidates = asyncHandler(async (req, res) => {
  const result = await findBrandLogoCandidates(req.validated.params.brandId)
  res.json(result)
})

export const importLogo = asyncHandler(async (req, res) => {
  const brand = await importBrandLogoFromSource(
    req.validated.params.brandId,
    req.validated.body,
    req.auth.user,
    getActorContext(req),
  )
  res.status(201).json({ message: 'Logo importado y optimizado correctamente.', brand })
})
