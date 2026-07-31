import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'

// Matriz de permisos owner > superadmin > admin/editor/viewer.
// Corre contra una MongoDB en memoria (mongodb-memory-server) — nunca toca la base real,
// aunque exista un backend/.env con MONGODB_URI de producción (ver nota de seguridad abajo).

let mongod
let User
let hashPassword
let listUsers
let blockUser
let updateUserPassword
let updateUserRole

const TEST_PASSWORD = 'Sup3r-Secure-Recovery-Pass!'

before(async () => {
  mongod = await MongoMemoryServer.create()

  // Seguridad: esto se ejecuta ANTES de importar cualquier módulo que dependa de
  // backend/src/config/env.js (que carga dotenv/config al importarse). dotenv, por
  // defecto, NO sobreescribe variables ya presentes en process.env — así que fijar
  // MONGODB_URI/JWT_SECRET aquí garantiza que las pruebas corran contra la base en
  // memoria y jamás contra el MONGODB_URI real de backend/.env, aunque exista.
  process.env.MONGODB_URI = mongod.getUri()
  process.env.JWT_SECRET = `test-secret-${'a'.repeat(32)}`
  process.env.NODE_ENV = 'test'
  process.env.SUPERADMIN_NAME = ''
  process.env.SUPERADMIN_USERNAME = ''
  process.env.SUPERADMIN_PASSWORD = ''

  await mongoose.connect(process.env.MONGODB_URI)

  ;({ User } = await import('../models/User.js'))
  ;({ hashPassword } = await import('./auth.service.js'))
  ;({ listUsers, blockUser, updateUserPassword, updateUserRole } = await import('./user.service.js'))
})

after(async () => {
  await mongoose.disconnect()
  await mongod.stop()
})

beforeEach(async () => {
  await User.deleteMany({})
})

let usernameCounter = 0
async function seedUser(role, overrides = {}) {
  usernameCounter += 1
  const doc = await User.create({
    name: overrides.name ?? `Test ${role} ${usernameCounter}`,
    username: overrides.username ?? `${role}-${usernameCounter}`,
    passwordHash: await hashPassword(TEST_PASSWORD),
    role,
    isActive: overrides.isActive ?? true,
    isBlocked: overrides.isBlocked ?? false,
    mustChangePassword: false,
  })
  return doc
}

function actorOf(userDoc) {
  return { id: userDoc.id, role: userDoc.role }
}

async function assertForbidden(promise) {
  await assert.rejects(promise, (error) => {
    assert.equal(error.statusCode, 403)
    return true
  })
}

test('owner puede resetear la contraseña de un superadmin', async () => {
  const owner = await seedUser('owner')
  const superadmin = await seedUser('superadmin')

  const result = await updateUserPassword(superadmin.id, { password: TEST_PASSWORD + '2' }, actorOf(owner), {})
  assert.equal(result.id, superadmin.id)

  const fresh = await User.findById(superadmin.id)
  assert.ok(await fresh.comparePassword(TEST_PASSWORD + '2'))
})

test('owner puede bloquear a un superadmin', async () => {
  const owner = await seedUser('owner')
  const superadmin = await seedUser('superadmin')

  await blockUser(superadmin.id, {}, actorOf(owner), {})

  const fresh = await User.findById(superadmin.id)
  assert.equal(fresh.isBlocked, true)
})

test('superadmin NO puede resetear la contraseña de otro superadmin', async () => {
  const actingSuperadmin = await seedUser('superadmin')
  const otherSuperadmin = await seedUser('superadmin')

  await assertForbidden(
    updateUserPassword(otherSuperadmin.id, { password: TEST_PASSWORD + '2' }, actorOf(actingSuperadmin), {}),
  )
})

test('superadmin NO puede bloquear a otro superadmin', async () => {
  const actingSuperadmin = await seedUser('superadmin')
  const otherSuperadmin = await seedUser('superadmin')

  await assertForbidden(blockUser(otherSuperadmin.id, {}, actorOf(actingSuperadmin), {}))
})

