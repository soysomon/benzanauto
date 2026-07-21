import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { prefetchRoute } from '../../lib/routeModules'

const SLIDES = [
  {
    id: 'taller',
    category: 'Taller Autorizado',
    title: 'Servicio Toyota',
    subtitle: 'Tecnicos certificados · Repuestos originales',
    features: ['Diagnostico computarizado', 'Cambio de aceite y filtros', 'Alineacion y balanceo'],
    cta: 'Ver servicios',
    ctaLink: '/taller',
    image: '/images/benzan.webp',
    video: null,
  },
  {
    id: 'bar',
    category: 'Lifestyle',
    title: 'Bar & Grill',
    subtitle: 'Lun – Sab · 11 AM – 11 PM',
    features: ['Parrilla artesanal y cortes premium', 'Cocteleria clasica y especiales', 'Musica en vivo los fines de semana'],
    cta: 'Conocer el espacio',
    ctaLink: '/bar-grill',
    image: '/images/BAR.jpeg',
    video: null,
  },
  {
    id: 'gasolina',
    category: 'Estacion de Servicio',
    title: 'Texaco Benzan',
    subtitle: 'Estacion certificada · Abierta 24 / 7',
    features: ['Gasolina regular y premium', 'Diesel y GLP disponibles', 'Tienda de conveniencia'],
    cta: 'Mas informacion',
    ctaLink: '/bomba-gasolina',
    image: '/images/banner-desktop.webp',
    video: '/videos/texaco.mp4',
  },
]

const DRAG_THRESHOLD_PX = 8
const EDGE_TOLERANCE_PX = 12
const MOMENTUM_STOP_VELOCITY = 0.02
const MOMENTUM_FRICTION_MS = 280

function getPrefetchTarget(value = '') {
  if (!value) return ''
  return value.split('?')[0].split('#')[0]
}

function preventNativeDrag(event) {
  event.preventDefault()
}

