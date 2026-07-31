export const ROLES = ['owner', 'superadmin', 'admin', 'editor', 'viewer']

export const ROLE_PERMISSIONS = Object.freeze({
  readAdmin: ['owner', 'superadmin', 'admin', 'editor', 'viewer'],
  manageVehicles: ['owner', 'superadmin', 'admin', 'editor'],
  manageCampaigns: ['owner', 'superadmin', 'admin', 'editor'],
  deleteVehicles: ['owner', 'superadmin', 'admin'],
  // Gate de router para /api/admin/users y /api/admin/audit: owner y superadmin entran,
  // pero la matriz fina (quién puede ver/tocar a quién) se resuelve por-target en el service layer.
  manageAllUsers: ['owner', 'superadmin'],
})

export function isRole(value) {
  return ROLES.includes(value)
}

export function hasPermission(role, permission) {
  return ROLE_PERMISSIONS[permission]?.includes(role) ?? false
}

export function isOwner(user) {
  return (user?.role ?? user) === 'owner'
}

export function isSuperAdmin(user) {
  return (user?.role ?? user) === 'superadmin'
}

export function isAdmin(user) {
  return (user?.role ?? user) === 'admin'
}

/**
 * Quién puede asignar qué rol a un usuario (crear o cambiar de rol).
 * - owner puede asignar cualquier rol, incluido owner y superadmin.
 * - superadmin puede asignar admin/editor/viewer, pero NUNCA owner ni superadmin
 *   (evita que un superadmin se cree un par o se autoescale).
 * - admin/editor/viewer no pueden asignar ningún rol administrativo.
 */
export function canAssignRole(actorRole, targetRole) {
  if (!isRole(targetRole)) return false
  if (targetRole === 'owner' || targetRole === 'superadmin') return actorRole === 'owner'
  if (actorRole === 'owner' || actorRole === 'superadmin') return true
  return false
}

/**
 * Visibilidad/gestión base por rol de destino (sin considerar reglas de "último activo",
 * que se validan aparte porque dependen del estado actual de la base de datos).
 * - owner puede ver y gestionar a cualquiera, incluidos otros owners.
 * - superadmin puede ver y gestionar admin/editor/viewer, pero nunca a otro superadmin ni a owner.
 * - admin/editor/viewer no gestionan a nadie.
 */
export function canManageUser(actorRole, targetRole) {
  if (actorRole === 'owner') return true
  if (actorRole === 'superadmin') return ['admin', 'editor', 'viewer'].includes(targetRole)
  return false
}

export function canSeeUser(actorRole, targetRole) {
  return canManageUser(actorRole, targetRole)
}

export function canResetPassword(actorRole, targetRole) {
  return canManageUser(actorRole, targetRole)
}

export function canBlockUser(actorRole, targetRole) {
  return canManageUser(actorRole, targetRole)
}

export function canChangeRole(actorRole, targetRole) {
  return canManageUser(actorRole, targetRole)
}
