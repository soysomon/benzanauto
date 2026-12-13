import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  listAdminBrands: vi.fn(),
  getAdminBrand: vi.fn(),
  createAdminBrand: vi.fn(),
  updateAdminBrand: vi.fn(),
  deleteAdminBrand: vi.fn(),
  uploadAdminBrandLogo: vi.fn(),
  deleteAdminBrandLogo: vi.fn(),
  findAdminBrandLogoCandidates: vi.fn(),
  importAdminBrandLogo: vi.fn(),
  createAdminModel: vi.fn(),
  updateAdminModel: vi.fn(),
  deleteAdminModel: vi.fn(),
}))

const session = vi.hoisted(() => ({ role: 'admin' }))

vi.mock('../lib/adminApi', () => api)
vi.mock('../hooks/useAdminPageSession', () => ({
  useAdminPageSession: () => ({
    token: 'cookie-session',
    user: { role: session.role, name: 'Tester' },
    loading: false,
    error: '',
    logout: () => {},
  }),
}))

const { default: AdminCatalogPage } = await import('./AdminCatalogPage')

const TOYOTA = {
  id: 'b1',
  name: 'Toyota',
  slug: 'toyota',
  isActive: true,
  logo: { url: '/uploads/brands/b1/logo.svg', source: 'wikimedia', license: 'Public domain' },
  logoUrl: '/uploads/brands/b1/logo.svg',
  modelsCount: 2,
  vehiclesCount: 3,
}

const TOYOTA_DETAIL = {
  ...TOYOTA,
  models: [
    { id: 'm1', brandId: 'b1', name: 'Hilux', isActive: true, vehiclesCount: 3 },
    { id: 'm2', brandId: 'b1', name: 'Yaris', isActive: true, vehiclesCount: 0 },
  ],
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/admin/catalog']}>
      <AdminCatalogPage />
    </MemoryRouter>,
  )
}

describe('AdminCatalogPage', () => {
  beforeEach(() => {
    session.role = 'admin'
    Object.values(api).forEach((fn) => fn.mockReset())
    api.listAdminBrands.mockResolvedValue({ data: [TOYOTA, { ...TOYOTA, id: 'b2', name: 'Changan', slug: 'changan', logo: null, logoUrl: '', modelsCount: 0, vehiclesCount: 0 }] })
    api.getAdminBrand.mockResolvedValue({ brand: TOYOTA_DETAIL })
  })

  it('lista marcas con su logo, conteos y aviso de logo faltante', async () => {
    renderPage()

    const list = await screen.findByRole('list', { name: 'Marcas registradas' })
    expect(within(list).getByText('Toyota')).toBeInTheDocument()
    expect(within(list).getByText('2 modelos · 3 vehículos')).toBeInTheDocument()
    expect(within(list).getByText('Sin logo')).toBeInTheDocument()
    expect(within(list).getByAltText('Logo Toyota')).toHaveAttribute('src', '/uploads/brands/b1/logo.svg')
  })

  it('protege la integridad: no permite eliminar marcas ni modelos con vehículos', async () => {
    renderPage()
    fireEvent.click(await screen.findByText('Toyota'))

    const deleteBrand = await screen.findByRole('button', { name: 'Eliminar marca' })
    expect(deleteBrand).toBeDisabled()

    const rows = screen.getAllByRole('listitem').filter((item) => within(item).queryByText(/^(Hilux|Yaris)$/))
    const hilux = rows.find((row) => within(row).queryByText('Hilux'))
    const yaris = rows.find((row) => within(row).queryByText('Yaris'))
    expect(within(hilux).getByRole('button', { name: 'Eliminar' })).toBeDisabled()
    expect(within(yaris).getByRole('button', { name: 'Eliminar' })).toBeEnabled()
  })

  it('muestra el error del servidor al crear una marca duplicada', async () => {
    api.createAdminBrand.mockRejectedValue(Object.assign(new Error('Ya existe la marca "Toyota".'), { status: 409 }))
    renderPage()
    await screen.findByText('Toyota')

    fireEvent.change(screen.getByLabelText('Nombre de la nueva marca'), { target: { value: 'TOYOTA' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }))

    expect(await screen.findByText('Ya existe la marca "Toyota".')).toBeInTheDocument()
    expect(api.createAdminBrand).toHaveBeenCalledWith('cookie-session', { name: 'TOYOTA' })
  })

  it('busca logos con IA e importa el candidato elegido', async () => {
    api.findAdminBrandLogoCandidates.mockResolvedValue({
      brandId: 'b1',
      brandName: 'Toyota',
      ranking: 'ai',
      candidates: [{
        id: 'wikimedia:1',
        source: 'wikimedia',
        title: 'Toyota carlogo.svg',
        url: 'https://upload.wikimedia.org/wikipedia/commons/x/Toyota.svg',
        previewUrl: 'https://upload.wikimedia.org/thumb.png',
        license: 'Public domain',
        reason: 'Emblema oficial vigente.',
        recommended: true,
      }],
    })
    api.importAdminBrandLogo.mockResolvedValue({ brand: TOYOTA_DETAIL })

    renderPage()
    fireEvent.click(await screen.findByText('Toyota'))
    fireEvent.click(await screen.findByRole('button', { name: /Buscar logo con IA/ }))

    expect(await screen.findByText('Recomendado')).toBeInTheDocument()
    expect(screen.getByText('Emblema oficial vigente.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Usar este logo' }))
    await waitFor(() => expect(api.importAdminBrandLogo).toHaveBeenCalledWith('cookie-session', 'b1', {
      url: 'https://upload.wikimedia.org/wikipedia/commons/x/Toyota.svg',
      license: 'Public domain',
    }))
  })

  it('un viewer puede consultar pero no editar', async () => {
    session.role = 'viewer'
    renderPage()
    fireEvent.click(await screen.findByText('Toyota'))
    await screen.findByText('Hilux')

    expect(screen.queryByLabelText('Nombre de la nueva marca')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Buscar logo con IA/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Eliminar marca' })).not.toBeInTheDocument()
  })
})
