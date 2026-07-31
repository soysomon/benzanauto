import { ROLES, canAssignRole, canManageUser } from '../types/roles.js'
import { User } from '../models/User.js'
import { buildPaginationMeta, getPagination } from '../utils/pagination.js'
import { conflict, forbidden, notFound } from '../utils/api-error.js'
import {
  hashPassword,
  notifyUserBlockState,
  notifyUserCreated,
  revokeAllUserSessions,
} from './auth.service.js'
import { recordAuditLog } from './audit.service.js'
import { assertPasswordStrength, normalizeCredential } from '../utils/password-policy.js'

// Roles con "piso" protegido: el sistema nunca debe quedar sin al menos un usuario
// activo, no bloqueado y no eliminado en estos roles.
const PROTECTED_FLOOR_ROLES = new Set(['owner', 'superadmin'])

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

async function logDenied(actor, target, context, reason) {
  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    targetUserId: target.id,
    targetRole: target.role,
    action: 'unauthorized_admin_action_denied',
    ip: context.ipAddress,
    userAgent: context.userAgent,
    metadata: { reason },
  })
}

async function assertCanManageTarget(actor, target, context = {}) {
  if (!canManageUser(actor.role, target.role)) {
    await logDenied(actor, target, context, 'role_hierarchy_violation')
    throw forbidden('No puedes gestionar ese usuario.')
  }
}

/**
 * Owner gestionando a OTRO owner (reset password, bloqueo, baja, cambio de rol) exige que
 * exista más de un owner activo en el sistema ANTES de la acción — incluso para acciones
 * como resetear contraseña que no reducen por sí mismas el conteo de owners activos.
 * Es una política deliberada de cuatro-ojos: un único owner activo no puede, por sí solo,
 * tomar control de otra cuenta owner (aunque esté bloqueada); para ese caso extremo el
 * camino de recuperación es el script `create-owner-admin.js` con acceso directo al servidor.
 * unblockUser queda exento a propósito: desbloquear es la acción de recuperación en sí.
 */
async function assertMultipleActiveOwnersForCrossOwnerAction(actor, target) {
  if (actor.role !== 'owner' || target.role !== 'owner') return
  if (String(actor.id) === String(target.id)) return

  const activeOwners = await User.countDocuments({
    role: 'owner',
    isActive: true,
    isBlocked: false,
    deletedAt: null,
  })

  if (activeOwners < 2) {
    throw forbidden('Se requiere más de un owner activo para gestionar la cuenta de otro owner.')
  }
}

/**
 * Impide dejar el sistema sin ningún usuario activo/utilizable en un rol con piso protegido
 * (owner, superadmin). Sustituye a la antigua assertNotLastActiveSuperadmin: esa versión no
 * excluía a usuarios bloqueados del conteo de "activos", así que un superadmin bloqueado
 * (isBlocked=true, isActive=true) contaba como respaldo aunque no pudiera iniciar sesión.
 *
 * El piso de 'owner' es incondicional: siempre debe quedar al menos un owner activo, porque
 * solo un owner puede crear/gestionar a otro owner (sin eso, no hay forma de recuperar la
 * cuenta break-glass vía API).
 *
 * El piso de 'superadmin' es condicional: si ya existe al menos un owner activo, no hace
 * falta seguir exigiendo un superadmin — el owner puede recrear superadmins libremente en
 * cualquier momento (canAssignRole). El requisito estricto de "al menos un superadmin activo"
 * solo aplica si TAMPOCO hay ningún owner activo (p. ej. sistemas que todavía no adoptaron el
 * rol owner), preservando el comportamiento histórico para ese caso.
 */
