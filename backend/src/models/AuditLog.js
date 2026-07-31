import mongoose from 'mongoose'

const auditLogSchema = new mongoose.Schema({
  actorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
    index: true,
  },
  targetUserId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
    index: true,
  },
  // Rol del actor/target AL MOMENTO de la acción, capturado en el momento de escritura.
  // Deliberadamente separado del rol *actual* del usuario (que se obtiene vía populate y
  // puede haber cambiado desde entonces) para que el historial de auditoría sea preciso
  // incluso si luego se asciende, degrada o elimina a alguno de los dos usuarios.
  actorRole: {
    type: String,
    default: null,
    maxlength: 40,
  },
  targetRole: {
    type: String,
    default: null,
    maxlength: 40,
  },
  action: {
    type: String,
    required: true,
    trim: true,
    maxlength: 80,
    index: true,
  },
  ip: {
    type: String,
    default: null,
    maxlength: 80,
  },
  userAgent: {
    type: String,
    default: null,
    maxlength: 300,
  },
  reason: {
    type: String,
    default: null,
    maxlength: 300,
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {},
  },
}, {
  timestamps: true,
})

auditLogSchema.index({ createdAt: -1, action: 1 })

export const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema)
