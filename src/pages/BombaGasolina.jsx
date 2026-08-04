import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { COMPANY, buildMapsEmbedUrl, buildMapsUrl } from '../../shared/company.js'

/* ── Instagram embed loader ── */
function useInstagramEmbed() {
  useEffect(() => {
    if (window.instgrm) { window.instgrm.Embeds.process(); return }
    const s = document.createElement('script')
    s.src = 'https://www.instagram.com/embed.js'
    s.async = true
    s.onload = () => window.instgrm?.Embeds.process()
    document.body.appendChild(s)
  }, [])
}

/* ── Shared components ── */
function SectionLabel({ text }) {
  return <p className="font-body text-xs text-neutral-500 mb-1 tracking-wide">{text}</p>
}

function OutlineBtn({ href, to, children, white }) {
  const cls = `inline-flex items-center justify-center border px-6 py-2.5 font-body text-sm tracking-wide transition-all duration-200 ${
    white
      ? 'border-white text-white hover:bg-white hover:text-black'
      : 'border-neutral-400 text-neutral-800 hover:border-black hover:text-black'
  }`
  if (href) return <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>{children}</a>
  if (to)   return <Link to={to} className={cls}>{children}</Link>
  return <button className={cls}>{children}</button>
}

/* ════════════════════════════════════════════════ */

