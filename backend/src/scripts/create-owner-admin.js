import 'dotenv/config'
import { connectDatabase, disconnectDatabase } from '../config/database.js'
import { User } from '../models/User.js'
import { hashPassword, revokeAllUserSessions } from '../services/auth.service.js'
import { recordAuditLog } from '../services/audit.service.js'
import { logger } from '../utils/logger.js'
import { assertPasswordStrength, normalizeCredential } from '../utils/password-policy.js'

// Script MANUAL de recuperación/bootstrap para la cuenta owner ("break-glass account").
// A propósito NO se ejecuta automáticamente en cada arranque del servidor (a diferencia del
// bootstrap de superadmin en server.js) — correrlo exige acceso directo al servidor/CLI,
// que es justamente la barrera de seguridad deseada para un rol de recuperación de máximo
// privilegio. Ejecutar con:
//   OWNER_ADMIN_EMAIL=... OWNER_ADMIN_PASSWORD=... OWNER_ADMIN_NAME=... \
//     node backend/src/scripts/create-owner-admin.js

const scriptLogger = logger.child({ scope: 'script:create-owner-admin' })

function readArg(name) {
  const index = process.argv.indexOf(`--${name}`)
  if (index === -1) return null
  return process.argv[index + 1] ?? null
}

function deriveUsernameFromEmail(email) {
  const local = String(email).split('@')[0] ?? ''
  return local.toLowerCase().replace(/[^a-z0-9._-]/g, '-').slice(0, 60) || 'owner'
}

async function run() {
  const email = normalizeCredential(readArg('email') ?? process.env.OWNER_ADMIN_EMAIL)
  const password = readArg('password') ?? process.env.OWNER_ADMIN_PASSWORD
  const name = (readArg('name') ?? process.env.OWNER_ADMIN_NAME ?? '').trim()
  const username = normalizeCredential(readArg('username') ?? process.env.OWNER_ADMIN_USERNAME ?? deriveUsernameFromEmail(email))

  if (!email) throw new Error('Falta OWNER_ADMIN_EMAIL (o --email).')
  if (!password) throw new Error('Falta OWNER_ADMIN_PASSWORD (o --password).')
  if (!name) throw new Error('Falta OWNER_ADMIN_NAME (o --name).')

  await connectDatabase()

  assertPasswordStrength(password, { username, email })

  const existing = await User.findOne({
    $or: [{ email }, { username }],
  })

  let user
  let wasCreated = false

  if (existing) {
    if (existing.role !== 'owner' && existing.role !== 'superadmin') {
      // Evita pisar por accidente una cuenta admin/editor/viewer que coincida en email/username.
      throw new Error(
        `Ya existe un usuario "${existing.username}" con rol "${existing.role}" y ese email/username. `
        + 'Usa un email/username distinto o resuelve el conflicto manualmente antes de asignarle owner.',
      )
    }

    existing.name = name
    existing.email = email
    existing.username = username
    existing.role = 'owner'
    existing.passwordHash = await hashPassword(password)
    existing.passwordChangedAt = new Date()
    existing.mustChangePassword = false
    existing.isActive = true
    existing.isBlocked = false
    existing.failedLoginAttempts = 0
    existing.lockedUntil = null
    existing.deletedAt = null
    existing.deletedBy = null
    existing.tokenVersion += 1
    existing.updatedBy = existing.updatedBy ?? existing._id
    await existing.save()
    await revokeAllUserSessions(existing.id, 'owner_admin_script_reset')
    user = existing
  } else {
    user = await User.create({
      name,
      username,
      email,
      passwordHash: await hashPassword(password),
      role: 'owner',
      isActive: true,
      isBlocked: false,
      mustChangePassword: false,
    })
    wasCreated = true
  }

  await recordAuditLog({
    actorId: null,
    actorRole: null,
    targetUserId: user.id,
    targetRole: 'owner',
    action: wasCreated ? 'owner_admin_created_via_script' : 'owner_admin_updated_via_script',
    ip: null,
    userAgent: 'cli:create-owner-admin.js',
    metadata: { username: user.username },
  })

  scriptLogger.warn('owner_admin_ready', {
    userId: user.id,
    username: user.username,
    wasCreated,
  })
}

run()
  .then(async () => {
    await disconnectDatabase().catch(() => {})
    process.exit(0)
  })
  .catch(async (error) => {
    scriptLogger.error('create_owner_admin_failed', { error })
    await disconnectDatabase().catch(() => {})
    process.exit(1)
  })