test('superadmin puede resetear la contraseña de un admin', async () => {
  const superadmin = await seedUser('superadmin')
  const admin = await seedUser('admin')

  const result = await updateUserPassword(admin.id, { password: TEST_PASSWORD + '2' }, actorOf(superadmin), {})
  assert.equal(result.id, admin.id)
})

test('superadmin puede bloquear a un admin', async () => {
  const superadmin = await seedUser('superadmin')
  const admin = await seedUser('admin')

  await blockUser(admin.id, {}, actorOf(superadmin), {})

  const fresh = await User.findById(admin.id)
  assert.equal(fresh.isBlocked, true)
})

test('admin no puede gestionar usuarios (bloquear ni resetear password), aunque se llame directo al service layer', async () => {
  const admin = await seedUser('admin')
  const editor = await seedUser('editor')

  await assertForbidden(blockUser(editor.id, {}, actorOf(admin), {}))
  await assertForbidden(updateUserPassword(editor.id, { password: TEST_PASSWORD + '2' }, actorOf(admin), {}))
})

test('superadmin no puede asignar el rol superadmin a nadie', async () => {
  const superadmin = await seedUser('superadmin')
  const admin = await seedUser('admin')

  await assertForbidden(updateUserRole(admin.id, { role: 'superadmin' }, actorOf(superadmin), {}))
})

test('solo owner puede asignar el rol superadmin', async () => {
  const owner = await seedUser('owner')
  const admin = await seedUser('admin')

  const result = await updateUserRole(admin.id, { role: 'superadmin' }, actorOf(owner), {})
  assert.equal(result.role, 'superadmin')
})

test('no se puede bloquear al último owner activo', async () => {
  // ownerB ya está inactivo (p. ej. se fue de la empresa); ownerA es el único owner activo.
  // Aunque ownerB conserva el rol owner y el service layer lo aceptaría como actor válido,
  // la regla de "más de un owner activo" impide que toque a ownerA — que es exactamente
  // la protección que evita dejar el sistema sin ningún owner operable.
  const ownerA = await seedUser('owner')
  const ownerB = await seedUser('owner', { isActive: false })

  await assertForbidden(blockUser(ownerA.id, {}, actorOf(ownerB), {}))

  const fresh = await User.findById(ownerA.id)
  assert.equal(fresh.isBlocked, false)
})

test('nadie puede bloquearse a sí mismo', async () => {
  const superadmin = await seedUser('superadmin')

  await assertForbidden(blockUser(superadmin.id, {}, actorOf(superadmin), {}))

  const owner = await seedUser('owner')
  await assertForbidden(blockUser(owner.id, {}, actorOf(owner), {}))
})

test('sin ningún owner activo en el sistema, sigue sin poder bloquearse al último superadmin activo (compatibilidad con sistemas sin owner)', async () => {
  // Solo un owner puede tocar a un superadmin (canManageUser), así que para ejercitar la
  // rama "no hay ningún owner activo" del piso de superadmin necesitamos un owner que exista
  // pero esté inactivo — igual que el escenario de "último owner activo" de arriba.
  const inactiveOwner = await seedUser('owner', { isActive: false })
  const onlySuperadmin = await seedUser('superadmin')

  await assertForbidden(blockUser(onlySuperadmin.id, {}, actorOf(inactiveOwner), {}))

  const fresh = await User.findById(onlySuperadmin.id)
  assert.equal(fresh.isBlocked, false)
})

test('un superadmin nunca ve cuentas owner (ni otros superadmin) en el listado', async () => {
  await seedUser('owner')
  await seedUser('superadmin')
  const actingSuperadmin = await seedUser('superadmin')
  await seedUser('admin')

  const { data } = await listUsers({}, actorOf(actingSuperadmin))
  const roles = data.map((user) => user.role)

  assert.ok(!roles.includes('owner'), `no debería incluir owner, roles vistos: ${roles.join(',')}`)
  assert.ok(!roles.includes('superadmin'), `no debería incluir superadmin, roles vistos: ${roles.join(',')}`)
  assert.ok(roles.includes('admin'))

  // Ni siquiera pidiéndolo explícito por filtro debería colarse un owner.
  const { data: filtered } = await listUsers({ role: 'owner' }, actorOf(actingSuperadmin))
  assert.equal(filtered.length, 0)
})