async function assertNotLastActiveInRole(target, { nextRole, nextIsActive, nextIsBlocked, nextDeletedAt } = {}) {
  const role = target.role
  if (!PROTECTED_FLOOR_ROLES.has(role)) return

  const willKeepRole = (nextRole ?? role) === role
  const willBeActive = nextIsActive ?? target.isActive
  const willBeBlocked = nextIsBlocked ?? target.isBlocked
  const willBeDeleted = Boolean(nextDeletedAt ?? target.deletedAt)

  const remainsUsable = willKeepRole && willBeActive && !willBeBlocked && !willBeDeleted
  if (remainsUsable) return

  const remaining = await User.countDocuments({
    role,
    isActive: true,
    isBlocked: false,
    deletedAt: null,
    _id: { $ne: target._id },
  })

  if (remaining > 0) return

  if (role === 'superadmin') {
    const activeOwners = await User.countDocuments({ role: 'owner', isActive: true, isBlocked: false, deletedAt: null })
    if (activeOwners > 0) return
  }

  throw forbidden(`No puedes dejar el sistema sin un ${role} activo.`)
}

function resolveVisibleRoles(actor, query) {
  if (actor.role === 'owner') {
    // Por defecto un owner no ve a otros owners en el listado normal; hace falta el filtro
    // explícito includeOwners=true (pensado como "vista especial", no la vista de todos los días).
    if (query.includeOwners) return null
    return ROLES.filter((role) => role !== 'owner')
  }

  if (actor.role === 'superadmin') {
    // Un superadmin jamás ve a otros superadmins ni a owners, ni siquiera por ID directo.
    return ['admin', 'editor', 'viewer']
  }

  return []
}

function buildListFilter(query, actor) {
  const filter = { deletedAt: null }
  const visibleRoles = resolveVisibleRoles(actor, query)

  if (visibleRoles === null) {
    if (query.role) filter.role = query.role
  } else if (query.role) {
    filter.role = visibleRoles.includes(query.role) ? query.role : { $in: [] }
  } else {
    filter.role = { $in: visibleRoles }
  }

  if (typeof query.isActive === 'boolean') filter.isActive = query.isActive
  if (typeof query.isBlocked === 'boolean') filter.isBlocked = query.isBlocked

  if (query.search) {
    const regex = new RegExp(escapeRegExp(query.search), 'i')
    filter.$or = [
      { name: regex },
      { username: regex },
      { email: regex },
    ]
  }

  return filter
}

export async function listUsers(query, actor) {
  const { page, limit, skip } = getPagination(query, { defaultLimit: 20, maxLimit: 100 })
  const filter = buildListFilter(query, actor)

  const [data, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ])

  return {
    data: data.map((user) => user.toSafeJSON()),
    meta: buildPaginationMeta({ page, limit, total }),
  }
}

export async function getUserById(userId, actor, context = {}) {
  const target = await User.findById(userId)
  if (!target || target.deletedAt) throw notFound('Usuario no encontrado.')

  await assertCanManageTarget(actor, target, context)
  return target.toSafeJSON()
}

export async function createUser(payload, actor, context = {}) {
  if (!canAssignRole(actor.role, payload.role)) {
    throw forbidden('No puedes crear usuarios con ese rol.')
  }

  const normalizedUsername = normalizeCredential(payload.username)
  const normalizedEmail = payload.email ? normalizeCredential(payload.email) : undefined

  const [sameUsername, sameEmail] = await Promise.all([
    User.findOne({ username: normalizedUsername }),
    normalizedEmail ? User.findOne({ email: normalizedEmail }) : null,
  ])

  if (sameUsername) throw conflict('Ya existe un usuario con ese username.')
  if (sameEmail) throw conflict('Ya existe un usuario con ese correo.')

  assertPasswordStrength(payload.password, {
    username: normalizedUsername,
    email: normalizedEmail,
  })

  const user = await User.create({
    name: payload.name,
    username: normalizedUsername,
    email: normalizedEmail,
    passwordHash: await hashPassword(payload.password),
    role: payload.role,
    isActive: payload.isActive,
    isBlocked: false,
    mustChangePassword: payload.mustChangePassword ?? true,
    createdBy: actor.id,
    updatedBy: actor.id,
  })

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    targetUserId: user.id,
    targetRole: user.role,
    action: 'user_created',
    ip: context.ipAddress,
    userAgent: context.userAgent,
    metadata: {
      role: user.role,
      username: user.username,
      mustChangePassword: user.mustChangePassword,
    },
  })

  await notifyUserCreated(user)

  return user.toSafeJSON()
}

