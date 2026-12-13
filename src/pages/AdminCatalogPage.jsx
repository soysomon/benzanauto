import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import AdminPageShell from '../components/admin/AdminPageShell'
import BrandLogo from '../components/ui/BrandLogo'
import FloatingToast from '../components/ui/FloatingToast'
import StatePanel from '../components/ui/StatePanel'
import { useAdminPageSession } from '../hooks/useAdminPageSession'
import { canDeleteVehicleCatalog, canManageVehicleCatalog } from '../../shared/roles.js'
import {
  createAdminBrand,
  createAdminModel,
  deleteAdminBrand,
  deleteAdminBrandLogo,
  deleteAdminModel,
  findAdminBrandLogoCandidates,
  getAdminBrand,
  importAdminBrandLogo,
  listAdminBrands,
  updateAdminBrand,
  updateAdminModel,
  uploadAdminBrandLogo,
} from '../lib/adminApi'

const STATUS_FILTERS = [
  { value: 'all', label: 'Todas' },
  { value: 'active', label: 'Activas' },
  { value: 'inactive', label: 'Inactivas' },
]

const LOGO_ACCEPT = '.svg,.png,.jpg,.jpeg,.webp,image/svg+xml,image/png,image/jpeg,image/webp'
const LOGO_MAX_BYTES = 1024 * 1024
const SOURCE_LABELS = {
  upload: 'Carga manual',
  'simple-icons': 'Simple Icons',
  wikimedia: 'Wikimedia Commons',
}

function errorMessage(error, fallback) {
  return error?.message || fallback
}

function pluralize(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`
}

function SectionLabel({ children }) {
  return <p className="font-body text-[11px] uppercase tracking-[0.26em] text-[#B5B5B5] mb-3">{children}</p>
}

function InlineError({ message }) {
  if (!message) return null
  return (
    <div className="rounded-2xl border border-[#ffd6da] bg-[#FFF2F3] px-4 py-3 font-body text-sm text-[#b31a2b]" role="alert">
      {message}
    </div>
  )
}

function Toggle({ checked, onChange, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={[
        'relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors',
        checked ? 'bg-[#0A0A0A]' : 'bg-[#DADADA]',
        disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer',
      ].join(' ')}
    >
      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-[22px]' : 'translate-x-[2px]'}`} />
    </button>
  )
}

function LogoTile({ brand, size = 'md' }) {
  const box = size === 'lg' ? 'h-24 w-36 rounded-3xl p-4' : 'h-11 w-14 rounded-2xl p-2'
  return (
    <div className={`flex flex-shrink-0 items-center justify-center bg-[#F5F5F5] text-[#0A0A0A] ${box}`}>
      <BrandLogo brand={brand.name} logoUrl={brand.logoUrl} className="h-full w-full" />
    </div>
  )
}

