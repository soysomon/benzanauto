// Espejo de backend/src/types/roles.js. Úsalo SOLO para mostrar/ocultar UI (qué botones,
// qué filas, qué campos). El backend revalida cada acción de forma independiente y es la
// única fuente de verdad real — nada aquí debe tratarse como control de seguridad.

export const ROLES = ['owner', 'superadmin', 'admin', 'editor', 'viewer']

export const ROLE_LABELS = Object.freeze({
  owner: 'Owner',
  superadmin: 'Superadmin',
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
})

export function isOwner(user) {
  return (user?.role ?? user) === 'owner'
}

export function isSuperAdmin(user) {
  return (user?.role ?? user) === 'superadmin'
}

export function isAdmin(user) {
  return (user?.role ?? user) === 'admin'
}

export function canAssignRole(actorRole, targetRole) {
  if (!ROLES.includes(targetRole)) return false
  if (targetRole === 'owner' || targetRole === 'superadmin') return actorRole === 'owner'
  if (actorRole === 'owner' || actorRole === 'superadmin') return true
  return false
}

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