export async function updateUser(userId, payload, actor, context = {}) {
  const target = await User.findById(userId)
  if (!target || target.deletedAt) throw notFound('Usuario no encontrado.')

  await assertCanManageTarget(actor, target, context)

  if (payload.username && normalizeCredential(payload.username) !== target.username) {
    const sameUsername = await User.findOne({ username: normalizeCredential(payload.username), _id: { $ne: target._id } })
    if (sameUsername) throw conflict('Ya existe un usuario con ese username.')
    target.username = normalizeCredential(payload.username)
  }

  if (payload.email !== undefined) {
    const normalizedEmail = payload.email ? normalizeCredential(payload.email) : undefined
    if (normalizedEmail && normalizedEmail !== target.email) {
      const sameEmail = await User.findOne({ email: normalizedEmail, _id: { $ne: target._id } })
      if (sameEmail) throw conflict('Ya existe un usuario con ese correo.')
    }
    target.email = normalizedEmail
  }

  if (payload.name !== undefined) target.name = payload.name
  if (typeof payload.mustChangePassword === 'boolean') target.mustChangePassword = payload.mustChangePassword
  if (typeof payload.isActive === 'boolean') {
    if (actor.id === target.id && payload.isActive === false) {
      throw forbidden('No puedes desactivar tu propia cuenta.')
    }

    if (payload.isActive === false) {
      await assertMultipleActiveOwnersForCrossOwnerAction(actor, target)
    }

    await assertNotLastActiveInRole(target, { nextIsActive: payload.isActive })
    target.isActive = payload.isActive
  }

  target.updatedBy = actor.id
  await target.save()

  if (payload.isActive === false) {
    await revokeAllUserSessions(target.id, 'user_deactivated')
  }

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    targetUserId: target.id,
    targetRole: target.role,
    action: 'user_updated',
    ip: context.ipAddress,
    userAgent: context.userAgent,
    reason: payload.reason ?? null,
    metadata: {
      fields: Object.keys(payload),
      sessionsInvalidated: payload.isActive === false,
    },
  })

  return target.toSafeJSON()
}

export async function updateUserPassword(userId, payload, actor, context = {}) {
  const target = await User.findById(userId)
  if (!target || target.deletedAt) throw notFound('Usuario no encontrado.')

  await assertCanManageTarget(actor, target, context)
  if (actor.id === target.id) {
    throw forbidden('Usa el cambio de contraseña personal para tu propia cuenta.')
  }

  await assertMultipleActiveOwnersForCrossOwnerAction(actor, target)

  assertPasswordStrength(payload.password, {
    username: target.username,
    email: target.email,
  })

  const isSamePassword = await target.comparePassword(payload.password)
  if (isSamePassword) {
    throw conflict('La nueva contraseña no puede ser igual a la actual.')
  }

  target.passwordHash = await hashPassword(payload.password)
  target.passwordChangedAt = new Date()
  target.mustChangePassword = payload.mustChangePassword ?? true
  target.failedLoginAttempts = 0
  target.lockedUntil = null
  target.tokenVersion += 1
  target.updatedBy = actor.id
  await target.save()

  await revokeAllUserSessions(target.id, 'admin_password_reset')

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    targetUserId: target.id,
    targetRole: target.role,
    action: `${actor.role}_reset_${target.role}_password`,
    ip: context.ipAddress,
    userAgent: context.userAgent,
    reason: payload.reason ?? null,
    metadata: {
      byAdmin: true,
      mustChangePassword: target.mustChangePassword,
      sessionsInvalidated: true,
    },
  })

  return target.toSafeJSON()
}

