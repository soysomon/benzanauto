import { COMPANY, buildEmailUrl, buildMapsUrl, buildPhoneUrl, buildWhatsAppUrl } from '../../shared/company.js'
import SeoMeta from '../components/seo/SeoMeta'
import { buildBreadcrumbStructuredData } from '../lib/seoStructuredData'

const LAST_UPDATED = '3 de julio de 2026'

const SECTIONS = [
  {
    id: 'introduccion',
    title: 'Introducción',
    paragraphs: [
      'Esta política explica cómo Benzan Auto Import recopila, usa, protege y administra la información que compartes cuando navegas por el portal, solicitas una cotización, escribes por WhatsApp o utilizas los formularios de contacto.',
      'Nuestro objetivo es mantener una experiencia clara, útil y segura, usando únicamente los datos necesarios para responder solicitudes comerciales, coordinar servicios y mejorar el funcionamiento del portal.',
    ],
  },
  {
    id: 'datos',
    title: 'Qué datos recopilamos',
    bullets: [
      'Datos de contacto como nombre, correo, teléfono y mensajes enviados desde formularios o WhatsApp.',
      'Información relacionada con solicitudes de vehículos, cotizaciones, financiamiento o citas de servicio.',
      'Datos técnicos básicos de navegación, como páginas visitadas, navegador, dispositivo y métricas agregadas de uso.',
      'Datos administrativos mínimos para operar el dashboard interno, proteger sesiones y auditar acciones autorizadas.',
    ],
  },
  {
    id: 'uso',
    title: 'Cómo usamos la información',
    bullets: [
      'Responder solicitudes comerciales y de servicio.',
      'Preparar cotizaciones, seguimiento de inventario y coordinación de visitas.',
      'Proteger el portal frente a abuso, accesos no autorizados y errores operativos.',
      'Mejorar rendimiento, experiencia de usuario y calidad del contenido mostrado.',
    ],
  },
  {
    id: 'formularios',
    title: 'Formularios, cotizaciones y leads',
    paragraphs: [
      'Cuando completas un formulario, guardamos la información necesaria para que el equipo de Benzan Auto Import pueda responderte, validar disponibilidad, compartir opciones de financiamiento o agendar una atención personalizada.',
      'No utilizamos estos datos para fines ajenos a la relación comercial o de servicio que originó tu solicitud, salvo que exista una obligación legal o un consentimiento adicional.',
    ],
  },
  {
    id: 'cookies',
    title: 'Cookies, analítica y almacenamiento local',
    paragraphs: [
      'El portal puede utilizar cookies técnicas, sessionStorage o localStorage para funciones esenciales como recordar cierres de campañas, mantener preferencias de navegación, optimizar carga de contenido y sostener sesiones administrativas seguras.',
      'También podemos usar analítica o métricas agregadas para entender cómo se usa el portal, siempre con un enfoque proporcional y orientado a mejorar la experiencia.',
    ],
  },
  {
    id: 'terceros',
    title: 'Terceros y proveedores',
    paragraphs: [
      'Determinadas funciones pueden apoyarse en servicios de infraestructura, hosting, almacenamiento de imágenes, correo, mapas, WhatsApp o analítica. Estos proveedores solo deben procesar información necesaria para prestar el servicio contratado.',
      'No vendemos bases de datos personales ni compartimos información con terceros para fines ajenos a la operación legítima del portal.',
    ],
  },
  {
    id: 'seguridad',
    title: 'Seguridad de la información',
    bullets: [
      'Validaciones de entrada y controles de acceso en backend y dashboard administrativo.',
      'Protecciones de sesión, rate limiting, trazabilidad básica y manejo controlado de errores.',
      'Uso de infraestructura segura para base de datos, archivos y despliegue.',
      'Revisión periódica de estabilidad, observabilidad y endurecimiento técnico del portal.',
    ],
  },
  {
    id: 'derechos',
    title: 'Tus derechos',
    paragraphs: [
      'Puedes solicitar acceso, corrección, actualización o eliminación de los datos personales que hayas compartido, siempre que la solicitud sea compatible con nuestras obligaciones legales, operativas o de seguridad.',
      'Si deseas ejercer alguno de estos derechos, puedes contactarnos por correo, teléfono o WhatsApp usando los canales oficiales publicados en esta página.',
    ],
  },
  {
    id: 'contacto',
    title: 'Contacto y solicitudes de privacidad',
    paragraphs: [
      `Responsable: ${COMPANY.name}.`,
      `Ubicación de referencia: ${COMPANY.dealerLocationName} · ${COMPANY.plusCode}.`,
      `Última actualización: ${LAST_UPDATED}.`,
    ],
  },
]

