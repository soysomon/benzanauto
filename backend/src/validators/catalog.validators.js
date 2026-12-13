import { z } from 'zod'
import { booleanish, objectIdParam, trimmedString } from './common.validators.js'

// Letras (con acentos), números, espacios y signos habituales en nombres
// comerciales: "Mercedes-Benz", "Citroën", "CX-5", "Model 3", "C/K 1500".
const CATALOG_NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N}\s.&'+/()-]*$/u

const catalogName = (field, max) => trimmedString(field, { min: 1, max })
  .refine((value) => CATALOG_NAME_PATTERN.test(value), `${field} contiene caracteres no permitidos.`)

export const brandIdParamsSchema = z.object({ brandId: objectIdParam })

export const modelParamsSchema = z.object({
  brandId: objectIdParam,
  modelId: objectIdParam,
})

export const brandListQuerySchema = z.object({
  q: z.string().trim().max(80).optional().default(''),
  status: z.enum(['all', 'active', 'inactive']).optional().default('all'),
})

export const createBrandBodySchema = z.object({
  name: catalogName('El nombre de la marca', 80),
  isActive: booleanish.optional(),
}).strict()

export const updateBrandBodySchema = z.object({
  name: catalogName('El nombre de la marca', 80).optional(),
  isActive: booleanish.optional(),
}).strict().refine((body) => body.name !== undefined || body.isActive !== undefined, {
  message: 'No hay cambios para guardar.',
})

export const createModelBodySchema = z.object({
  name: catalogName('El nombre del modelo', 120),
  isActive: booleanish.optional(),
}).strict()

export const updateModelBodySchema = z.object({
  name: catalogName('El nombre del modelo', 120).optional(),
  isActive: booleanish.optional(),
}).strict().refine((body) => body.name !== undefined || body.isActive !== undefined, {
  message: 'No hay cambios para guardar.',
})

export const importBrandLogoBodySchema = z.object({
  url: z.string().trim().url('La URL del logo no es válida.').max(500),
  license: z.string().trim().max(160).optional().default(''),
}).strict()