export async function updateUserStatus(userId, payload, actor, context = {}) {
  return updateUser(userId, payload, actor, context)
}

export async function blockUser(userId, payload, actor, context = {}) {
  const target = await User.findById(userId)
  if (!target || target.deletedAt) throw notFound('Usuario no encontrado.')

  await assertCanManageTarget(actor, target, context)
  if (actor.id === target.id) {
    throw forbidden('No puedes bloquear tu propia cuenta.')
  }

  await assertMultipleActiveOwnersForCrossOwnerAction(actor, target)
  await assertNotLastActiveInRole(target, { nextIsBlocked: true })

  target.isBlocked = true
  target.updatedBy = actor.id
  await target.save()
  await revokeAllUserSessions(target.id, 'user_blocked')

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    targetUserId: target.id,
    targetRole: target.role,
    action: `${actor.role}_blocked_${target.role}`,
    ip: context.ipAddress,
    userAgent: context.userAgent,
    reason: payload?.reason ?? null,
    metadata: { sessionsInvalidated: true },
  })

  await notifyUserBlockState(target)

  return target.toSafeJSON()
}

export async function unblockUser(userId, payload, actor, context = {}) {
  const target = await User.findById(userId)
  if (!target || target.deletedAt) throw notFound('Usuario no encontrado.')

  await assertCanManageTarget(actor, target, context)

  target.isBlocked = false
  target.failedLoginAttempts = 0
  target.lockedUntil = null
  target.updatedBy = actor.id
  await target.save()

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    targetUserId: target.id,
    targetRole: target.role,
    action: `${actor.role}_unblocked_${target.role}`,
    ip: context.ipAddress,
    userAgent: context.userAgent,
    reason: payload?.reason ?? null,
    metadata: {},
  })

  await notifyUserBlockState(target)

  return target.toSafeJSON()
}

export async function updateUserRole(userId, payload, actor, context = {}) {
  const target = await User.findById(userId)
  if (!target || target.deletedAt) throw notFound('Usuario no encontrado.')

  await assertCanManageTarget(actor, target, context)
  if (!canAssignRole(actor.role, payload.role)) {
    throw forbidden('No puedes cambiar el rol de ese usuario.')
  }

  if (actor.id === target.id) {
    throw forbidden('No puedes cambiar tu propio rol.')
  }

  await assertMultipleActiveOwnersForCrossOwnerAction(actor, target)
  await assertNotLastActiveInRole(target, { nextRole: payload.role })

  const previousRole = target.role
  target.role = payload.role
  target.updatedBy = actor.id
  await target.save()
  await revokeAllUserSessions(target.id, 'role_changed')

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    targetUserId: target.id,
    targetRole: target.role,
    action: 'role_changed',
    ip: context.ipAddress,
    userAgent: context.userAgent,
    reason: payload.reason ?? null,
    metadata: {
      previousRole,
      role: target.role,
      sessionsInvalidated: true,
    },
  })

  return target.toSafeJSON()
}

export async function deleteUser(userId, actor, context = {}) {
  const target = await User.findById(userId)
  if (!target || target.deletedAt) throw notFound('Usuario no encontrado.')

  await assertCanManageTarget(actor, target, context)
  if (actor.id === target.id) {
    throw forbidden('No puedes eliminar tu propia cuenta.')
  }

  await assertMultipleActiveOwnersForCrossOwnerAction(actor, target)
  await assertNotLastActiveInRole(target, { nextDeletedAt: new Date(), nextIsActive: false })

  target.isActive = false
  target.isBlocked = true
  target.deletedAt = new Date()
  target.deletedBy = actor.id
  target.updatedBy = actor.id
  await target.save()
  await revokeAllUserSessions(target.id, 'user_deleted')

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    targetUserId: target.id,
    targetRole: target.role,
    action: 'user_deleted',
    ip: context.ipAddress,
    userAgent: context.userAgent,
    metadata: { sessionsInvalidated: true },
  })

  return target.toSafeJSON()
}