export default function BombaGasolina() {
  useInstagramEmbed()
  const [activeTab, setActiveTab] = useState(0)

  const tabs = [
    { label: 'Llega',     desc: 'Ubica la estación Texaco Benzan en Google Maps y sigue las indicaciones. Estamos en el corazón de San Juan de la Maguana.' },
    { label: 'Carga',     desc: 'Selecciona tu combustible: Premium, Regular, Gasoil o GLP. Nuestros despachadores están listos para atenderte de inmediato.' },
    { label: 'Descansa',  desc: 'Visita nuestra tienda de conveniencia, toma un café o simplemente espera cómodamente mientras llenamos tu tanque.' },
    { label: 'Continúa',  desc: 'Paga con efectivo o tarjeta y sigue tu camino. Rápido, confiable y al mejor precio de la región.' },
  ]

  return (
    <>
      {/* ════════════════════════════════════════════════
          1. HERO — imagen full-bleed + stats abajo
      ════════════════════════════════════════════════ */}
      <section className="relative w-full overflow-hidden bg-black" style={{ height: '100svh', minHeight: 560 }}>
        {/* Imagen de fondo */}
        <img
          src="/images/texaco-benzan/texaco-benzan-hero.webp"
          alt="Vista aérea de la estación Texaco Benzan en San Juan de la Maguana"
          className="absolute inset-0 h-full w-full object-cover"
          style={{ objectPosition: '50% 58%' }}
          fetchpriority="high"
        />
        {/* Overlay oscuro */}
        <div className="absolute inset-0 bg-black/35" />

        {/* Título accesible — el logo ya comunica la marca visualmente */}
        <h1 className="sr-only">Texaco Benzan</h1>

        {/* Logo — centrado, gran formato */}
        <motion.div
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4, duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-0 flex items-center justify-center px-6 pb-20"
        >
          <img
            src="/images/texaco-benzan/texaco-benzan-logo-blanco.webp"
            alt="Texaco Benzan"
            className="h-auto object-contain"
            style={{ width: 'clamp(260px, 50vw, 820px)' }}
          />
        </motion.div>

        {/* Stats fila — igual a Tesla */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.9, duration: 0.7 }}
          className="absolute bottom-0 left-0 right-0 pb-[72px]"
        >
          <div className="flex justify-center gap-0">
            {[
              { value: '4',      label: 'Tipos de combustible' },
              { value: '24/7',   label: 'Siempre abiertos'     },
              { value: 'RD$',    label: 'Mejores precios'       },
            ].map((s, i) => (
              <div key={i} className="text-center px-10 lg:px-16 border-r border-white/20 last:border-r-0">
                <p className="font-heading font-700 text-white leading-none mb-1" style={{ fontSize: 'clamp(22px,3vw,36px)' }}>{s.value}</p>
                <p className="font-body text-white/70 text-xs tracking-wide">{s.label}</p>
              </div>
            ))}
          </div>
        </motion.div>
      </section>

      {/* ════════════════════════════════════════════════
          2. EDITORIAL — fondo blanco, 2 columnas
      ════════════════════════════════════════════════ */}
      <section className="bg-white py-20 lg:py-24">
        <div className="container-pad">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-24">
            <div>
              <SectionLabel text="Experiencia" />
              <h2 className="font-heading font-800 text-neutral-900 leading-tight tracking-tight" style={{ fontSize: 'clamp(24px,3vw,38px)' }}>
                Combustible que marca la diferencia
              </h2>
            </div>
            <p className="font-body text-neutral-500 text-base leading-relaxed self-end">
              En Texaco Benzan ofrecemos los combustibles de mayor calidad certificada disponibles en la República Dominicana. Cada litro despachado cumple con los estándares globales de la marca Texaco, garantizando el máximo rendimiento y protección para tu motor.
            </p>
          </div>
        </div>
      </section>

      {/* ════════════════════════════════════════════════
          3. FULL-BLEED — Instagram post principal
      ════════════════════════════════════════════════ */}
      <section className="relative w-full bg-black overflow-hidden" style={{ height: 'clamp(400px, 65vh, 720px)' }}>
        <div className="absolute inset-0 flex items-center justify-center">
          {/* Muestra el primer post de Instagram como galería full-bleed */}
          <div className="w-full h-full flex items-center justify-center bg-[#0d0d0d]">
            <blockquote
              className="instagram-media"
              data-instgrm-permalink="https://www.instagram.com/p/DTk3a5Djccn/"
              data-instgrm-version="14"
              style={{ background: 'transparent', border: 'none', margin: 0, maxWidth: '100%', minWidth: 320, width: '100%' }}
            />
          </div>
        </div>
      </section>

      {/* ════════════════════════════════════════════════
          4. TABS — Navega / Conecta / Relájate / Revisa
      ════════════════════════════════════════════════ */}
      <section className="bg-white py-16 border-t border-neutral-100">
        <div className="container-pad">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-0 border-b border-neutral-200 mb-8">
            {tabs.map((t, i) => (
              <button
                key={t.label}
                onClick={() => setActiveTab(i)}
                className={`text-left pb-4 pr-8 font-body text-sm transition-all duration-200 ${
                  activeTab === i
                    ? 'text-neutral-900 border-b-2 border-neutral-900'
                    : 'text-neutral-400 hover:text-neutral-700'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <p className="font-body text-neutral-500 text-sm leading-relaxed max-w-lg">
            {tabs[activeTab].desc}
          </p>
        </div>
      </section>

      {/* ════════════════════════════════════════════════
          5. SPLIT — imagen izq, texto derecha
      ════════════════════════════════════════════════ */}
      <section className="grid grid-cols-1 lg:grid-cols-[3fr_2fr]">
        {/* Imagen izquierda */}
        <div className="relative bg-[#0d0d0d] overflow-hidden" style={{ minHeight: 480 }}>
          <img
            src="/images/texaco-benzan/texaco-benzan-precios.webp"
            alt="Área de despacho de combustible de la estación Texaco Benzan"
            className="absolute inset-0 h-full w-full object-cover"
            style={{ objectPosition: '50% 55%' }}
            loading="lazy"
          />
        </div>

        {/* Texto derecha */}
        <div className="bg-white flex flex-col justify-center px-12 lg:px-16 py-20">
          <SectionLabel text="Precios" />
          <h2 className="font-heading font-800 text-neutral-900 leading-tight tracking-tight mb-6" style={{ fontSize: 'clamp(22px,2.5vw,34px)' }}>
            Siempre al precio justo
          </h2>
          <p className="font-body text-neutral-500 text-sm leading-relaxed">
            Los precios de combustible en Texaco Benzan se actualizan semanalmente según las resoluciones oficiales del MEPYD. Transparencia total en cada despacho, sin cargos ocultos ni sorpresas.
          </p>
        </div>
      </section>

      {/* ════════════════════════════════════════════════
          6. SPLIT — texto izq, imagen oscura derecha
      ════════════════════════════════════════════════ */}
      <section className="grid grid-cols-1 lg:grid-cols-[2fr_3fr]">
        {/* Texto izquierda */}
        <div className="bg-white flex flex-col justify-center px-12 lg:px-16 py-20">
          <SectionLabel text="Ubicación" />
          <h2 className="font-heading font-800 text-neutral-900 leading-tight tracking-tight mb-6" style={{ fontSize: 'clamp(22px,2.5vw,34px)' }}>
            Encuéntranos en San Juan
          </h2>
          <p className="font-body text-neutral-500 text-sm leading-relaxed mb-8">
            Estamos ubicados en {COMPANY.gasStationMapsQuery}. Acceso fácil desde la carretera principal, con amplio espacio para vehículos de pasajeros y carga.
          </p>
          <OutlineBtn href={buildMapsUrl(COMPANY.gasStationMapsQuery)}>
            Cómo llegar
          </OutlineBtn>
        </div>

        {/* Imagen derecha — mapa oscuro */}
        <div className="relative overflow-hidden bg-[#0d0d0d]" style={{ minHeight: 460 }}>
          <iframe
            title="Mapa Texaco Benzan"
            src={buildMapsEmbedUrl(COMPANY.gasStationMapsQuery)}
            className="w-full h-full border-0 grayscale opacity-70"
            style={{ minHeight: 460 }}
            allowFullScreen
            loading="lazy"
          />
          <div className="absolute inset-0 pointer-events-none bg-gradient-to-r from-white/5 to-transparent" />
        </div>
      </section>

      {/* ════════════════════════════════════════════════
          7. PANORÁMICA — full-bleed Instagram post 3
      ════════════════════════════════════════════════ */}
      <section className="relative w-full bg-[#0d0d0d] overflow-hidden" style={{ height: 'clamp(320px, 50vh, 600px)' }}>
        <div className="absolute inset-0 flex items-center justify-center">
          <blockquote
            className="instagram-media w-full"
            data-instgrm-permalink="https://www.instagram.com/p/DPfLUtACNQj/"
            data-instgrm-version="14"
            style={{ background: 'transparent', border: 'none', margin: 0, minWidth: '100%', width: '100%' }}
          />
        </div>
      </section>

      {/* ════════════════════════════════════════════════
          9. CLOSING — collage de fotos + CTA centro
      ════════════════════════════════════════════════ */}
      <section className="relative w-full bg-black overflow-hidden flex flex-col" style={{ minHeight: 'clamp(520px, 80vh, 900px)' }}>
        {/* Collage de fondo */}
        <div className="absolute inset-0 grid grid-cols-3 grid-rows-2 gap-0.5">
          {[
            { src: '/images/texaco-benzan/texaco-benzan-hero.webp', alt: 'Vista aérea de la estación Texaco Benzan' },
            { src: '/images/texaco-benzan/texaco-benzan-servicio2.webp', alt: 'Técnico Texaco Benzan revisando el motor de un vehículo' },
            { src: '/images/texaco-benzan/texaco-benzan-precios.webp', alt: 'Área de despacho de combustible de Texaco Benzan' },
            { src: '/images/texaco-benzan/texaco-benzan-servicio1.webp', alt: 'Técnico Texaco Benzan realizando servicio técnico' },
            { src: '/images/texaco-benzan/texaco-benzan-surtidor.webp', alt: 'Surtidor de combustible Texaco con servicio completo' },
            { src: '/images/texaco-benzan/texaco-benzan-card.webp', alt: 'Estación Texaco Benzan vista aérea' },
          ].map((img) => (
            <div key={img.src} className="relative overflow-hidden">
              <img
                src={img.src}
                alt={img.alt}
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover"
                style={{ objectPosition: '50% 40%' }}
              />
            </div>
          ))}
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-black/20" />

        {/* CTA centrado abajo — igual a Tesla */}
        <div className="relative z-10 flex-1 flex flex-col items-center justify-end pb-24 lg:pb-32 text-center px-6">
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="font-heading font-800 text-white mb-8 leading-none tracking-tight"
            style={{ fontSize: 'clamp(28px,4vw,52px)' }}
          >
            Visítanos en San Juan de la Maguana
          </motion.h2>
          <OutlineBtn
            href={buildMapsUrl(COMPANY.gasStationMapsQuery)}
            white
          >
            Cómo llegar
          </OutlineBtn>
        </div>
      </section>
    </>
  )
}