function ServiceCard({ slide, warmRoute }) {
  const detailLabel = useMemo(() => `Ver detalle de ${slide.title}`, [slide.title])

  return (
    <Link
      to={slide.ctaLink}
      aria-label={detailLabel}
      draggable={false}
      onDragStart={preventNativeDrag}
      onMouseEnter={() => warmRoute(slide.ctaLink)}
      onFocus={() => warmRoute(slide.ctaLink)}
      onTouchStart={() => warmRoute(slide.ctaLink)}
      className="group relative block h-[clamp(420px,34vw,620px)] w-full cursor-pointer overflow-hidden rounded-[30px] border border-neutral-200/80 bg-neutral-950 shadow-[0_18px_48px_rgba(15,23,42,0.12)] transition-transform duration-300 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-b-red focus-visible:ring-offset-4 focus-visible:ring-offset-white"
      data-service-card={slide.id}
    >
      {slide.video ? (
        <video
          className="absolute inset-0 h-full w-full object-cover"
          src={slide.video}
          autoPlay
          muted
          loop
          playsInline
          poster={slide.image}
        />
      ) : (
        <img
          src={slide.image}
          alt={slide.title}
          loading="lazy"
          decoding="async"
          draggable={false}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03] group-focus-visible:scale-[1.03]"
        />
      )}

      <div className="pointer-events-none absolute inset-0 bg-black/24" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/88 via-black/50 to-black/20" />

      <div className="relative flex h-full flex-col justify-between p-6 sm:p-7 lg:p-8">
        <div className="max-w-[26rem]">
          <p className="font-body text-[11px] font-semibold uppercase tracking-[0.22em] text-white/72">
            {slide.category}
          </p>
        </div>

        <div className="max-w-[30rem]">
          <h3
            className="font-heading text-[clamp(28px,4vw,54px)] font-800 leading-[0.95] tracking-tight text-white"
            style={{ textShadow: '0 6px 18px rgba(0,0,0,0.45)' }}
          >
            {slide.title}
          </h3>
          <p
            className="mt-3 max-w-[28rem] font-body text-sm leading-relaxed text-white sm:text-[15px]"
            style={{ textShadow: '0 3px 12px rgba(0,0,0,0.55)' }}
          >
            {slide.subtitle}
          </p>

          <ul className="mt-5 space-y-2.5">
            {slide.features.map((feature) => (
              <li key={feature} className="flex items-start gap-3">
                <span className="mt-[7px] h-1.5 w-1.5 flex-shrink-0 rounded-full bg-b-red" />
                <span
                  className="font-body text-sm leading-relaxed text-white"
                  style={{ textShadow: '0 2px 10px rgba(0,0,0,0.5)' }}
                >
                  {feature}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-7 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 font-body text-xs font-semibold uppercase tracking-[0.18em] text-neutral-900 transition-all duration-200 group-hover:bg-neutral-100 group-hover:shadow-[0_10px_32px_rgba(255,255,255,0.22)]">
            <span>{slide.cta}</span>
            <svg className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </div>
        </div>
      </div>
    </Link>
  )
}

export default function ServicesCarousel() {
  const scrollRef = useRef(null)
  const slideRefs = useRef([])
  const momentumFrameRef = useRef(null)
  const clearClickBlockTimerRef = useRef(null)
  const detachDragListenersRef = useRef(null)
  const hasAutoCenteredRef = useRef(false)
  const dragStateRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startScrollLeft: 0,
    lastX: 0,
    lastTimestamp: 0,
    velocity: 0,
  })
  const suppressClickRef = useRef(false)

  const [canScrollPrev, setCanScrollPrev] = useState(false)
  const [canScrollNext, setCanScrollNext] = useState(true)
  const [isDragging, setIsDragging] = useState(false)

  const warmRoute = useCallback((path) => {
    const target = getPrefetchTarget(path)
    if (!target || target.startsWith('http') || target.startsWith('mailto:') || target.startsWith('tel:')) return
    void prefetchRoute(target)
  }, [])

  const clearSuppressedClick = useCallback(() => {
    if (clearClickBlockTimerRef.current) {
      window.clearTimeout(clearClickBlockTimerRef.current)
      clearClickBlockTimerRef.current = null
    }
    suppressClickRef.current = false
  }, [])

  const detachDragListeners = useCallback(() => {
    if (typeof detachDragListenersRef.current === 'function') {
      detachDragListenersRef.current()
      detachDragListenersRef.current = null
    }
  }, [])

  const stopMomentum = useCallback(() => {
    if (momentumFrameRef.current) {
      window.cancelAnimationFrame(momentumFrameRef.current)
      momentumFrameRef.current = null
    }
  }, [])

  const centerSlide = useCallback((index, behavior = 'auto') => {
    const element = scrollRef.current
    const slideElement = slideRefs.current[index]
    if (!element || !slideElement) return

    const maxScrollLeft = Math.max(0, element.scrollWidth - element.clientWidth)
    const targetLeft = slideElement.offsetLeft - (element.clientWidth - slideElement.clientWidth) / 2
    const nextScrollLeft = Math.min(Math.max(targetLeft, 0), maxScrollLeft)

    element.scrollTo({
      left: nextScrollLeft,
      behavior,
    })
  }, [])

  const updateEdgeState = useCallback(() => {
    const element = scrollRef.current
    if (!element) return

    const maxScrollLeft = Math.max(0, element.scrollWidth - element.clientWidth)
    setCanScrollPrev(element.scrollLeft > EDGE_TOLERANCE_PX)
    setCanScrollNext(element.scrollLeft < maxScrollLeft - EDGE_TOLERANCE_PX)
  }, [])

  const startMomentum = useCallback((initialVelocity) => {
    const element = scrollRef.current
    if (!element || Math.abs(initialVelocity) < MOMENTUM_STOP_VELOCITY) {
      updateEdgeState()
      return
    }

    stopMomentum()

    let velocity = initialVelocity
    let lastTimestamp = performance.now()

    const step = (timestamp) => {
      const activeElement = scrollRef.current
      if (!activeElement) {
        stopMomentum()
        return
      }

      const deltaTime = timestamp - lastTimestamp
      lastTimestamp = timestamp

      activeElement.scrollLeft += velocity * deltaTime
      const maxScrollLeft = Math.max(0, activeElement.scrollWidth - activeElement.clientWidth)
      const atStart = activeElement.scrollLeft <= 0.5
      const atEnd = activeElement.scrollLeft >= maxScrollLeft - 0.5

      velocity *= Math.exp(-deltaTime / MOMENTUM_FRICTION_MS)
      updateEdgeState()

      if (Math.abs(velocity) < MOMENTUM_STOP_VELOCITY || atStart || atEnd) {
        stopMomentum()
        updateEdgeState()
        return
      }

      momentumFrameRef.current = window.requestAnimationFrame(step)
    }

    momentumFrameRef.current = window.requestAnimationFrame(step)
  }, [stopMomentum, updateEdgeState])

  const scrollByViewport = useCallback((direction) => {
    const element = scrollRef.current
    if (!element) return

    stopMomentum()
    clearSuppressedClick()

    const amount = Math.max(element.clientWidth * 0.84, 320)
    element.scrollBy({
      left: amount * direction,
      behavior: 'smooth',
    })
  }, [clearSuppressedClick, stopMomentum])

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return

    updateEdgeState()

    const handleScroll = () => updateEdgeState()
    const resizeObserver = new ResizeObserver(() => updateEdgeState())

    element.addEventListener('scroll', handleScroll, { passive: true })
    resizeObserver.observe(element)
    if (element.firstElementChild) {
      resizeObserver.observe(element.firstElementChild)
    }

    return () => {
      element.removeEventListener('scroll', handleScroll)
      resizeObserver.disconnect()
    }
  }, [updateEdgeState])

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return undefined

    const shouldCenterDesktopCard = () => window.matchMedia('(min-width: 1024px)').matches

    const applyInitialCentering = () => {
      if (hasAutoCenteredRef.current || !shouldCenterDesktopCard()) return
      centerSlide(1, 'auto')
      hasAutoCenteredRef.current = true
      updateEdgeState()
    }

    let frameB = 0
    const frameA = window.requestAnimationFrame(() => {
      frameB = window.requestAnimationFrame(applyInitialCentering)
    })

    const resizeObserver = new ResizeObserver(() => {
      if (!hasAutoCenteredRef.current && shouldCenterDesktopCard()) {
        applyInitialCentering()
      }
    })

    resizeObserver.observe(element)

    return () => {
      window.cancelAnimationFrame(frameA)
      if (frameB) {
        window.cancelAnimationFrame(frameB)
      }
      resizeObserver.disconnect()
    }
  }, [centerSlide, updateEdgeState])

  useEffect(() => () => {
    stopMomentum()
    detachDragListeners()
    clearSuppressedClick()
  }, [clearSuppressedClick, detachDragListeners, stopMomentum])

  const endDrag = useCallback((shouldLaunchMomentum = true) => {
    if (!dragStateRef.current.active) return

    detachDragListeners()

    const velocity = dragStateRef.current.moved ? dragStateRef.current.velocity : 0
    dragStateRef.current.active = false
    setIsDragging(false)

    if (dragStateRef.current.moved) {
      suppressClickRef.current = true
      if (clearClickBlockTimerRef.current) {
        window.clearTimeout(clearClickBlockTimerRef.current)
      }
      clearClickBlockTimerRef.current = window.setTimeout(() => {
        suppressClickRef.current = false
      }, 180)
    }

    if (shouldLaunchMomentum && Math.abs(velocity) >= MOMENTUM_STOP_VELOCITY) {
      startMomentum(velocity)
    } else {
      updateEdgeState()
    }
  }, [detachDragListeners, startMomentum, updateEdgeState])

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return undefined

    const handleMouseDown = (event) => {
      if (event.button !== 0) return
      if (event.target.closest('button')) return

      stopMomentum()
      clearSuppressedClick()

      dragStateRef.current = {
        active: true,
        moved: false,
        startX: event.clientX,
        startScrollLeft: element.scrollLeft,
        lastX: event.clientX,
        lastTimestamp: performance.now(),
        velocity: 0,
      }

      setIsDragging(true)

      const handleMouseMove = (moveEvent) => {
        if (!dragStateRef.current.active) return

        const activeElement = scrollRef.current
        if (!activeElement) return

        const deltaX = moveEvent.clientX - dragStateRef.current.startX
        const currentTimestamp = performance.now()
        const deltaTime = Math.max(currentTimestamp - dragStateRef.current.lastTimestamp, 1)

        if (Math.abs(deltaX) > DRAG_THRESHOLD_PX) {
          dragStateRef.current.moved = true
        }

        if (!dragStateRef.current.moved) {
          dragStateRef.current.lastX = moveEvent.clientX
          dragStateRef.current.lastTimestamp = currentTimestamp
          return
        }

        moveEvent.preventDefault()
        activeElement.scrollLeft = dragStateRef.current.startScrollLeft - deltaX
        dragStateRef.current.velocity = (dragStateRef.current.lastX - moveEvent.clientX) / deltaTime
        dragStateRef.current.lastX = moveEvent.clientX
        dragStateRef.current.lastTimestamp = currentTimestamp
      }

      const handleMouseUp = () => {
        endDrag(true)
      }

      const handleWindowBlur = () => {
        endDrag(false)
      }

      window.addEventListener('mousemove', handleMouseMove)
      window.addEventListener('mouseup', handleMouseUp)
      window.addEventListener('blur', handleWindowBlur)

      detachDragListenersRef.current = () => {
        window.removeEventListener('mousemove', handleMouseMove)
        window.removeEventListener('mouseup', handleMouseUp)
        window.removeEventListener('blur', handleWindowBlur)
      }
    }

    element.addEventListener('mousedown', handleMouseDown)

    return () => {
      element.removeEventListener('mousedown', handleMouseDown)
    }
  }, [clearSuppressedClick, endDrag, stopMomentum])

  const handleClickCapture = useCallback((event) => {
    if (!suppressClickRef.current) return
    if (!event.target.closest('a')) return

    event.preventDefault()
    event.stopPropagation()
    clearSuppressedClick()
  }, [clearSuppressedClick])

  const handleKeyDown = useCallback((event) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      scrollByViewport(1)
      return
    }

    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      scrollByViewport(-1)
    }
  }, [scrollByViewport])

  return (
    <section className="overflow-hidden bg-white py-12">
      <div className="mb-8 flex items-end justify-between gap-6 px-[clamp(1.5rem,4vw,4.5rem)]">
        <div className="max-w-2xl">
          <div className="mb-3 flex items-center gap-4">
            <span className="block h-px w-8 flex-shrink-0 bg-b-red" />
            <h2 className="font-heading text-2xl font-800 tracking-tight text-neutral-900 sm:text-3xl">
              Nuestros Servicios
            </h2>
          </div>
          <p className="font-body text-sm leading-relaxed text-neutral-500 sm:text-[15px]">
            Desliza libremente con trackpad, touch o arrastre para explorar cada experiencia sin pausas artificiales.
          </p>
        </div>
      </div>

      <div className="relative">
        <div
          ref={scrollRef}
          role="region"
          aria-label="Carrusel horizontal de servicios Benzan"
          aria-roledescription="carrusel"
          tabIndex={0}
          onDragStart={preventNativeDrag}
          onClickCapture={handleClickCapture}
          onKeyDown={handleKeyDown}
          className={`scrollbar-none overflow-x-auto pb-5 pt-1 outline-none ${isDragging ? 'cursor-grabbing select-none' : 'cursor-grab'}`}
          style={{
            scrollBehavior: 'auto',
            scrollPaddingInline: 'clamp(1.5rem, 6vw, 5.5rem)',
            WebkitOverflowScrolling: 'touch',
            overscrollBehaviorX: 'contain',
            touchAction: 'pan-y pinch-zoom',
          }}
        >
          <div className="flex min-w-max gap-[clamp(1rem,1.8vw,1.6rem)] px-[clamp(1.5rem,6vw,5.5rem)]">
            {SLIDES.map((slide, index) => (
              <div
                key={slide.id}
                className="min-w-0 flex-none"
                style={{ width: 'clamp(320px, 74vw, 1180px)' }}
                ref={(node) => {
                  slideRefs.current[index] = node
                }}
              >
                <ServiceCard slide={slide} warmRoute={warmRoute} />
              </div>
            ))}
          </div>
        </div>

        <div className="pointer-events-none absolute inset-y-0 left-0 right-0 hidden items-center justify-between px-[clamp(1rem,3vw,2rem)] md:flex">
          <button
            type="button"
            onClick={() => scrollByViewport(-1)}
            disabled={!canScrollPrev}
            aria-label="Desplazar servicios hacia la izquierda"
            className="pointer-events-auto flex h-12 w-12 items-center justify-center rounded-[18px] border border-neutral-200/90 bg-white/92 text-neutral-700 shadow-[0_12px_28px_rgba(15,23,42,0.08)] backdrop-blur transition-all duration-200 hover:border-neutral-300 hover:text-neutral-900 disabled:pointer-events-none disabled:opacity-30"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => scrollByViewport(1)}
            disabled={!canScrollNext}
            aria-label="Desplazar servicios hacia la derecha"
            className="pointer-events-auto flex h-12 w-12 items-center justify-center rounded-[18px] border border-neutral-200/90 bg-white/92 text-neutral-700 shadow-[0_12px_28px_rgba(15,23,42,0.08)] backdrop-blur transition-all duration-200 hover:border-neutral-300 hover:text-neutral-900 disabled:pointer-events-none disabled:opacity-30"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>

        <div className="mt-4 flex items-center justify-between px-[clamp(1.5rem,4vw,4.5rem)] md:hidden">
          <p className="font-body text-[11px] uppercase tracking-[0.18em] text-neutral-400">
            Desliza para explorar
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => scrollByViewport(-1)}
              disabled={!canScrollPrev}
              aria-label="Desplazar servicios hacia la izquierda"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-700 transition-all duration-200 disabled:opacity-35"
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => scrollByViewport(1)}
              disabled={!canScrollNext}
              aria-label="Desplazar servicios hacia la derecha"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-700 transition-all duration-200 disabled:opacity-35"
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
