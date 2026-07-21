import { useState, useEffect, useCallback, useId, useMemo, useRef } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import VehicleCard from '../components/ui/VehicleCard'
import Badge from '../components/ui/Badge'
import CarouselArrowButton from '../components/ui/CarouselArrowButton'
import StatePanel from '../components/ui/StatePanel'
import SeoMeta from '../components/seo/SeoMeta'
import { COMPANY, buildMapsUrl, buildPhoneUrl, buildWhatsAppUrl } from '../../shared/company.js'
import { getRelatedVehicles, getVehicleDetail, trackVehicleContact } from '../lib/publicApi'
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

function pickVehicleSpecValue(specs, keys = []) {
  if (!specs || typeof specs !== 'object') return ''

  for (const key of keys) {
    const value = normalizeSpecValue(specs[key])
    if (value) return value
  }

  return ''
}

function estimateVehicleFinancing(price, currency = 'USD') {
  if (!Number.isFinite(price) || price <= 0) return null

  const termMonths = currency === 'DOP' ? 84 : 72
  const annualRate = currency === 'DOP' ? 0.129 : 0.089
  const financedAmount = price * 0.8
  const monthlyRate = annualRate / 12
  const payment = monthlyRate === 0
    ? financedAmount / termMonths
    : (financedAmount * monthlyRate) / (1 - (1 + monthlyRate) ** -termMonths)

  return Number.isFinite(payment) ? payment : null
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
        setRelated([])

        try {
          const relatedVehicles = await getRelatedVehicles(detail.slug ?? slug, { limit: 4 })

          if (!ignore) {
            setRelated(
              relatedVehicles
                .filter((item) => item.slug !== detail.slug)
                .slice(0, 4),
            )
          }
        } catch {
          if (!ignore) {
            setRelated([])
          }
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
    new Intl.NumberFormat(currency === 'DOP' ? 'es-DO' : 'en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(price)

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
      `Ubicación: ${COMPANY.dealerLocationName}, ${COMPANY.plusCode}.`,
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
      { key: 'transmission', label: 'Transmisión', value: normalizeSpecValue(vehicle.transmission) },
      { key: 'fuel', label: 'Combustible', value: normalizeSpecValue(vehicle.fuel) },
      { key: 'traction', label: 'Tracción', value: normalizeSpecValue(vehicle.traction) },
      { key: 'category', label: 'Categoría', value: normalizeSpecValue(vehicle.category) },
      {
        key: 'doors',
        label: 'Puertas',
        value: pickVehicleSpecValue(vehicle.specs, ['puertas', 'doors']),
      },
      {
        key: 'passengers',
        label: 'Pasajeros',
        value: pickVehicleSpecValue(vehicle.specs, ['pasajeros', 'capacidad', 'passengers', 'seats']),
      },
      {
        key: 'mileage',
        label: 'Kilometraje',
        value: typeof vehicle.mileage === 'number'
          ? `${vehicle.mileage.toLocaleString()} km`
          : normalizeSpecValue(vehicle.mileage),
      },
      {
        key: 'color',
        label: 'Color',
        value: normalizeSpecValue(vehicle.color),
      },
    ].filter((spec) => spec.value)
  }, [vehicle])

  const heroSpecs = useMemo(() => {
    if (!vehicle) return []

    return [
      {
        key: 'motor',
        label: 'Motor',
        value: pickVehicleSpecValue(vehicle.specs, ['motor', 'engine']),
      },
      {
        key: 'transmission',
        label: 'Transmisión',
        value: normalizeSpecValue(vehicle.transmission),
      },
      {
        key: 'fuel',
        label: 'Combustible',
        value: normalizeSpecValue(vehicle.fuel),
      },
      {
        key: 'traction',
        label: 'Tracción',
        value: normalizeSpecValue(vehicle.traction),
      },
    ].filter((spec) => spec.value).slice(0, 3)
  }, [vehicle])

  const featureList = useMemo(
    () => (Array.isArray(vehicle?.features) ? vehicle.features.filter(Boolean) : []),
    [vehicle],
  )

  const financeEstimate = useMemo(
    () => estimateVehicleFinancing(vehicle?.price, vehicle?.currency),
    [vehicle?.currency, vehicle?.price],
  )

  const galleryCount = gallery.length
  const activeGalleryImage = gallery[activeImage] ?? gallery[0] ?? ''
  const titleBadges = [vehicle?.condition, vehicle?.badge].filter(Boolean)
  const showroomMessage = `Unidad disponible ahora en ${COMPANY.dealerLocationName}. Referencia rápida: ${COMPANY.plusCode}. Coordinamos visita, reserva o cotización inmediata.`
  const commercialDescription = vehicle?.description
    || 'Ficha comercial preparada para acompañarte con cotización, reserva y coordinación inmediata con el equipo.'

  const goToPreviousImage = useCallback((event) => {
    if (galleryCount <= 1) return
    event?.stopPropagation?.()
    setActiveImage((currentIndex) => (currentIndex - 1 + galleryCount) % galleryCount)
  }, [galleryCount])

  const goToNextImage = useCallback((event) => {
    if (galleryCount <= 1) return
    event?.stopPropagation?.()
    setActiveImage((currentIndex) => (currentIndex + 1) % galleryCount)
  }, [galleryCount])

  const handleHeroGalleryKeyDown = (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openLightbox(activeImage)
    }
  }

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
        <div className="mx-auto max-w-[1880px] px-4 py-10 sm:px-6 lg:px-10 xl:px-14">
          <div
            className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.82fr)_minmax(360px,0.78fr)] xl:gap-16"
            role="status"
            aria-live="polite"
            aria-busy="true"
          >
            <span className="sr-only">Cargando ficha del vehículo.</span>
            <div className="flex flex-col gap-4">
              <div
                aria-hidden="true"
                className="aspect-[1.18/1] w-full rounded-[28px] bg-neutral-100 animate-pulse sm:aspect-[1.45/1] lg:aspect-[1.68/1] lg:min-h-[min(74vh,960px)]"
              />
              <div className="flex gap-3 overflow-hidden">
                {[0, 1, 2, 3].map((item) => (
                  <div
                    key={item}
                    aria-hidden="true"
                    className="h-20 w-28 flex-shrink-0 rounded-[18px] bg-neutral-100 animate-pulse sm:h-24 sm:w-36"
                  />
                ))}
              </div>
            </div>
            <div className="space-y-5 lg:max-w-[520px] lg:justify-self-end lg:pt-4">
              <div aria-hidden="true" className="h-4 w-32 rounded-full bg-neutral-100 animate-pulse" />
              <div aria-hidden="true" className="h-16 w-3/4 rounded-[24px] bg-neutral-100 animate-pulse" />
              <div aria-hidden="true" className="h-20 rounded-[24px] bg-neutral-100 animate-pulse" />
              <div aria-hidden="true" className="grid grid-cols-3 gap-3">
                {[0, 1, 2].map((item) => (
                  <div key={item} className="h-20 rounded-[22px] bg-neutral-100 animate-pulse" />
                ))}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[0, 1, 2, 3].map((item) => (
                  <div key={item} aria-hidden="true" className="h-20 rounded-[24px] bg-neutral-100 animate-pulse" />
                ))}
              </div>
              <div aria-hidden="true" className="h-64 rounded-[28px] bg-neutral-100 animate-pulse" />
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
      <div className="border-b border-neutral-200 bg-white/95 pb-4 pt-24 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1880px] items-center px-4 sm:px-6 lg:px-10 xl:px-14">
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

      <section className="bg-white pb-24 pt-6 lg:pb-32 lg:pt-8">
        <div className="mx-auto max-w-[1880px] px-4 sm:px-6 lg:px-10 xl:px-14">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.82fr)_minmax(360px,0.78fr)] xl:gap-16">
            <div className="min-w-0 lg:sticky lg:top-[94px] lg:self-start">
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={reduceMotion ? { duration: 0 } : { duration: 0.5 }}
                className="space-y-5"
              >
                <motion.div
                  role="button"
                  tabIndex={0}
                  whileHover={reduceMotion ? undefined : { scale: 1.006 }}
                  className="group relative w-full cursor-zoom-in overflow-hidden rounded-[28px] border border-neutral-200/70 bg-neutral-50 text-left outline-none focus-visible:ring-2 focus-visible:ring-b-red focus-visible:ring-offset-2"
                  onClick={() => openLightbox(activeImage)}
                  onKeyDown={handleHeroGalleryKeyDown}
                  aria-label={`Ampliar galería de ${vehicle.brand} ${vehicle.model}`}
                  aria-haspopup="dialog"
                >
                  <div className="relative aspect-[1.18/1] min-h-[420px] sm:aspect-[1.42/1] lg:aspect-[1.68/1] lg:min-h-[min(74vh,960px)]">
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/6 via-transparent to-black/6" />
                    <img
                      src={activeGalleryImage}
                      alt={`${vehicle.brand} ${vehicle.model}`}
                      loading="eager"
                      fetchPriority="high"
                      decoding="async"
                      className="h-full w-full object-cover object-center transition-transform duration-700 group-hover:scale-[1.015]"
                    />

                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/16 via-black/[0.03] to-transparent" />

                    <div className="absolute right-5 top-5 rounded-full bg-white/92 px-3 py-1.5 backdrop-blur-md">
                      <span className="font-body text-[10px] uppercase tracking-[0.24em] text-neutral-700">
                        {activeImage + 1} / {galleryCount}
                      </span>
                    </div>

                    {galleryCount > 1 ? (
                      <>
                        <CarouselArrowButton
                          direction="previous"
                          label="Ver imagen anterior"
                          variant="light"
                          size="md"
                          onClick={goToPreviousImage}
                          className="absolute left-5 top-1/2 z-20 -translate-y-1/2"
                        />
                        <CarouselArrowButton
                          direction="next"
                          label="Ver imagen siguiente"
                          variant="light"
                          size="md"
                          onClick={goToNextImage}
                          className="absolute right-5 top-1/2 z-20 -translate-y-1/2"
                        />
                      </>
                    ) : null}

                    <div className="pointer-events-none absolute bottom-5 right-5 flex items-center gap-2 rounded-full bg-white/92 px-3 py-1.5 opacity-0 backdrop-blur-sm transition-opacity duration-200 group-hover:opacity-100">
                      <svg className="h-3.5 w-3.5 text-neutral-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7" />
                      </svg>
                      <span className="font-body text-[10px] uppercase tracking-[0.2em] text-neutral-700">Abrir galería</span>
                    </div>
                  </div>
                </motion.div>

                {galleryCount > 1 && (
                  <div
                    role="tablist"
                    aria-label="Miniaturas de la galería del vehículo"
                    className="flex items-center gap-3 overflow-x-auto pb-1 scrollbar-none"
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
                        className={`relative h-20 w-28 flex-shrink-0 overflow-hidden rounded-[18px] border transition-all duration-200 sm:h-24 sm:w-36 ${
                          index === activeImage
                            ? 'border-neutral-900 shadow-[0_12px_24px_rgba(10,10,10,0.08)]'
                            : 'border-neutral-200 hover:border-neutral-400'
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
                  </div>
                )}
              </motion.div>
            </div>

            <div className="flex flex-col gap-10 lg:min-w-[360px] lg:pl-2 xl:pl-6">
              <motion.aside
                initial={reduceMotion ? false : { opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={reduceMotion ? { duration: 0 } : { duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-8 lg:ml-auto lg:max-w-[520px] lg:pl-2"
              >
                <div className="border-b border-neutral-200 pb-8">
                  <p className="font-body text-[11px] uppercase tracking-[0.24em] text-neutral-400">
                    {vehicle.brand} · {vehicle.year}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <h1 className="font-heading text-[clamp(46px,4.8vw,86px)] font-800 leading-[0.9] tracking-tight text-neutral-900">
                      {vehicle.model}
                    </h1>
                    {titleBadges.length ? (
                      <div className="flex flex-wrap items-center gap-2">
                        {titleBadges.map((badgeLabel) => (
                          <Badge
                            key={badgeLabel}
                            variant={badgeLabel === vehicle.condition && vehicle.condition === 'Nuevo' ? 'red' : 'outline'}
                          >
                            {badgeLabel}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <p className="mt-5 max-w-[48ch] font-body text-base leading-[1.95] text-neutral-500 sm:text-lg">
                    {commercialDescription}
                  </p>

                  {heroSpecs.length > 0 && (
                    <div className="mt-8 grid grid-cols-1 gap-4 border-t border-neutral-200 pt-6 sm:grid-cols-3">
                      {heroSpecs.map((spec) => (
                        <div key={spec.key ?? spec.label} className="min-w-0">
                          <p className="font-body text-[10px] uppercase tracking-[0.22em] text-neutral-400">{spec.label}</p>
                          <p className="mt-2 font-heading text-[clamp(22px,2.15vw,34px)] font-700 tracking-tight text-neutral-900">
                            {spec.value}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {summarySpecs.length > 0 ? (
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-6 border-b border-neutral-200 pb-8 sm:grid-cols-3">
                    {summarySpecs.slice(0, 6).map((spec) => (
                      <div key={spec.key ?? spec.label} className="min-w-0">
                        <dt className="font-body text-[10px] uppercase tracking-[0.2em] text-neutral-400">
                          {spec.label}
                        </dt>
                        <dd className="mt-2 font-body text-sm font-semibold leading-relaxed text-neutral-900 sm:text-base">
                          {spec.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : null}

                <div className="relative z-20 grid gap-3 sm:grid-cols-2">
                  <Link
                    to="/contacto"
                    onClick={registerContact}
                    className="inline-flex items-center justify-center gap-2 rounded-[18px] bg-neutral-900 px-5 py-4 font-body text-sm font-semibold text-white transition-colors duration-200 hover:bg-neutral-800"
                  >
                    Solicitar cotización
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M7 17L17 7M17 7H9m8 0v8" />
                    </svg>
                  </Link>
                  <a
                    href={buildWhatsAppUrl(`Hola, me interesa el ${vehicle.brand} ${vehicle.model} ${vehicle.year} (${vehicle.slug})`)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={registerContact}
                    className="inline-flex items-center justify-center gap-2 rounded-[18px] border border-neutral-200 bg-white px-5 py-4 font-body text-sm font-semibold text-neutral-900 transition-colors duration-200 hover:border-neutral-900 hover:bg-neutral-50"
                  >
                    Hablar con un asesor
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M7 17L17 7M17 7H9m8 0v8" />
                    </svg>
                  </a>
                </div>

                <div className="border-b border-neutral-200 pb-8">
                  <div className="flex items-start gap-3">
                    <span className="mt-1 text-neutral-400">
                      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M12 21s-6-4.35-6-10a6 6 0 1112 0c0 5.65-6 10-6 10z" />
                        <circle cx="12" cy="11" r="2.2" strokeWidth="1.7" />
                      </svg>
                    </span>
                    <div className="min-w-0">
                      <p className="font-body text-sm leading-relaxed text-neutral-500">
                        {showroomMessage}
                      </p>
                      <div className="mt-4 flex flex-wrap items-center gap-3">
                        <a
                          href={buildMapsUrl()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 rounded-full border border-neutral-200 px-4 py-2 font-body text-xs font-semibold uppercase tracking-[0.18em] text-neutral-700 transition-colors duration-200 hover:border-neutral-900 hover:text-neutral-900"
                        >
                          Abrir mapa
                          <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M7 17L17 7M17 7H9m8 0v8" />
                          </svg>
                        </a>
                        <span className="font-body text-xs uppercase tracking-[0.18em] text-neutral-400">
                          {COMPANY.plusCode}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid gap-8 border-b border-neutral-200 pb-8 sm:grid-cols-2">
                  <div>
                    <p className="font-body text-[10px] uppercase tracking-[0.24em] text-neutral-400">Precio disponible</p>
                    <p className="mt-4 font-display text-[clamp(46px,4.4vw,74px)] tracking-tight text-neutral-900">
                      {formatPrice(vehicle.price, vehicle.currency)}
                    </p>
                    <p className="mt-4 max-w-sm font-body text-sm leading-relaxed text-neutral-500">
                      {vehicle.condition === 'Nuevo'
                        ? 'Precio actualizado para entrega inmediata y coordinación comercial prioritaria.'
                        : 'Unidad lista para evaluación, separación o negociación directa con acompañamiento comercial.'}
                    </p>
                  </div>

                  <div>
                    <p className="font-body text-[10px] uppercase tracking-[0.24em] text-neutral-400">
                      Financiamiento disponible
                    </p>
                    <p className="mt-4 font-heading text-[clamp(24px,2.8vw,42px)] font-700 leading-tight tracking-tight text-neutral-900">
                      {financeEstimate ? `Desde ${formatPrice(financeEstimate, vehicle.currency)}/mes` : 'Cotiza tu plan'}
                    </p>
                    <p className="mt-4 max-w-sm font-body text-sm leading-relaxed text-neutral-500">
                      {financeEstimate
                        ? 'Estimado referencial sujeto a inicial, plazo, validación y condiciones del plan.'
                        : 'Podemos armar una propuesta con inicial, plazo y acompañamiento comercial en minutos.'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4">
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
                  {vehicle.color ? (
                    <span className="font-body text-sm text-neutral-400">Color · {vehicle.color}</span>
                  ) : null}
                </div>

                {featureList.length > 0 && (
                  <section className="border-t border-neutral-200 pt-8">
                    <div className="mb-6 flex items-center gap-3">
                      <span className="block h-px w-8 bg-b-red" />
                      <h2 className="font-heading text-lg font-700 uppercase tracking-widest text-neutral-900">
                        Aspectos destacados
                      </h2>
                    </div>
                    <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
                      {featureList.map((feature) => (
                        <div key={feature} className="flex items-start gap-3 border-b border-neutral-100 pb-4">
                          <span className="mt-1.5 h-2 w-2 flex-shrink-0 rounded-full bg-b-red" />
                          <p className="font-body text-sm leading-relaxed text-neutral-700">{feature}</p>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {specEntries.length > 0 && (
                  <section className="border-t border-neutral-200 pt-8">
                    <div className="mb-6 flex items-center gap-3">
                      <span className="block h-px w-8 bg-b-red" />
                      <h2 className="font-heading text-lg font-700 uppercase tracking-widest text-neutral-900">
                        Ficha técnica
                      </h2>
                    </div>
                    <div className="grid grid-cols-1 gap-x-10 sm:grid-cols-2">
                      {specEntries.map((entry) => (
                        <div key={entry.key} className="border-b border-neutral-100 py-4">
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
              </motion.aside>
            </div>
          </div>
        </div>
      </section>

      {related.length > 0 && (
        <section className="bg-white border-t border-neutral-200 py-16">
          <div className="container-pad">
            <div className="flex items-center gap-3 mb-10">
              <span className="block w-8 h-px bg-b-red" />
              <h2 className="font-heading text-xl font-700 text-neutral-900 uppercase tracking-widest">También te puede interesar</h2>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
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
              <>
                <CarouselArrowButton
                  direction="previous"
                  label="Ver imagen anterior"
                  variant="dark"
                  size="md"
                  onClick={lbPrev}
                  className="absolute left-4 top-1/2 z-20 -translate-y-1/2"
                />
                <CarouselArrowButton
                  direction="next"
                  label="Ver imagen siguiente"
                  variant="dark"
                  size="md"
                  onClick={lbNext}
                  className="absolute right-4 top-1/2 z-20 -translate-y-1/2"
                />
              </>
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
