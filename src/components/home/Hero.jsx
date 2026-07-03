import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { prefetchRoute } from '../../lib/routeModules'

const YOUTUBE_END_BUFFER_MS = 10_000
const YOUTUBE_DEFAULT_DURATION_MS = 60_000
const YOUTUBE_MIN_ADVANCE_MS = 6_000
const YOUTUBE_EMBED_HOST = 'https://www.youtube-nocookie.com'

let youtubeIframeApiPromise

const MEDIA_SLIDES = [
  {
    type: 'image',
    src: '/images/slide2.png',
    duration: 5500,
    label: 'Land Cruiser 300',
  },
  {
    type: 'image',
    src: '/images/slide3.png',
    duration: 5500,
    label: 'Slides Benzan Auto',
  },
  {
    type: 'youtube',
    videoId: '0BlPS65WN5Q',
    label: 'Hilux en acción',
    poster: '/images/slide2.png',
  },
  {
    type: 'image',
    src: '/images/slide1.png',
    duration: 5500,
    label: 'Fortuner 4x4',
  },
]

function getSlideKey(slide) {
  return slide.type === 'youtube' ? slide.videoId : slide.src
}

export function getSlideAdvanceDelay(slide, youtubeDurationMs) {
  if (slide.type === 'image') return slide.duration

  const safeDurationMs = Number.isFinite(youtubeDurationMs) && youtubeDurationMs > 0
    ? youtubeDurationMs
    : YOUTUBE_DEFAULT_DURATION_MS

  return Math.max(YOUTUBE_MIN_ADVANCE_MS, safeDurationMs - YOUTUBE_END_BUFFER_MS)
}

function getWrappedSlideIndex(index) {
  return (index + MEDIA_SLIDES.length) % MEDIA_SLIDES.length
}

function loadYouTubeIframeApi() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('YouTube iframe API requires a browser environment.'))
  }

  if (window.YT?.Player) {
    return Promise.resolve(window.YT)
  }

  if (youtubeIframeApiPromise) {
    return youtubeIframeApiPromise
  }

  youtubeIframeApiPromise = new Promise((resolve, reject) => {
    const existingScript = document.querySelector('script[data-youtube-iframe-api="true"]')
    const previousReady = window.onYouTubeIframeAPIReady

    window.onYouTubeIframeAPIReady = () => {
      previousReady?.()

      if (window.YT?.Player) {
        resolve(window.YT)
        return
      }

      reject(new Error('YouTube iframe API loaded without exposing YT.Player.'))
    }

    if (existingScript) return

    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    script.async = true
    script.dataset.youtubeIframeApi = 'true'
    script.onerror = () => reject(new Error('Failed to load the YouTube iframe API.'))
    document.head.appendChild(script)
  })

  return youtubeIframeApiPromise
}

function YouTubeBackground({ videoId, posterSrc, onDurationReady, onEnd }) {
  const containerRef = useRef(null)
  const playerRef = useRef(null)
  const durationProbeRef = useRef(null)
  const callbacksRef = useRef({ onDurationReady, onEnd })
  const [loadFailed, setLoadFailed] = useState(false)

  useEffect(() => {
    callbacksRef.current = { onDurationReady, onEnd }
  }, [onDurationReady, onEnd])

  useEffect(() => {
    let cancelled = false
    setLoadFailed(false)

    const clearDurationProbe = () => {
      if (durationProbeRef.current) {
        window.clearInterval(durationProbeRef.current)
        durationProbeRef.current = null
      }
    }

    const publishDuration = () => {
      const durationSeconds = playerRef.current?.getDuration?.()
      if (!durationSeconds || Number.isNaN(durationSeconds)) return false

      callbacksRef.current.onDurationReady(durationSeconds * 1000)
      clearDurationProbe()
      return true
    }

    const syncIframePresentation = (player) => {
      const iframe = player?.getIframe?.()
      if (!iframe) return

      Object.assign(iframe.style, {
        position: 'absolute',
        left: '50%',
        top: '50%',
        width: 'max(100vw, 177.78vh)',
        height: 'max(56.25vw, 100vh)',
        transform: 'translate(-50%, -50%)',
        border: '0',
        pointerEvents: 'none',
      })
    }

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !containerRef.current) return

        playerRef.current = new YT.Player(containerRef.current, {
          host: YOUTUBE_EMBED_HOST,
          videoId,
          playerVars: {
            autoplay: 1,
            controls: 0,
            loop: 0,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            mute: 1,
            enablejsapi: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              event.target.mute()
              event.target.playVideo()
              syncIframePresentation(event.target)

              if (publishDuration()) return

              durationProbeRef.current = window.setInterval(() => {
                publishDuration()
              }, 400)
            },
            onStateChange: (event) => {
              syncIframePresentation(event.target)

              if (event.data === YT.PlayerState.PLAYING) {
                publishDuration()
              }

              if (event.data === YT.PlayerState.ENDED) {
                callbacksRef.current.onEnd()
              }
            },
          },
        })
      })
      .catch(() => {
        setLoadFailed(true)
        callbacksRef.current.onDurationReady(YOUTUBE_DEFAULT_DURATION_MS)
      })

    return () => {
      cancelled = true
      clearDurationProbe()

      if (playerRef.current?.destroy) {
        playerRef.current.destroy()
        playerRef.current = null
      }
    }
  }, [videoId])

  return (
    <div className="absolute inset-0 overflow-hidden">
      {loadFailed && posterSrc ? (
        <img
          src={posterSrc}
          alt="Vista previa del video destacado"
          className="absolute inset-0 h-full w-full object-cover object-center"
          loading="eager"
          fetchpriority="high"
          decoding="async"
        />
      ) : null}
      <div ref={containerRef} className="absolute inset-0" />
    </div>
  )
}