function ModelRow({ model, canManage, canDelete, busy, onRename, onToggle, onDelete }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(model.name)

  useEffect(() => { setName(model.name) }, [model.name])

  const submit = async (event) => {
    event.preventDefault()
    if (!name.trim() || name.trim() === model.name) {
      setEditing(false)
      setName(model.name)
      return
    }
    const ok = await onRename(model, name.trim())
    if (ok) setEditing(false)
  }

  const inUse = model.vehiclesCount > 0

  return (
    <li className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
      {editing ? (
        <form onSubmit={submit} className="flex flex-1 items-center gap-2">
          <input
            autoFocus
            value={name}
            maxLength={120}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Escape') { setEditing(false); setName(model.name) } }}
            className="min-w-0 flex-1 rounded-full bg-[#F5F5F5] px-4 py-2 font-body text-sm text-[#0A0A0A] outline-none transition-colors focus:bg-white focus:ring-1 focus:ring-[#DADADA]"
            aria-label={`Nuevo nombre para ${model.name}`}
          />
          <button type="submit" disabled={busy} className="rounded-full bg-[#0A0A0A] px-4 py-2 font-body text-xs text-white disabled:opacity-40">
            Guardar
          </button>
          <button type="button" onClick={() => { setEditing(false); setName(model.name) }} className="rounded-full px-3 py-2 font-body text-xs text-[#888] hover:text-[#0A0A0A]">
            Cancelar
          </button>
        </form>
      ) : (
        <div className="min-w-0 flex-1">
          <p className={`font-body text-sm ${model.isActive ? 'text-[#0A0A0A]' : 'text-[#AAA] line-through'}`}>{model.name}</p>
          <p className="font-body text-xs text-[#999]">
            {inUse ? pluralize(model.vehiclesCount, 'vehículo', 'vehículos') : 'Sin vehículos'}
            {!model.isActive ? ' · Oculto en formularios' : ''}
          </p>
        </div>
      )}

      {!editing && canManage ? (
        <div className="flex items-center gap-3">
          <Toggle
            checked={model.isActive}
            disabled={busy}
            onChange={(next) => onToggle(model, next)}
            label={`${model.isActive ? 'Ocultar' : 'Mostrar'} ${model.name} en formularios`}
          />
          <button type="button" onClick={() => setEditing(true)} className="rounded-full px-3 py-1.5 font-body text-xs text-[#666] hover:bg-[#F3F3F3] hover:text-[#0A0A0A]">
            Editar
          </button>
          {canDelete ? (
            <button
              type="button"
              disabled={busy || inUse}
              title={inUse ? 'No se puede eliminar: hay vehículos con este modelo. Puedes ocultarlo.' : 'Eliminar modelo'}
              onClick={() => onDelete(model)}
              className="rounded-full px-3 py-1.5 font-body text-xs text-[#b31a2b] hover:bg-[#FFF2F3] disabled:cursor-not-allowed disabled:text-[#CCC] disabled:hover:bg-transparent"
            >
              Eliminar
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}

function LogoCandidates({ result, importingUrl, onImport }) {
  if (!result) return null

  if (result.candidates.length === 0) {
    return (
      <p className="rounded-2xl bg-[#FAFAFA] px-4 py-3 font-body text-sm text-[#777]">
        No se encontraron logotipos SVG para “{result.brandName}”. Puedes cargar el archivo manualmente.
      </p>
    )
  }

  return (
    <div>
      <p className="mb-3 font-body text-xs text-[#999]">
        {result.ranking === 'ai'
          ? 'Ordenados por IA según la probabilidad de ser el logotipo oficial vigente.'
          : 'Ordenados automáticamente (la IA no está disponible en este momento).'}
        {' '}Revisa el logo antes de usarlo: se optimiza y sanea al importarlo.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {result.candidates.map((candidate) => (
          <article
            key={candidate.id}
            className={`flex flex-col rounded-[24px] border p-4 ${candidate.recommended ? 'border-[#0A0A0A]' : 'border-[#F0F0F0]'}`}
          >
            <div className="flex h-24 items-center justify-center rounded-2xl bg-[#F7F7F7] p-3">
              <img src={candidate.previewUrl} alt={candidate.title} loading="lazy" className="max-h-full max-w-full object-contain" />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {candidate.recommended ? (
                <span className="rounded-full bg-[#0A0A0A] px-2.5 py-0.5 font-body text-[11px] text-white">Recomendado</span>
              ) : null}
              <span className="rounded-full bg-[#F5F5F5] px-2.5 py-0.5 font-body text-[11px] text-[#666]">
                {SOURCE_LABELS[candidate.source] ?? candidate.source}
              </span>
            </div>
            <p className="mt-2 line-clamp-2 font-body text-xs text-[#444]" title={candidate.title}>{candidate.title}</p>
            {candidate.reason ? <p className="mt-1 font-body text-xs text-[#888]">{candidate.reason}</p> : null}
            {candidate.license ? <p className="mt-1 font-body text-[11px] text-[#AAA]">Licencia: {candidate.license}</p> : null}
            <button
              type="button"
              disabled={Boolean(importingUrl)}
              onClick={() => onImport(candidate)}
              className="mt-auto pt-3 font-body text-sm text-[#0A0A0A] underline-offset-4 hover:underline disabled:opacity-40"
            >
              {importingUrl === candidate.url ? 'Importando…' : 'Usar este logo'}
            </button>
          </article>
        ))}
      </div>
    </div>
  )
}

export default function AdminCatalogPage() {
  const sessionState = useAdminPageSession()
  const { token, user } = sessionState
  const canManage = canManageVehicleCatalog(user)
  const canDelete = canDeleteVehicleCatalog(user)

  const [brands, setBrands] = useState([])
  const [loadingBrands, setLoadingBrands] = useState(true)
  const [listError, setListError] = useState('')
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search.trim())
  const [statusFilter, setStatusFilter] = useState('all')

  const [selectedId, setSelectedId] = useState('')
  const [detail, setDetail] = useState(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [detailError, setDetailError] = useState('')

  const [newBrandName, setNewBrandName] = useState('')
  const [brandName, setBrandName] = useState('')
  const [newModelName, setNewModelName] = useState('')
  const [busy, setBusy] = useState('')
  const [feedback, setFeedback] = useState({ message: '', tone: 'success' })

  const [uploadProgress, setUploadProgress] = useState(0)
  const [dragActive, setDragActive] = useState(false)
  const [candidates, setCandidates] = useState(null)
  const [importingUrl, setImportingUrl] = useState('')
  const fileInputRef = useRef(null)

  const notify = (message, tone = 'success') => setFeedback({ message, tone })

  const loadBrands = useCallback(async () => {
    if (!token) return
    setLoadingBrands(true)
    setListError('')
    try {
      const response = await listAdminBrands(token, { status: statusFilter })
      setBrands(response.data ?? [])
    } catch (error) {
      setListError(errorMessage(error, 'No se pudieron cargar las marcas.'))
    } finally {
      setLoadingBrands(false)
    }
  }, [statusFilter, token])

  const loadDetail = useCallback(async (brandId) => {
    if (!token || !brandId) return
    setLoadingDetail(true)
    setDetailError('')
    try {
      const response = await getAdminBrand(token, brandId)
      setDetail(response.brand)
      setBrandName(response.brand.name)
    } catch (error) {
      setDetail(null)
      setDetailError(errorMessage(error, 'No se pudo cargar la marca.'))
    } finally {
      setLoadingDetail(false)
    }
  }, [token])

  useEffect(() => { void loadBrands() }, [loadBrands])

  useEffect(() => {
    setCandidates(null)
    setNewModelName('')
    if (selectedId) void loadDetail(selectedId)
    else setDetail(null)
  }, [loadDetail, selectedId])

  const visibleBrands = useMemo(() => {
    const query = deferredSearch.toLowerCase()
    if (!query) return brands
    return brands.filter((brand) => brand.name.toLowerCase().includes(query))
  }, [brands, deferredSearch])

  // Mantiene la lista sincronizada con el detalle sin recargar todo.
  const applyBrandUpdate = (brand) => {
    setDetail(brand)
    setBrandName(brand.name)
    setBrands((current) => current.map((item) => (item.id === brand.id ? { ...item, ...brand } : item)))
  }

  const runAction = async (key, action, { successMessage, errorFallback } = {}) => {
    setBusy(key)
    try {
      const result = await action()
      if (successMessage) notify(typeof successMessage === 'function' ? successMessage(result) : successMessage)
      return result ?? true
    } catch (error) {
      notify(errorMessage(error, errorFallback ?? 'No se pudo completar la acción.'), 'error')
      return null
    } finally {
      setBusy('')
    }
  }

  // ── Marcas ──────────────────────────────────────────────────────────────

  const handleCreateBrand = async (event) => {
    event.preventDefault()
    const name = newBrandName.trim()
    if (!name) return
    const response = await runAction('create-brand', () => createAdminBrand(token, { name }), {
      successMessage: (result) => `Marca “${result.brand.name}” creada.`,
      errorFallback: 'No se pudo crear la marca.',
    })
    if (response?.brand) {
      setNewBrandName('')
      setSearch('')
      await loadBrands()
      setSelectedId(response.brand.id)
    }
  }

  const handleRenameBrand = async (event) => {
    event.preventDefault()
    const name = brandName.trim()
    if (!detail || !name || name === detail.name) return
    if (detail.vehiclesCount > 0 && !window.confirm(
      `Se cambiará la marca de ${pluralize(detail.vehiclesCount, 'vehículo', 'vehículos')} de “${detail.name}” a “${name}”. ¿Continuar?`,
    )) return

    const response = await runAction('rename-brand', () => updateAdminBrand(token, detail.id, { name }), {
      successMessage: (result) => result.message,
      errorFallback: 'No se pudo renombrar la marca.',
    })
    if (response?.brand) applyBrandUpdate(response.brand)
  }

  const handleToggleBrand = async (isActive) => {
    if (!detail) return
    const response = await runAction('toggle-brand', () => updateAdminBrand(token, detail.id, { isActive }), {
      successMessage: isActive ? 'Marca visible en formularios.' : 'Marca oculta en formularios. Sus vehículos no cambian.',
    })
    if (response?.brand) applyBrandUpdate(response.brand)
  }

  const handleDeleteBrand = async () => {
    if (!detail) return
    if (!window.confirm(`¿Eliminar la marca “${detail.name}” y sus ${pluralize(detail.modelsCount, 'modelo', 'modelos')}? Esta acción no se puede deshacer.`)) return
    const ok = await runAction('delete-brand', () => deleteAdminBrand(token, detail.id), {
      successMessage: `Marca “${detail.name}” eliminada.`,
      errorFallback: 'No se pudo eliminar la marca.',
    })
    if (ok) {
      setSelectedId('')
      setBrands((current) => current.filter((brand) => brand.id !== detail.id))
    }
  }

  // ── Logo ────────────────────────────────────────────────────────────────

  const uploadLogoFile = async (file) => {
    if (!file || !detail) return
    if (file.size > LOGO_MAX_BYTES) {
      notify('El logo no puede superar 1 MB.', 'error')
      return
    }
    setUploadProgress(0)
    const response = await runAction('logo', () => uploadAdminBrandLogo(token, detail.id, file, { onProgress: setUploadProgress }), {
      successMessage: 'Logo actualizado y optimizado.',
      errorFallback: 'No se pudo cargar el logo.',
    })
    if (response?.brand) {
      applyBrandUpdate(response.brand)
      setCandidates(null)
    }
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleRemoveLogo = async () => {
    if (!detail || !window.confirm(`¿Quitar el logo de “${detail.name}”?`)) return
    const response = await runAction('logo', () => deleteAdminBrandLogo(token, detail.id), { successMessage: 'Logo eliminado.' })
    if (response?.brand) applyBrandUpdate(response.brand)
  }

  const handleSearchLogo = async () => {
    if (!detail) return
    setCandidates(null)
    const response = await runAction('logo-search', () => findAdminBrandLogoCandidates(token, detail.id), {
      errorFallback: 'No se pudo completar la búsqueda de logos.',
    })
    if (response?.candidates) setCandidates(response)
  }

  const handleImportLogo = async (candidate) => {
    setImportingUrl(candidate.url)
    const response = await runAction('logo', () => importAdminBrandLogo(token, detail.id, { url: candidate.url, license: candidate.license }), {
      successMessage: 'Logo importado, saneado y optimizado.',
      errorFallback: 'No se pudo importar ese logo. Prueba con otro candidato.',
    })
    setImportingUrl('')
    if (response?.brand) {
      applyBrandUpdate(response.brand)
      setCandidates(null)
    }
  }

  // ── Modelos ─────────────────────────────────────────────────────────────

  const updateModelInDetail = (model) => {
    setDetail((current) => current && ({
      ...current,
      models: current.models.map((item) => (item.id === model.id ? model : item)),
    }))
  }

  const handleCreateModel = async (event) => {
    event.preventDefault()
    const name = newModelName.trim()
    if (!detail || !name) return
    const response = await runAction('create-model', () => createAdminModel(token, detail.id, { name }), {
      successMessage: (result) => `Modelo “${result.model.name}” agregado a ${detail.name}.`,
      errorFallback: 'No se pudo crear el modelo.',
    })
    if (response?.model) {
      setNewModelName('')
      setDetail((current) => current && ({
        ...current,
        modelsCount: current.modelsCount + 1,
        models: [...current.models, response.model].sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true })),
      }))
      setBrands((current) => current.map((brand) => (brand.id === detail.id ? { ...brand, modelsCount: brand.modelsCount + 1 } : brand)))
    }
  }

  const handleRenameModel = async (model, name) => {
    if (model.vehiclesCount > 0 && !window.confirm(
      `Se actualizará el modelo de ${pluralize(model.vehiclesCount, 'vehículo', 'vehículos')} a “${name}”. ¿Continuar?`,
    )) return false

    const response = await runAction(`model-${model.id}`, () => updateAdminModel(token, detail.id, model.id, { name }), {
      successMessage: (result) => result.message,
      errorFallback: 'No se pudo renombrar el modelo.',
    })
    if (response?.model) updateModelInDetail(response.model)
    return Boolean(response?.model)
  }

  const handleToggleModel = async (model, isActive) => {
    const response = await runAction(`model-${model.id}`, () => updateAdminModel(token, detail.id, model.id, { isActive }), {
      successMessage: isActive ? `“${model.name}” visible en formularios.` : `“${model.name}” oculto en formularios.`,
    })
    if (response?.model) updateModelInDetail(response.model)
  }

  const handleDeleteModel = async (model) => {
    if (!window.confirm(`¿Eliminar el modelo “${model.name}”?`)) return
    const ok = await runAction(`model-${model.id}`, () => deleteAdminModel(token, detail.id, model.id), {
      successMessage: `Modelo “${model.name}” eliminado.`,
      errorFallback: 'No se pudo eliminar el modelo.',
    })
    if (ok) {
      setDetail((current) => current && ({
        ...current,
        modelsCount: current.modelsCount - 1,
        models: current.models.filter((item) => item.id !== model.id),
      }))
      setBrands((current) => current.map((brand) => (brand.id === detail.id ? { ...brand, modelsCount: Math.max(0, brand.modelsCount - 1) } : brand)))
    }
  }

  // ── Render ──────────────────────────────────────────────────────────────

  const inputClass = 'w-full rounded-full bg-[#F5F5F5] px-5 py-3 font-body text-sm text-[#0A0A0A] outline-none transition-colors placeholder:text-[#B5B5B5] focus:bg-white focus:ring-1 focus:ring-[#DADADA]'
  const brandInUse = (detail?.vehiclesCount ?? 0) > 0

  return (
    <AdminPageShell
      title="Marcas y modelos"
      description="Catálogo que alimenta el formulario de vehículos, los filtros del inventario y la agenda del taller. Los cambios se reflejan de inmediato en el portal."
      sessionState={sessionState}
    >
      <FloatingToast
        message={feedback.message}
        tone={feedback.tone}
        durationMs={feedback.tone === 'error' ? 7000 : 4500}
        onDismiss={() => setFeedback({ message: '', tone: 'success' })}
      />

      <div className="grid gap-6 xl:grid-cols-[400px_minmax(0,1fr)]">
        {/* ── Listado de marcas ── */}
        <section className="rounded-[32px] bg-white p-6 shadow-sm self-start">
          <SectionLabel>Marcas</SectionLabel>

          {canManage ? (
            <form onSubmit={handleCreateBrand} className="mb-5 flex gap-2">
              <input
                value={newBrandName}
                onChange={(event) => setNewBrandName(event.target.value)}
                placeholder="Nueva marca (ej. Jetour)"
                maxLength={80}
                aria-label="Nombre de la nueva marca"
                className={inputClass}
              />
              <button
                type="submit"
                disabled={!newBrandName.trim() || busy === 'create-brand'}
                className="flex-shrink-0 rounded-full bg-[#0A0A0A] px-5 py-3 font-body text-sm text-white transition-colors hover:bg-[#222] disabled:opacity-40"
              >
                {busy === 'create-brand' ? 'Creando…' : 'Crear'}
              </button>
            </form>
          ) : null}

          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar marca"
            aria-label="Buscar marca"
            className={inputClass}
          />

          <div className="mt-3 flex gap-1">
            {STATUS_FILTERS.map((filter) => (
              <button
                key={filter.value}
                type="button"
                onClick={() => setStatusFilter(filter.value)}
                className={`rounded-full px-4 py-1.5 font-body text-xs transition-colors ${
                  statusFilter === filter.value ? 'bg-[#0A0A0A] text-white' : 'text-[#888] hover:bg-[#F3F3F3] hover:text-[#0A0A0A]'
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>

          <div className="mt-4">
            <InlineError message={listError} />
          </div>

          <ul className="mt-2 max-h-[64vh] space-y-1 overflow-y-auto pr-1" aria-label="Marcas registradas">
            {loadingBrands ? (
              Array.from({ length: 6 }).map((_, index) => (
                <li key={index} className="h-14 animate-pulse rounded-2xl bg-[#F7F7F7]" />
              ))
            ) : visibleBrands.length === 0 ? (
              <li className="px-2 py-6 text-center font-body text-sm text-[#999]">
                {deferredSearch ? `No hay marcas que coincidan con “${deferredSearch}”.` : 'No hay marcas en esta vista.'}
              </li>
            ) : visibleBrands.map((brand) => (
              <li key={brand.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(brand.id)}
                  aria-current={selectedId === brand.id ? 'true' : undefined}
                  className={`flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left transition-colors ${
                    selectedId === brand.id ? 'bg-[#F3F3F3]' : 'hover:bg-[#FAFAFA]'
                  }`}
                >
                  <LogoTile brand={brand} />
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate font-body text-sm ${brand.isActive ? 'text-[#0A0A0A]' : 'text-[#AAA]'}`}>
                      {brand.name}
                    </span>
                    <span className="block font-body text-xs text-[#999]">
                      {pluralize(brand.modelsCount, 'modelo', 'modelos')} · {pluralize(brand.vehiclesCount, 'vehículo', 'vehículos')}
                    </span>
                  </span>
                  {!brand.isActive ? (
                    <span className="rounded-full bg-[#F5F5F5] px-2.5 py-0.5 font-body text-[11px] text-[#888]">Inactiva</span>
                  ) : !brand.logoUrl ? (
                    <span className="rounded-full bg-[#FFF7E8] px-2.5 py-0.5 font-body text-[11px] text-[#9A6B00]">Sin logo</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </section>

        {/* ── Detalle de la marca ── */}
        <section className="rounded-[32px] bg-white p-6 shadow-sm lg:p-8">
          {!selectedId ? (
            <StatePanel
              title="Selecciona una marca"
              message="Elige una marca para editar su nombre, su logotipo y sus modelos, o crea una nueva."
              className="py-20"
            />
          ) : loadingDetail && !detail ? (
            <div className="space-y-4">
              <div className="h-24 w-36 animate-pulse rounded-3xl bg-[#F5F5F5]" />
              <div className="h-6 w-60 animate-pulse rounded-full bg-[#F5F5F5]" />
              <div className="h-40 animate-pulse rounded-3xl bg-[#FAFAFA]" />
            </div>
          ) : detailError ? (
            <InlineError message={detailError} />
          ) : detail ? (
            <div className="space-y-10">
              {/* Encabezado */}
              <div className="flex flex-col gap-6 md:flex-row md:items-start">
                <LogoTile brand={detail} size="lg" />
                <div className="min-w-0 flex-1 space-y-4">
                  <form onSubmit={handleRenameBrand} className="flex flex-col gap-2 sm:flex-row">
                    <input
                      value={brandName}
                      onChange={(event) => setBrandName(event.target.value)}
                      disabled={!canManage}
                      maxLength={80}
                      aria-label="Nombre de la marca"
                      className={`${inputClass} font-heading text-xl tracking-tight disabled:bg-transparent disabled:px-0`}
                    />
                    {canManage && brandName.trim() !== detail.name ? (
                      <button
                        type="submit"
                        disabled={!brandName.trim() || busy === 'rename-brand'}
                        className="flex-shrink-0 rounded-full bg-[#0A0A0A] px-5 py-3 font-body text-sm text-white disabled:opacity-40"
                      >
                        {busy === 'rename-brand' ? 'Guardando…' : 'Guardar nombre'}
                      </button>
                    ) : null}
                  </form>
                  <p className="font-body text-sm text-[#777]">
                    {pluralize(detail.vehiclesCount, 'vehículo', 'vehículos')} · {pluralize(detail.modelsCount, 'modelo', 'modelos')}
                    {brandInUse ? ' · Al renombrar, los vehículos se actualizan automáticamente.' : ''}
                  </p>
                  {canManage ? (
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="flex items-center gap-3 font-body text-sm text-[#444]">
                        <Toggle
                          checked={detail.isActive}
                          disabled={busy === 'toggle-brand'}
                          onChange={handleToggleBrand}
                          label="Marca visible en formularios"
                        />
                        {detail.isActive ? 'Visible en formularios' : 'Oculta en formularios'}
                      </label>
                      {canDelete ? (
                        <button
                          type="button"
                          onClick={handleDeleteBrand}
                          disabled={brandInUse || busy === 'delete-brand'}
                          title={brandInUse ? 'Hay vehículos con esta marca: reasígnalos o desactiva la marca.' : 'Eliminar marca'}
                          className="rounded-full border border-[#ffd6da] px-4 py-2 font-body text-xs text-[#b31a2b] transition-colors hover:bg-[#FFF2F3] disabled:cursor-not-allowed disabled:border-[#EEE] disabled:text-[#CCC] disabled:hover:bg-transparent"
                        >
                          Eliminar marca
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  {brandInUse && canDelete ? (
                    <p className="font-body text-xs text-[#999]">
                      Para proteger el inventario, una marca con vehículos no se puede eliminar; puedes ocultarla.
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Logotipo */}
              <div>
                <SectionLabel>Logotipo</SectionLabel>
                {canManage ? (
                  <div className="space-y-4">
                    <div
                      onDragOver={(event) => { event.preventDefault(); setDragActive(true) }}
                      onDragLeave={() => setDragActive(false)}
                      onDrop={(event) => {
                        event.preventDefault()
                        setDragActive(false)
                        void uploadLogoFile(event.dataTransfer.files?.[0])
                      }}
                      className={`flex flex-col items-start gap-4 rounded-[28px] border border-dashed p-5 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                        dragActive ? 'border-[#0A0A0A] bg-[#FAFAFA]' : 'border-[#E5E5E5]'
                      }`}
                    >
                      <div>
                        <p className="font-body text-sm text-[#0A0A0A]">Arrastra un SVG, PNG, JPG o WebP (máx. 1 MB)</p>
                        <p className="font-body text-xs text-[#999]">
                          Los SVG se sanean y optimizan; las imágenes se recortan y convierten a WebP.
                          {detail.logo ? ` Actual: ${SOURCE_LABELS[detail.logo.source] ?? detail.logo.source}${detail.logo.license ? ` · ${detail.logo.license}` : ''}.` : ''}
                        </p>
                        {busy === 'logo' && uploadProgress > 0 && uploadProgress < 100 ? (
                          <div className="mt-2 h-1 w-48 overflow-hidden rounded-full bg-[#EEE]">
                            <div className="h-full bg-[#0A0A0A] transition-all" style={{ width: `${uploadProgress}%` }} />
                          </div>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept={LOGO_ACCEPT}
                          className="hidden"
                          onChange={(event) => void uploadLogoFile(event.target.files?.[0])}
                        />
                        <button
                          type="button"
                          disabled={busy === 'logo'}
                          onClick={() => fileInputRef.current?.click()}
                          className="rounded-full border border-black/10 px-4 py-2 font-body text-sm text-[#0A0A0A] hover:bg-[#F5F5F5] disabled:opacity-40"
                        >
                          {busy === 'logo' ? 'Procesando…' : 'Cargar archivo'}
                        </button>
                        <button
                          type="button"
                          disabled={busy === 'logo-search' || busy === 'logo'}
                          onClick={handleSearchLogo}
                          className="inline-flex items-center gap-2 rounded-full bg-[#0A0A0A] px-4 py-2 font-body text-sm text-white hover:bg-[#222] disabled:opacity-40"
                        >
                          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
                          </svg>
                          {busy === 'logo-search' ? 'Buscando…' : 'Buscar logo con IA'}
                        </button>
                        {detail.logo ? (
                          <button
                            type="button"
                            disabled={busy === 'logo'}
                            onClick={handleRemoveLogo}
                            className="rounded-full px-4 py-2 font-body text-sm text-[#b31a2b] hover:bg-[#FFF2F3] disabled:opacity-40"
                          >
                            Quitar logo
                          </button>
                        ) : null}
                      </div>
                    </div>
                    <LogoCandidates result={candidates} importingUrl={importingUrl} onImport={handleImportLogo} />
                  </div>
                ) : (
                  <p className="font-body text-sm text-[#777]">{detail.logo ? 'Logo configurado.' : 'Sin logo configurado.'}</p>
                )}
              </div>

              {/* Modelos */}
              <div>
                <SectionLabel>Modelos de {detail.name}</SectionLabel>
                {canManage ? (
                  <form onSubmit={handleCreateModel} className="mb-2 flex gap-2">
                    <input
                      value={newModelName}
                      onChange={(event) => setNewModelName(event.target.value)}
                      placeholder="Nuevo modelo (ej. Land Cruiser Prado)"
                      maxLength={120}
                      aria-label="Nombre del nuevo modelo"
                      className={inputClass}
                    />
                    <button
                      type="submit"
                      disabled={!newModelName.trim() || busy === 'create-model'}
                      className="flex-shrink-0 rounded-full bg-[#0A0A0A] px-5 py-3 font-body text-sm text-white hover:bg-[#222] disabled:opacity-40"
                    >
                      {busy === 'create-model' ? 'Agregando…' : 'Agregar'}
                    </button>
                  </form>
                ) : null}

                {detail.models.length === 0 ? (
                  <p className="py-6 font-body text-sm text-[#999]">
                    Aún no hay modelos registrados. Los formularios seguirán sugiriendo modelos de la base externa (NHTSA).
                  </p>
                ) : (
                  <ul className="divide-y divide-[#F2F2F2]">
                    {detail.models.map((model) => (
                      <ModelRow
                        key={model.id}
                        model={model}
                        canManage={canManage}
                        canDelete={canDelete}
                        busy={busy === `model-${model.id}`}
                        onRename={handleRenameModel}
                        onToggle={handleToggleModel}
                        onDelete={handleDeleteModel}
                      />
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </AdminPageShell>
  )
}