export default function Privacidad() {
  return (
    <>
      <SeoMeta
        title="Política de privacidad"
        description="Conoce cómo Benzan Auto Import recopila, usa, protege y gestiona la información compartida dentro del portal."
        pathname="/privacidad"
        jsonLd={[
          buildBreadcrumbStructuredData([
            { name: 'Inicio', path: '/' },
            { name: 'Política de privacidad', path: '/privacidad' },
          ]),
        ]}
      />

      <section className="border-b border-neutral-200 bg-white pt-[104px]">
        <div className="mx-auto max-w-[1680px] px-6 pb-16 pt-14 sm:px-8 lg:px-12 xl:px-16">
          <div className="flex items-center gap-3">
            <span className="h-px w-8 bg-b-red" />
            <span className="font-body text-[11px] uppercase tracking-[0.28em] text-b-red">Privacidad</span>
          </div>
          <div className="mt-7 grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_320px] lg:items-start lg:gap-16">
            <div>
              <h1 className="max-w-4xl font-heading text-[clamp(42px,5vw,82px)] font-800 leading-[0.92] tracking-tight text-neutral-950">
                Política de privacidad clara, sobria y preparada para producción.
              </h1>
              <p className="mt-6 max-w-3xl font-body text-base leading-[1.95] text-neutral-500 sm:text-lg">
                Te explicamos qué información usamos, por qué la usamos y cómo puedes solicitar cambios, correcciones o eliminación.
                El objetivo es que el portal sea útil, confiable y transparente desde el primer contacto.
              </p>
            </div>

            <div className="rounded-[28px] border border-neutral-200 bg-neutral-50/85 p-6">
              <p className="font-body text-[10px] uppercase tracking-[0.24em] text-neutral-400">Última actualización</p>
              <p className="mt-3 font-heading text-2xl font-700 tracking-tight text-neutral-950">{LAST_UPDATED}</p>
              <div className="mt-6 space-y-3 text-sm text-neutral-600">
                <a href={buildPhoneUrl()} className="block transition-colors hover:text-neutral-950">{COMPANY.phoneDisplay}</a>
                <a href={buildEmailUrl()} className="block break-all transition-colors hover:text-neutral-950">{COMPANY.email}</a>
                <a href={buildMapsUrl()} target="_blank" rel="noopener noreferrer" className="block transition-colors hover:text-neutral-950">
                  {COMPANY.plusCode}
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white py-16 lg:py-20">
        <div className="mx-auto grid max-w-[1680px] gap-12 px-6 sm:px-8 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-16 lg:px-12 xl:px-16">
          <aside className="lg:sticky lg:top-28 lg:self-start">
            <div className="rounded-[28px] border border-neutral-200 bg-white p-6 shadow-[0_16px_40px_rgba(15,23,42,0.04)]">
              <p className="font-body text-[10px] uppercase tracking-[0.24em] text-neutral-400">Contenido</p>
              <nav className="mt-5 space-y-3" aria-label="Secciones de la política de privacidad">
                {SECTIONS.map((section) => (
                  <a
                    key={section.id}
                    href={`#${section.id}`}
                    className="block font-body text-sm text-neutral-500 transition-colors hover:text-neutral-950 focus:outline-none focus-visible:text-neutral-950"
                  >
                    {section.title}
                  </a>
                ))}
              </nav>
            </div>
          </aside>

          <div className="space-y-12">
            {SECTIONS.map((section) => (
              <section key={section.id} id={section.id} className="scroll-mt-28 border-b border-neutral-200 pb-10 last:border-b-0 last:pb-0">
                <h2 className="font-heading text-[clamp(28px,3vw,42px)] font-700 tracking-tight text-neutral-950">
                  {section.title}
                </h2>

                {section.paragraphs?.map((paragraph) => (
                  <p key={paragraph} className="mt-5 max-w-4xl font-body text-base leading-[1.95] text-neutral-600 sm:text-[17px]">
                    {paragraph}
                  </p>
                ))}

                {section.bullets?.length ? (
                  <ul className="mt-6 grid gap-4">
                    {section.bullets.map((item) => (
                      <li key={item} className="flex gap-3">
                        <span className="mt-[11px] h-1.5 w-1.5 flex-shrink-0 rounded-full bg-b-red" />
                        <span className="max-w-4xl font-body text-base leading-[1.95] text-neutral-600 sm:text-[17px]">{item}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}

            <section className="rounded-[30px] border border-neutral-200 bg-neutral-50 px-6 py-7 sm:px-8">
              <p className="font-body text-[10px] uppercase tracking-[0.24em] text-neutral-400">Canales oficiales</p>
              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <a
                  href={buildEmailUrl()}
                  className="inline-flex items-center justify-center rounded-full border border-neutral-200 bg-white px-5 py-3 font-body text-sm font-semibold text-neutral-900 transition-colors hover:border-neutral-900 hover:bg-neutral-100"
                >
                  Escribir por correo
                </a>
                <a
                  href={buildWhatsAppUrl('Hola, necesito ayuda con una solicitud de privacidad en Benzan Auto Import.')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center rounded-full bg-neutral-950 px-5 py-3 font-body text-sm font-semibold text-white transition-colors hover:bg-neutral-800"
                >
                  Solicitar por WhatsApp
                </a>
                <a
                  href={buildMapsUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center rounded-full border border-neutral-200 bg-white px-5 py-3 font-body text-sm font-semibold text-neutral-900 transition-colors hover:border-neutral-900 hover:bg-neutral-100"
                >
                  Ver ubicación del dealer
                </a>
              </div>
            </section>
          </div>
        </div>
      </section>
    </>
  )
}