function MediaSlide({ slide, active, onDurationReady, onEnd }) {
  return (
    <div
      className={`absolute inset-0 transition-opacity duration-1000 ease-out ${
        active ? 'opacity-100' : 'pointer-events-none opacity-0'
      }`}
      aria-hidden={!active}
    >
      {slide.type === 'image' ? (
        <img
          src={slide.src}
          alt={slide.label}
          loading={getSlideKey(slide) === getSlideKey(MEDIA_SLIDES[0]) ? 'eager' : 'lazy'}
          fetchpriority={getSlideKey(slide) === getSlideKey(MEDIA_SLIDES[0]) ? 'high' : 'auto'}
          decoding="async"
          className={`h-full w-full object-cover object-center transition-transform duration-[6500ms] ease-linear ${
            active ? 'scale-100' : 'scale-[1.05]'
          }`}
        />
      ) : null}

      {slide.type === 'youtube' && active ? (
        <YouTubeBackground
          videoId={slide.videoId}
          posterSrc={slide.poster}
          onDurationReady={onDurationReady}
          onEnd={onEnd}
        />
      ) : null}
    </div>
  )
}

function HeroProgress({ progressKey, durationMs }) {
  return (
    <>
      <style>{`
        @keyframes hero-progress-bar {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
      `}</style>
      <div className="absolute bottom-0 left-0 right-0 h-px bg-white/[0.06]">
        <span
          key={progressKey}
          className="block h-full origin-left bg-b-red/60"
          style={{
            animationName: 'hero-progress-bar',
            animationDuration: `${durationMs / 1000}s`,
            animationTimingFunction: 'linear',
            animationFillMode: 'forwards',
          }}
        />
      </div>
    </>
  )
}

export function MediaBackground({ current, onGoTo }) {
  const activeSlide = MEDIA_SLIDES[current]
  const [youtubeDurationMs, setYoutubeDurationMs] = useState(null)
  const handleYoutubeDurationReady = useCallback((durationMs) => {
    setYoutubeDurationMs((previous) => (previous === durationMs ? previous : durationMs))
  }, [])
  const advanceDelayMs = useMemo(
    () => getSlideAdvanceDelay(activeSlide, youtubeDurationMs),
    [activeSlide, youtubeDurationMs],
  )

  useEffect(() => {
    setYoutubeDurationMs(null)
  }, [current])

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      onGoTo(getWrappedSlideIndex(current + 1))
    }, advanceDelayMs)

    return () => window.clearTimeout(timeoutId)
  }, [advanceDelayMs, current, onGoTo])

  return (
    <div className="absolute inset-0">
      {MEDIA_SLIDES.map((slide, index) => (
        <MediaSlide
          key={getSlideKey(slide)}
          slide={slide}
          active={index === current}
          onDurationReady={slide.type === 'youtube' ? handleYoutubeDurationReady : undefined}
          onEnd={() => onGoTo(getWrappedSlideIndex(current + 1))}
        />
      ))}

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-b-black/52 via-b-black/18 to-b-black/62" />
      <div className="pointer-events-none absolute inset-0 bg-b-black/16" />

      <button
        type="button"
        onClick={() => onGoTo(getWrappedSlideIndex(current - 1))}
        className="absolute left-5 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center border border-white/20 bg-black/30 text-white/60 backdrop-blur-sm transition-all duration-200 hover:border-white/40 hover:bg-black/60 hover:text-white"
        aria-label="Anterior"
      >
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
      </button>

      <button
        type="button"
        onClick={() => onGoTo(getWrappedSlideIndex(current + 1))}
        className="absolute right-5 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center border border-white/20 bg-black/30 text-white/60 backdrop-blur-sm transition-all duration-200 hover:border-white/40 hover:bg-black/60 hover:text-white"
        aria-label="Siguiente"
      >
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
      </button>

      <HeroProgress progressKey={`${current}-${Math.round(advanceDelayMs)}`} durationMs={advanceDelayMs} />
    </div>
  )
}

