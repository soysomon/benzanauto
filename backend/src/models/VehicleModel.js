import mongoose from 'mongoose'

const vehicleModelSchema = new mongoose.Schema({
  brand: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'VehicleBrand',
    required: true,
    index: true,
  },
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120,
  },
  normalizedName: {
    type: String,
    required: true,
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true })

// Un mismo modelo no puede repetirse dentro de la misma marca.
vehicleModelSchema.index({ brand: 1, normalizedName: 1 }, { unique: true, name: 'vehicle_model_brand_unique_idx' })
vehicleModelSchema.index({ brand: 1, isActive: 1, name: 1 })

export const VehicleModel = mongoose.models.VehicleModel || mongoose.model('VehicleModel', vehicleModelSchema)
