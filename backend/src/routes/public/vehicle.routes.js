import { Router } from 'express'
import * as vehicleController from '../../controllers/public/vehicle.controller.js'
import { validateRequest } from '../../middlewares/validate.middleware.js'
import {
  vehicleContactParamsSchema,
  publicVehicleListQuerySchema,
  publicRelatedVehicleQuerySchema,
  vehicleSlugParamsSchema,
} from '../../validators/vehicle.validators.js'

const router = Router()

router.get('/', validateRequest({ query: publicVehicleListQuerySchema }), vehicleController.index)
router.get('/featured', vehicleController.featured)
router.get(
  '/:slug/related',
  validateRequest({ params: vehicleSlugParamsSchema, query: publicRelatedVehicleQuerySchema }),
  vehicleController.related,
)
router.get('/:slug/share', validateRequest({ params: vehicleSlugParamsSchema }), vehicleController.shareMetadata)
router.get('/:slug/share-image', validateRequest({ params: vehicleSlugParamsSchema }), vehicleController.shareImage)
router.post('/:slug/contact', validateRequest({ params: vehicleContactParamsSchema }), vehicleController.contact)
router.get('/:slug', validateRequest({ params: vehicleSlugParamsSchema }), vehicleController.show)

export default router
