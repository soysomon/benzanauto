import mongoose from 'mongoose'

export const BRAND_LOGO_SOURCES = ['upload', 'simple-icons', 'wikimedia']

const brandLogoSchema = new mongoose.Schema({
  url: { type: String, required: true },
  path: { type: String, required: true },
  mimeType: { type: String, required: true },
  width: { type: Number, default: null },
  height: { type: Number, default: null },
  size: { type: Number, default: 0 },
  source: { type: String, enum: BRAND_LOGO_SOURCES, default: 'upload' },
  // URL original cuando el logo se obtuvo con el buscador asistido.
  sourceUrl: { type: String, default: '', maxlength: 500 },
  license: { type: String, default: '', maxlength: 160 },
}, { _id: false, timestamps: true })

const vehicleBrandSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 80,
  },
  // Clave de comparación (sin acentos, signos ni mayúsculas). Única: es la
  // barrera definitiva contra duplicados, incluso ante peticiones simultáneas.
  normalizedName: {
    type: String,
    required: true,
    unique: true,
    index: true,
  },
  slug: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 100,
  },
  logo: {
    type: brandLogoSchema,
    default: null,
  },
  isActive: {
    type: Boolean,
    default: true,
    index: true,
  },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true })

vehicleBrandSchema.index({ isActive: 1, name: 1 })

export const VehicleBrand = mongoose.models.VehicleBrand || mongoose.model('VehicleBrand', vehicleBrandSchema)