function staggerDelay(index, baseDelay = 180) {
  return { transitionDelay: `${baseDelay + index * 120}ms` }
}

export default function Hero() {
  const [current, setCurrent] = useState(0)
  const [contentReady, setContentReady] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      setContentReady(true)
    })

    return () => window.cancelAnimationFrame(rafId)
  }, [])

  const handleGoTo = useCallback((index) => setCurrent(index), [])
  const currentSlideLabel = useMemo(() => MEDIA_SLIDES[current].label, [current])

  return (
    <section
      className="relative w-full overflow-hidden bg-black"
      style={{ height: 'clamp(560px, 78vh, 860px)' }}
      aria-label={`Hero principal, slide activo: ${currentSlideLabel}`}
    >
      <MediaBackground current={current} onGoTo={handleGoTo} />

      <div className="relative z-10 flex h-full flex-col items-center justify-start px-6 pb-10 pt-28 text-center">
        <div className="mx-auto flex w-full max-w-5xl flex-col items-center">
          <div
            className={`mb-3 flex items-center gap-3 transition-all duration-700 ease-out ${
              contentReady ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0'
            }`}
            style={staggerDelay(0)}
          >
            <span className="block h-px w-7 bg-white/55" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.26em] text-white">
              Dealer autorizado · San Juan, RD
            </span>
            <span className="block h-px w-7 bg-white/55" />
          </div>

          <div
            className={`mt-1 transition-all duration-700 ease-out ${
              contentReady ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0'
            }`}
            style={staggerDelay(1)}
          >
            <h1 className="text-[clamp(30px,3.2vw,52px)] font-semibold leading-[0.98] tracking-[-0.035em] text-white">
              Encuentra tu próximo vehículo
            </h1>
          </div>

          <div
            className={`mt-5 flex flex-wrap items-center justify-center gap-3 transition-all duration-700 ease-out ${
              contentReady ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0'
            }`}
            style={staggerDelay(2)}
          >
            <button
              type="button"
              onClick={() => navigate('/inventario')}
              onMouseEnter={() => { void prefetchRoute('/inventario') }}
              onFocus={() => { void prefetchRoute('/inventario') }}
              className="inline-flex min-w-[190px] items-center justify-center rounded-md bg-[#ff000b] px-6 py-3 text-[14px] font-semibold text-white transition-colors duration-200 hover:bg-[#cb030c]"
            >
              Ver inventario
            </button>

            <button
              type="button"
              onClick={() => navigate('/contacto')}
              onMouseEnter={() => { void prefetchRoute('/contacto') }}
              onFocus={() => { void prefetchRoute('/contacto') }}
              className="inline-flex min-w-[190px] items-center justify-center rounded-md bg-white px-6 py-3 text-[14px] font-semibold text-neutral-900 transition-all duration-200 hover:bg-white/90"
            >
              Hablar con un asesor
            </button>
          </div>
        </div>

        <div
          className={`mt-auto flex items-center gap-2 transition-all duration-700 ease-out ${
            contentReady ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0'
          }`}
          style={staggerDelay(3, 380)}
        >
          {MEDIA_SLIDES.map((slide, index) => (
            <button
              key={slide.type === 'youtube' ? slide.videoId : slide.src}
              type="button"
              onClick={() => handleGoTo(index)}
              aria-label={`Ir al slide ${index + 1}: ${slide.label}`}
              aria-pressed={index === current}
            >
              <span
                className={`block rounded-full transition-all duration-300 ${
                  index === current ? 'h-2 w-[22px] bg-white opacity-100' : 'h-2 w-2 bg-white/40 opacity-70'
                }`}
              />
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
