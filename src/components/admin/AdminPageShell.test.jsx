import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import AdminPageShell from './AdminPageShell'

function buildSessionState(role) {
  return {
    user: { role, name: 'Test User' },
    loading: false,
    error: '',
    logout: () => {},
  }
}

function renderShell(role, { allowedRoles } = {}) {
  return render(
    <MemoryRouter initialEntries={['/admin']}>
      <AdminPageShell
        title="Panel"
        sessionState={buildSessionState(role)}
        allowedRoles={allowedRoles}
      >
        <div>contenido protegido</div>
      </AdminPageShell>
    </MemoryRouter>,
  )
}

describe('AdminPageShell — navegación según rol', () => {
  it('owner ve los links de Usuarios, Auditoría y Campañas', () => {
    renderShell('owner')

    expect(screen.getByRole('link', { name: 'Usuarios' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Auditoría' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Campañas' })).toBeInTheDocument()
  })

  it('superadmin también ve Usuarios y Auditoría', () => {
    renderShell('superadmin')

    expect(screen.getByRole('link', { name: 'Usuarios' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Auditoría' })).toBeInTheDocument()
  })

  it('admin no ve los links de Usuarios ni Auditoría, pero sí ve Campañas', () => {
    renderShell('admin')

    expect(screen.queryByRole('link', { name: 'Usuarios' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Auditoría' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Campañas' })).toBeInTheDocument()
  })

  it('viewer no ve ninguno de los links administrativos sensibles', () => {
    renderShell('viewer')

    expect(screen.queryByRole('link', { name: 'Usuarios' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Auditoría' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Campañas' })).not.toBeInTheDocument()
  })

  it('bloquea la página completa cuando allowedRoles no incluye el rol del actor', () => {
    renderShell('admin', { allowedRoles: ['owner', 'superadmin'] })

    expect(screen.getByText(/Acceso restringido/i)).toBeInTheDocument()
    expect(screen.queryByText('contenido protegido')).not.toBeInTheDocument()
  })

  it('owner sí puede entrar a una página con allowedRoles owner/superadmin', () => {
    renderShell('owner', { allowedRoles: ['owner', 'superadmin'] })

    expect(screen.getByText('contenido protegido')).toBeInTheDocument()
    expect(screen.queryByText(/Acceso restringido/i)).not.toBeInTheDocument()
  })
})
