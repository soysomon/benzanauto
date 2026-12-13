import { Router } from 'express'
import * as catalogController from '../../controllers/admin/catalog.controller.js'
import { authenticateAdmin, requireAdminCsrf } from '../../middlewares/auth.middleware.js'
import { requirePermission } from '../../middlewares/authorize.middleware.js'
import { brandLogoUpload } from '../../middlewares/upload.middleware.js'
import { validateRequest } from '../../middlewares/validate.middleware.js'
import {
  brandIdParamsSchema,
  brandListQuerySchema,
  createBrandBodySchema,
  createModelBodySchema,
  importBrandLogoBodySchema,
  modelParamsSchema,
  updateBrandBodySchema,
  updateModelBodySchema,
} from '../../validators/catalog.validators.js'

const router = Router()

router.use(authenticateAdmin)
router.use(requireAdminCsrf)

router.get('/brands', requirePermission('readAdmin'), validateRequest({ query: brandListQuerySchema }), catalogController.listBrands)
router.post('/brands', requirePermission('manageVehicles'), validateRequest({ body: createBrandBodySchema }), catalogController.storeBrand)
router.get('/brands/:brandId', requirePermission('readAdmin'), validateRequest({ params: brandIdParamsSchema }), catalogController.showBrand)
router.patch('/brands/:brandId', requirePermission('manageVehicles'), validateRequest({ params: brandIdParamsSchema, body: updateBrandBodySchema }), catalogController.updateBrandHandler)
router.delete('/brands/:brandId', requirePermission('deleteVehicles'), validateRequest({ params: brandIdParamsSchema }), catalogController.destroyBrand)

router.post('/brands/:brandId/logo', requirePermission('manageVehicles'), validateRequest({ params: brandIdParamsSchema }), brandLogoUpload.single('logo'), catalogController.uploadLogo)
router.delete('/brands/:brandId/logo', requirePermission('manageVehicles'), validateRequest({ params: brandIdParamsSchema }), catalogController.destroyLogo)
router.get('/brands/:brandId/logo-candidates', requirePermission('manageVehicles'), validateRequest({ params: brandIdParamsSchema }), catalogController.logoCandidates)
router.post('/brands/:brandId/logo/import', requirePermission('manageVehicles'), validateRequest({ params: brandIdParamsSchema, body: importBrandLogoBodySchema }), catalogController.importLogo)

router.post('/brands/:brandId/models', requirePermission('manageVehicles'), validateRequest({ params: brandIdParamsSchema, body: createModelBodySchema }), catalogController.storeModel)
router.patch('/brands/:brandId/models/:modelId', requirePermission('manageVehicles'), validateRequest({ params: modelParamsSchema, body: updateModelBodySchema }), catalogController.updateModelHandler)
router.delete('/brands/:brandId/models/:modelId', requirePermission('deleteVehicles'), validateRequest({ params: modelParamsSchema }), catalogController.destroyModel)

export default router
