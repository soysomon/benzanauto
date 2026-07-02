import { useState, useEffect, useCallback, useId, useMemo, useRef } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import VehicleCard from '../components/ui/VehicleCard'
import Badge from '../components/ui/Badge'
import StatePanel from '../components/ui/StatePanel'
import SeoMeta from '../components/seo/SeoMeta'
import { COMPANY, buildPhoneUrl, buildWhatsAppUrl } from '../../shared/company.js'
import { getVehicleDetail, listPublicVehicles, trackVehicleContact } from '../lib/publicApi'
import { buildBreadcrumbStructuredData, buildVehicleStructuredData } from '../lib/seoStructuredData'

function trapFocusInElement(container, event) {
  if (!container || event.key !== 'Tab') return

  const focusableNodes = container.querySelectorAll(
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )
  const focusable = [...focusableNodes].filter((node) => !node.hasAttribute('hidden'))

  if (focusable.length === 0) {
    event.preventDefault()
    return
  }

  const first = focusable[0]
  const last = focusable[focusable.length - 1]

  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

function normalizeSpecValue(value) {
  if (Array.isArray(value)) {
    const normalizedItems = value
      .map((item) => String(item ?? '').trim())
      .filter(Boolean)

    return normalizedItems.join(', ')
  }

  if (typeof value === 'boolean') {
    return value ? 'Sí' : 'No'
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : ''
  }

  if (value && typeof value === 'object') {
    return ''
  }

  return String(value ?? '').trim()
}

function formatSpecLabel(label) {
  return String(label ?? '')
    .replace(/[_-]+/g, ' ')
    .trim()
}

export default function VehiculoDetalle() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const reduceMotion = useReducedMotion()
  const [vehicle, setVehicle] = useState(null)
  const [related, setRelated] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [activeImage, setActiveImage] = useState(0)
  const [lightbox, setLightbox] = useState(false)
  const [lightboxIdx, setLightboxIdx] = useState(0)
  const lightboxTitleId = useId()
  const lightboxRef = useRef(null)
  const closeButtonRef = useRef(null)
  const previousActiveElementRef = useRef(null)

  useEffect(() => {
    let ignore = false

    async function loadVehicle() {
      try {
        setLoading(true)
        setError('')

        const detail = await getVehicleDetail(slug)
        if (ignore) return

        setVehicle(detail)
        setActiveImage(0)
        setLightbox(false)
        setLightboxIdx(0)

        const relatedResponse = await listPublicVehicles({
          brand: [detail.brand],
          limit: 4,
        })

        if (!ignore) {
          setRelated(
            relatedResponse.data
              .filter((item) => item.slug !== detail.slug)
              .slice(0, 3),
          )
        }
      } catch (loadError) {
        if (!ignore) {
          setError(loadError.message ?? 'No se pudo cargar este vehículo.')
          setVehicle(null)
          setRelated([])
        }
      } finally {
        if (!ignore) {
          setLoading(false)
        }
      }
    }

    loadVehicle()
    return () => { ignore = true }
  }, [slug])

  const formatPrice = (price, currency = 'USD') =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(price)

  const gallery = vehicle?.gallery?.length ? vehicle.gallery : vehicle?.image ? [vehicle.image] : []
  const contactIdentifier = vehicle?.slug ?? vehicle?.backendId ?? vehicle?.legacyId ?? vehicle?.id ?? null
  const detailSeo = useMemo(() => {
    if (!vehicle) {
      return {
        title: 'Vehículo no disponible',
        description: 'La unidad que buscas ya no está publicada o no está disponible en este momento.',
        noIndex: true,
        jsonLd: [
          buildBreadcrumbStructuredData([
            { name: 'Inicio', path: '/' },
            { name: 'Inventario', path: '/inventario' },
          ]),
        ],
      }
    }

    const detailTitle = `${vehicle.brand} ${vehicle.model} ${vehicle.year}`
    const detailDescription = [
      `${vehicle.condition} disponible en Benzan Auto Import.`,
      `Precio ${formatPrice(vehicle.price, vehicle.currency)}.`,
      vehicle.location ? `Ubicación: ${vehicle.location}.` : null,
      vehicle.description || null,
    ]
      .filter(Boolean)
      .join(' ')

    return {
      title: detailTitle,
      description: detailDescription,
      image: vehicle.mainImage || vehicle.image || '',
      jsonLd: [
        buildBreadcrumbStructuredData([
          { name: 'Inicio', path: '/' },
          { name: 'Inventario', path: '/inventario' },
          { name: detailTitle, path: `/vehiculo/${vehicle.slug}` },
        ]),
        buildVehicleStructuredData(vehicle),
      ],
    }
  }, [vehicle])

  const specEntries = useMemo(() => {
    if (!vehicle?.specs || typeof vehicle.specs !== 'object') return []

    return Object.entries(vehicle.specs)
      .map(([key, value]) => ({
        key,
        label: formatSpecLabel(key),
        value: normalizeSpecValue(value),
      }))
      .filter((entry) => entry.label && entry.value)
  }, [vehicle])

  const summarySpecs = useMemo(() => {
    if (!vehicle) return []

    return [
      { label: 'Transmisión', value: normalizeSpecValue(vehicle.transmission) },
      { label: 'Combustible', value: normalizeSpecValue(vehicle.fuel) },
      { label: 'Tracción', value: normalizeSpecValue(vehicle.traction) },
      { label: 'Color', value: normalizeSpecValue(vehicle.color) },
      { label: 'Categoría', value: normalizeSpecValue(vehicle.category) },
      {
        label: 'Kilometraje',
        value: typeof vehicle.mileage === 'number'
          ? `${vehicle.mileage.toLocaleString()} km`
          : normalizeSpecValue(vehicle.mileage),
      },
    ].filter((spec) => spec.value)
  }, [vehicle])

  const featureList = useMemo(
    () => (Array.isArray(vehicle?.features) ? vehicle.features.filter(Boolean) : []),
    [vehicle],
  )

  const registerContact = () => {
    if (!contactIdentifier) return
    void trackVehicleContact(contactIdentifier).catch(() => {})
  }

  const openLightbox = (index) => { setLightboxIdx(index); setLightbox(true) }
  const closeLightbox = () => setLightbox(false)
  const lbPrev = useCallback(() => setLightboxIdx((index) => (index - 1 + gallery.length) % gallery.length), [gallery.length])
  const lbNext = useCallback(() => setLightboxIdx((index) => (index + 1) % gallery.length), [gallery.length])

  useEffect(() => {
    if (!lightbox) return

    previousActiveElementRef.current = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.setTimeout(() => closeButtonRef.current?.focus(), 0)

    const onKey = (event) => {
      if (event.key === 'Escape') closeLightbox()
      if (event.key === 'ArrowLeft') lbPrev()
      if (event.key === 'ArrowRight') lbNext()
      trapFocusInElement(lightboxRef.current, event)
    }

    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      previousActiveElementRef.current?.focus?.()
      window.removeEventListener('keydown', onKey)
    }
  }, [lbNext, lbPrev, lightbox])

  if (loading) {
    return (
      <div className="bg-white min-h-screen pt-24">
        <SeoMeta
          title="Cargando vehículo"
          description="Cargando la ficha del vehículo solicitado en Benzan Auto Import."
          pathname={`/vehiculo/${slug}`}
          noIndex
        />
        <div className="container-pad py-10">
          <div
            className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.08fr)_minmax(340px,0.92fr)] xl:gap-16"
            role="status"
            aria-live="polite"
            aria-busy="true"
          >
            <span className="sr-only">Cargando ficha del vehículo.</span>
            <div className="flex flex-col gap-4">
              <div
                aria-hidden="true"
                className="aspect-[4/3] w-full rounded-[34px] bg-neutral-100 animate-pulse md:aspect-[16/11] lg:h-[min(68vh,720px)] lg:aspect-auto xl:h-[min(72vh,760px)]"
              />
              <div className="grid grid-cols-4 gap-3 sm:grid-cols-5 lg:grid-cols-4">
                {[0, 1, 2, 3].map((item) => (
                  <div
                    key={item}
                    aria-hidden="true"
                    className="aspect-[4/3] rounded-[20px] bg-neutral-100 animate-pulse md:aspect-[16/11]"
                  />
                ))}
              </div>
            </div>
            <div className="space-y-4 lg:pt-2">
              <div aria-hidden="true" className="h-4 w-32 rounded-full bg-neutral-100 animate-pulse" />
              <div aria-hidden="true" className="h-16 w-3/4 rounded-[24px] bg-neutral-100 animate-pulse" />
              <div aria-hidden="true" className="h-20 rounded-[24px] bg-neutral-100 animate-pulse" />
              <div aria-hidden="true" className="h-72 rounded-[32px] bg-neutral-100 animate-pulse" />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[0, 1, 2, 3].map((item) => (
                  <div key={item} aria-hidden="true" className="h-20 rounded-[24px] bg-neutral-100 animate-pulse" />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (!vehicle) {
    return (
      <div className="bg-white min-h-screen pt-24">
        <SeoMeta
          title={detailSeo.title}
          description={detailSeo.description}
          pathname={`/vehiculo/${slug}`}
          noIndex={detailSeo.noIndex}
          jsonLd={detailSeo.jsonLd}
        />
        <div className="container-pad py-16">
          <StatePanel
            title="Vehículo no disponible"
            message={error || 'No encontramos la unidad que intentas ver o ya no está publicada.'}
            actionLabel="Volver al inventario"
            onAction={() => { navigate('/inventario') }}
            role="alert"
            announcementMode="assertive"
          />
        </div>
      </div>
    )
  }

  return (
    <>
      <SeoMeta
        title={detailSeo.title}
        description={detailSeo.description}
        pathname={`/vehiculo/${vehicle.slug}`}
        image={detailSeo.image}
        jsonLd={detailSeo.jsonLd}
      />
      <div className="pt-24 pb-4 bg-white border-b border-neutral-200">
        <div className="container-pad">
          <Link
            to="/inventario"
            className="inline-flex items-center gap-2 font-body text-sm text-neutral-500 hover:text-neutral-900 transition-colors group"
          >
            <svg className="w-4 h-4 transition-transform group-hover:-translate-x-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16l-4-4m0 0l4-4m-4 4h18" />
            </svg>
            Volver al inventario
          </Link>
        </div>
      </div>

      <section className="bg-white pb-24 pt-8 lg:pb-32 lg:pt-10">
        <div className="container-pad">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.68fr)_minmax(320px,0.72fr)] xl:gap-14">
            <div className="lg:sticky lg:top-[92px] lg:self-start">
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={reduceMotion ? { duration: 0 } : { duration: 0.5 }}
                className="relative overflow-hidden rounded-[38px] bg-[#f8f8f5] ring-1 ring-black/5"
              >
                <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-white/85 via-transparent to-transparent" />
                <div className="pointer-events-none absolute -left-16 top-1/2 h-56 w-56 -translate-y-1/2 rounded-full bg-white/52 blur-3xl" />

                <motion.button
                  type="button"
                  whileHover={reduceMotion ? undefined : { scale: 1.006 }}
                  className="group relative flex min-h-[420px] w-full cursor-zoom-in items-center justify-center px-4 pb-16 pt-10 text-left sm:px-8 lg:min-h-[min(74vh,820px)] lg:px-12 lg:pb-20 xl:px-14"
                  onClick={() => openLightbox(activeImage)}
                  aria-haspopup="dialog"
                  aria-label={`Ampliar galería de ${vehicle.brand} ${vehicle.model}`}
                >
                  <img
                    src={gallery[activeImage]}
                    alt={`${vehicle.brand} ${vehicle.model}`}
                    loading="eager"
                    fetchPriority="high"
                    decoding="async"
                    className="max-h-[72vh] w-full object-contain object-center drop-shadow-[0_34px_74px_rgba(12,12,12,0.18)] transition-transform duration-500 group-hover:scale-[1.018]"
                  />

                  <div className="absolute right-5 top-5 rounded-full bg-white/88 px-3 py-1.5 shadow-[0_8px_20px_rgba(10,10,10,0.06)] backdrop-blur-md">
                    <span className="font-body text-[10px] uppercase tracking-[0.24em] text-neutral-600">
                      {activeImage + 1} / {gallery.length}
                    </span>
                  </div>

                  <div className="pointer-events-none absolute bottom-5 right-5 flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 opacity-0 shadow-[0_12px_26px_rgba(10,10,10,0.08)] backdrop-blur-sm transition-opacity duration-200 group-hover:opacity-100">
                    <svg className="h-3.5 w-3.5 text-neutral-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7" />
                    </svg>
                    <span className="font-body text-[10px] uppercase tracking-wider text-neutral-700">Ampliar</span>
                  </div>
                </motion.button>

                {gallery.length > 1 && (
                  <div className="absolute inset-x-0 bottom-0 px-4 pb-4 sm:px-6 lg:px-8">
                    <div
                      role="tablist"
                      aria-label="Miniaturas de la galería del vehículo"
                      className="mx-auto flex max-w-max items-center gap-2 overflow-x-auto rounded-full bg-white/92 px-3 py-2 shadow-[0_18px_40px_rgba(12,12,12,0.08)] backdrop-blur-md scrollbar-none"
                    >
                      {gallery.map((image, index) => (
                        <button
                          type="button"
                          key={image}
                          onClick={() => setActiveImage(index)}
                          role="tab"
                          aria-selected={index === activeImage}
                          tabIndex={index === activeImage ? 0 : -1}
                          aria-label={`Ver foto ${index + 1} de ${gallery.length}`}
                          className={`relative h-11 w-11 flex-shrink-0 overflow-hidden rounded-full border transition-all duration-200 ${
                            index === activeImage
                              ? 'border-neutral-900 shadow-[0_10px_24px_rgba(10,10,10,0.12)]'
                              : 'border-neutral-200 opacity-72 hover:opacity-100'
                          }`}
                        >
                          <img
                            src={image}
                            alt={`Miniatura ${index + 1} de ${vehicle.brand} ${vehicle.model}`}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => openLightbox(activeImage)}
                        className="inline-flex h-11 flex-shrink-0 items-center justify-center rounded-full border border-neutral-200 px-4 font-body text-[11px] uppercase tracking-[0.18em] text-neutral-600 transition-colors duration-200 hover:border-neutral-900 hover:text-neutral-900"
                      >
                        Ver galería
                      </button>
                    </div>
                  </div>
                )}
              </motion.div>
            </div>

            <div className="flex flex-col gap-8">
              <motion.aside
                initial={reduceMotion ? false : { opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={reduceMotion ? { duration: 0 } : { duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                className="rounded-[32px] border border-neutral-200 bg-white p-6 shadow-[0_18px_42px_rgba(12,12,12,0.06)] lg:sticky lg:top-[104px] sm:p-7"
              >
                <div className="flex flex-col gap-3 sm:flex-row">
                  <Link
                    to="/contacto"
                    onClick={registerContact}
                    className="inline-flex flex-1 items-center justify-center rounded-full bg-neutral-100 px-4 py-3 font-body text-sm font-semibold text-neutral-900 transition-colors duration-200 hover:bg-neutral-200"
                  >
                    Solicitar cotización
                  </Link>
                  <a
                    href={buildWhatsAppUrl(`Hola, me interesa el ${vehicle.brand} ${vehicle.model} ${vehicle.year} (${vehicle.slug})`)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={registerContact}
                    className="inline-flex flex-1 items-center justify-center rounded-full border border-neutral-200 bg-white px-4 py-3 font-body text-sm font-semibold text-neutral-900 transition-colors duration-200 hover:border-neutral-900 hover:bg-neutral-50"
                  >
                    Hablar con un asesor
                  </a>
                </div>

                <p className="mt-4 text-center font-body text-sm text-neutral-500">
                  {vehicle.location
                    ? `Unidad disponible ahora en ${vehicle.location}. Coordinamos visita, reserva o cotización inmediata.`
                    : 'Inventario validado y listo para gestionar cotización, financiamiento o visita asistida.'}
                </p>

                <div className="mt-10 text-center">
                  <p className="font-body text-[11px] uppercase tracking-[0.24em] text-neutral-400">
                    {vehicle.brand} · {vehicle.year}
                  </p>
                  <h1 className="mt-3 font-heading text-[clamp(36px,4vw,58px)] font-800 leading-[0.92] tracking-tight text-neutral-900">
                    {vehicle.model}
                  </h1>
                  <p className="mx-auto mt-4 max-w-sm font-body text-base leading-relaxed text-neutral-500">
                    {vehicle.description}
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                    <Badge variant={vehicle.condition === 'Nuevo' ? 'red' : 'outline'}>{vehicle.condition}</Badge>
                    {vehicle.badge ? <Badge variant="default">{vehicle.badge}</Badge> : null}
                    {vehicle.location ? (
                      <span className="rounded-full border border-neutral-200 px-3 py-1.5 font-body text-[10px] uppercase tracking-[0.18em] text-neutral-500">
                        {vehicle.location}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="mt-10 rounded-[28px] border border-neutral-200 bg-neutral-50/80 px-5 py-5 text-center">
                  <p className="font-body text-[10px] uppercase tracking-[0.24em] text-neutral-400">Precio disponible</p>
                  <p className="mt-3 font-display text-[clamp(42px,4.8vw,64px)] tracking-tight text-neutral-900">
                    {formatPrice(vehicle.price, vehicle.currency)}
                  </p>
                  <p className="mt-2 font-body text-sm text-neutral-500">
                    {vehicle.condition === 'Nuevo'
                      ? 'Precio actualizado para entrega inmediata.'
                      : 'Unidad lista para evaluación, separación o negociación directa.'}
                  </p>
                </div>

                {summarySpecs.length > 0 && (
                  <div className="mt-8 rounded-[28px] border border-neutral-200 bg-white">
                    <div className="border-b border-neutral-200 px-5 py-4">
                      <p className="font-body text-[10px] uppercase tracking-[0.24em] text-neutral-400">
                        Configuración comercial
                      </p>
                    </div>
                    <dl className="divide-y divide-neutral-200">
                      {summarySpecs.map((spec) => (
                        <div key={spec.label} className="flex items-center justify-between gap-4 px-5 py-4">
                          <dt className="font-body text-sm text-neutral-500">{spec.label}</dt>
                          <dd className="text-right font-body text-sm font-semibold text-neutral-900">{spec.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}

                <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                  <div className="rounded-full border border-neutral-200 px-4 py-2 text-center">
                    <p className="font-body text-[10px] uppercase tracking-[0.22em] text-neutral-400">Condición</p>
                    <p className="mt-1 font-body text-sm font-semibold text-neutral-900">{vehicle.condition}</p>
                  </div>
                  {vehicle.color ? (
                    <div className="rounded-full border border-neutral-200 px-4 py-2 text-center">
                      <p className="font-body text-[10px] uppercase tracking-[0.22em] text-neutral-400">Color</p>
                      <p className="mt-1 font-body text-sm font-semibold text-neutral-900">{vehicle.color}</p>
                    </div>
                  ) : null}
                  {vehicle.category ? (
                    <div className="rounded-full border border-neutral-200 px-4 py-2 text-center">
                      <p className="font-body text-[10px] uppercase tracking-[0.22em] text-neutral-400">Categoría</p>
                      <p className="mt-1 font-body text-sm font-semibold text-neutral-900">{vehicle.category}</p>
                    </div>
                  ) : null}
                </div>

                <div className="mt-8 border-t border-neutral-200 pt-5 text-center">
                  <a
                    href={buildPhoneUrl()}
                    onClick={registerContact}
                    className="inline-flex items-center gap-2 font-body text-sm text-neutral-500 transition-colors duration-200 hover:text-neutral-900"
                  >
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                    </svg>
                    {COMPANY.phoneDisplay}
                  </a>
                </div>
              </motion.aside>

              {featureList.length > 0 && (
                <section className="rounded-[32px] border border-neutral-200 bg-white px-6 py-7 sm:px-7">
                  <div className="mb-6 flex items-center gap-3">
                    <span className="block h-px w-8 bg-b-red" />
                    <h2 className="font-heading text-lg font-700 uppercase tracking-widest text-neutral-900">
                      Aspectos destacados
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {featureList.map((feature) => (
                      <div key={feature} className="flex items-start gap-3 rounded-[22px] bg-neutral-50 px-4 py-4">
                        <span className="mt-1 h-2 w-2 flex-shrink-0 rounded-full bg-b-red" />
                        <p className="font-body text-sm leading-relaxed text-neutral-700">{feature}</p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {specEntries.length > 0 && (
                <section className="rounded-[32px] border border-neutral-200 bg-white px-6 py-7 sm:px-7">
                  <div className="mb-6 flex items-center gap-3">
                    <span className="block h-px w-8 bg-b-red" />
                    <h2 className="font-heading text-lg font-700 uppercase tracking-widest text-neutral-900">
                      Ficha técnica
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {specEntries.map((entry) => (
                      <div key={entry.key} className="rounded-[22px] border border-neutral-200 bg-white px-5 py-4">
                        <p className="mb-1 font-body text-[10px] uppercase tracking-[0.2em] text-neutral-400">
                          {entry.label}
                        </p>
                        <p className="font-body text-sm font-medium leading-relaxed text-neutral-900">
                          {entry.value}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 hidden lg:block">
        <div className="container-pad flex justify-end">
          <div className="pointer-events-auto flex w-full max-w-[560px] items-center gap-4 rounded-[28px] border border-neutral-200 bg-white/96 px-5 py-4 shadow-[0_24px_54px_rgba(10,10,10,0.14)] backdrop-blur-xl">
            <div className="min-w-0 flex-1">
              <p className="font-body text-[10px] uppercase tracking-[0.22em] text-neutral-400">Precio disponible</p>
              <div className="mt-1 flex items-center gap-2">
                <p className="font-display text-3xl tracking-tight text-neutral-900">
                  {formatPrice(vehicle.price, vehicle.currency)}
                </p>
                <svg className="h-4 w-4 text-neutral-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M19 9l-7 7-7-7" />
                </svg>
              </div>
              <p className="mt-1 font-body text-xs text-neutral-500">Gestión comercial inmediata</p>
            </div>
            <Link
              to="/contacto"
              onClick={registerContact}
              className="inline-flex min-w-[170px] items-center justify-center rounded-full bg-neutral-100 px-5 py-3 font-body text-sm font-semibold text-neutral-900 transition-colors duration-200 hover:bg-neutral-200"
            >
              Solicitar cotización
            </Link>
            <a
              href={buildWhatsAppUrl(`Hola, me interesa el ${vehicle.brand} ${vehicle.model} ${vehicle.year} (${vehicle.slug})`)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={registerContact}
              className="inline-flex min-w-[160px] items-center justify-center rounded-full bg-b-red px-5 py-3 font-body text-sm font-semibold text-white transition-colors duration-200 hover:bg-b-red-hover"
            >
              Hablar con un asesor
            </a>
          </div>
        </div>
      </div>

      {related.length > 0 && (
        <section className="bg-white border-t border-neutral-200 py-16">
          <div className="container-pad">
            <div className="flex items-center gap-3 mb-10">
              <span className="block w-8 h-px bg-b-red" />
              <h2 className="font-heading text-xl font-700 text-neutral-900 uppercase tracking-widest">También te puede interesar</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {related.map((relatedVehicle, index) => (
                <VehicleCard key={relatedVehicle.slug ?? relatedVehicle.id} vehicle={relatedVehicle} index={index} />
              ))}
            </div>
          </div>
        </section>
      )}

      <AnimatePresence>
        {lightbox && (
          <motion.div
            ref={lightboxRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={lightboxTitleId}
            className="fixed inset-0 z-[100] flex items-center justify-center"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            transition={reduceMotion ? { duration: 0 } : { duration: 0.2 }}
          >
            <div
              className="absolute inset-0 bg-black/92 backdrop-blur-sm"
              onClick={closeLightbox}
            />
            <h2 id={lightboxTitleId} className="sr-only">
              Galería ampliada de {vehicle.brand} {vehicle.model}
            </h2>

            <AnimatePresence mode="wait">
              <motion.img
                key={lightboxIdx}
                src={gallery[lightboxIdx]}
                alt={`${vehicle.brand} ${vehicle.model} — foto ${lightboxIdx + 1}`}
                className="relative z-10 max-w-[92vw] max-h-[85vh] object-contain"
                initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reduceMotion ? undefined : { opacity: 0, scale: 0.96 }}
                transition={reduceMotion ? { duration: 0 } : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                draggable={false}
              />
            </AnimatePresence>

            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3">
              {gallery.map((_, index) => (
                <button
                  type="button"
                  key={index}
                  onClick={() => setLightboxIdx(index)}
                  aria-label={`Ir a la foto ${index + 1}`}
                  aria-pressed={index === lightboxIdx}
                  className={`rounded-full transition-all duration-200 ${
                    index === lightboxIdx ? 'w-5 h-1.5 bg-white' : 'w-1.5 h-1.5 bg-white/40 hover:bg-white/70'
                  }`}
                />
              ))}
            </div>

            <button
              ref={closeButtonRef}
              type="button"
              onClick={closeLightbox}
              className="absolute top-5 right-5 z-20 w-10 h-10 flex items-center justify-center text-white/70 hover:text-white transition-colors"
              aria-label="Cerrar"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            {gallery.length > 1 && (
              <button
                type="button"
                onClick={lbPrev}
                className="absolute left-4 top-1/2 -translate-y-1/2 z-20 w-11 h-11 flex items-center justify-center bg-white/10 hover:bg-white/20 text-white transition-colors"
                aria-label="Anterior"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
            )}

            {gallery.length > 1 && (
              <button
                type="button"
                onClick={lbNext}
                className="absolute right-4 top-1/2 -translate-y-1/2 z-20 w-11 h-11 flex items-center justify-center bg-white/10 hover:bg-white/20 text-white transition-colors"
                aria-label="Siguiente"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            )}

            <div className="absolute top-5 left-1/2 -translate-x-1/2 z-20">
              <p className="font-body text-xs text-white/60 uppercase tracking-widest">
                {vehicle.brand} {vehicle.model} · {lightboxIdx + 1} / {gallery.length}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
