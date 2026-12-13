import { optimize } from 'svgo'

// Tamaño máximo aceptado para un logotipo SVG (antes de optimizar).
export const MAX_SVG_BYTES = 1024 * 1024

// Lista blanca: solo geometría, pintura y texto. Nada que ejecute código,
// incruste HTML o cargue recursos externos.
const ALLOWED_ELEMENTS = new Set([
  'svg', 'g', 'defs', 'symbol', 'use', 'title', 'desc',
  'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'text', 'tspan', 'textPath',
  'linearGradient', 'radialGradient', 'stop', 'pattern',
  'clipPath', 'mask', 'style',
])

const ALLOWED_ATTRIBUTE_PATTERN = /^(xmlns(:xlink)?|xml:space|id|class|style|viewBox|preserveAspectRatio|width|height|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|fx|fy|d|points|pathLength|transform|fill|fill-rule|fill-opacity|clip-rule|clip-path|clipPathUnits|mask|maskUnits|maskContentUnits|stroke|stroke-width|stroke-linecap|stroke-linejoin|stroke-miterlimit|stroke-dasharray|stroke-dashoffset|stroke-opacity|opacity|color|display|visibility|offset|stop-color|stop-opacity|gradientUnits|gradientTransform|spreadMethod|patternUnits|patternContentUnits|patternTransform|href|xlink:href|font-family|font-size|font-weight|font-style|letter-spacing|word-spacing|text-anchor|dominant-baseline|alignment-baseline|baseline-shift|dx|dy|rotate|textLength|lengthAdjust|startOffset|isolation|mix-blend-mode|vector-effect|shape-rendering|paint-order|enable-background|version)$/

const DANGEROUS_VALUE_PATTERN = /(javascript:|vbscript:|data:(?!image\/(png|jpeg|webp);base64,)|expression\s*\(|@import|<\s*script)/i
const EXTERNAL_URL_PATTERN = /url\(\s*['"]?(?!#)[^)]*\)/i

export class SvgValidationError extends Error {
  constructor(message) {
    super(message)
    this.name = 'SvgValidationError'
  }
}

function isSafeValue(name, value) {
  const raw = String(value ?? '')
  if (DANGEROUS_VALUE_PATTERN.test(raw)) return false
  if (EXTERNAL_URL_PATTERN.test(raw)) return false
  if ((name === 'href' || name === 'xlink:href') && !raw.trim().startsWith('#')) return false
  return true
}

const sanitizePlugin = {
  name: 'benzanSanitizeSvg',
  fn: () => ({
    element: {
      enter(node, parentNode) {
        if (!ALLOWED_ELEMENTS.has(node.name)) {
          parentNode.children = parentNode.children.filter((child) => child !== node)
          return
        }

        for (const name of Object.keys(node.attributes)) {
          if (/^on/i.test(name) || !ALLOWED_ATTRIBUTE_PATTERN.test(name) || !isSafeValue(name, node.attributes[name])) {
            delete node.attributes[name]
          }
        }

        if (node.name === 'style') {
          node.children = node.children.filter((child) => {
            if (child.type !== 'text' && child.type !== 'cdata') return false
            return !DANGEROUS_VALUE_PATTERN.test(child.value) && !EXTERNAL_URL_PATTERN.test(child.value)
          })
        }
      },
    },
  }),
}

// Garantiza un viewBox para que el logo escale dentro de cualquier contenedor,
// y elimina width/height fijos.
const responsivePlugin = {
  name: 'benzanResponsiveSvg',
  fn: () => ({
    element: {
      enter(node, parentNode) {
        if (node.name !== 'svg' || parentNode.type !== 'root') return
        const { width, height } = node.attributes
        if (!node.attributes.viewBox) {
          const w = Number.parseFloat(width)
          const h = Number.parseFloat(height)
          if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
            node.attributes.viewBox = `0 0 ${w} ${h}`
          }
        }
        if (node.attributes.viewBox) {
          delete node.attributes.width
          delete node.attributes.height
        }
      },
    },
  }),
}

/**
 * Valida, sanea y optimiza un SVG. Devuelve un Buffer listo para almacenar y
 * servir en <img>. Lanza SvgValidationError si el contenido no es aceptable.
 */
export function sanitizeAndOptimizeSvg(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(String(input ?? ''), 'utf8')

  if (buffer.length === 0) throw new SvgValidationError('El archivo SVG está vacío.')
  if (buffer.length > MAX_SVG_BYTES) throw new SvgValidationError('El SVG supera el tamaño máximo de 1 MB.')

  let source = buffer.toString('utf8').replace(/^\uFEFF/, '')

  // Sin entidades ni DTD internas: evita XXE y expansión exponencial. Un
  // DOCTYPE estándar sin subconjunto interno (habitual en exportaciones de
  // Illustrator/Inkscape) es inofensivo y se descarta.
  if (/<!ENTITY/i.test(source) || /<!DOCTYPE[^>]*\[/i.test(source)) {
    throw new SvgValidationError('El SVG contiene declaraciones DOCTYPE/ENTITY no permitidas.')
  }
  source = source.replace(/<!DOCTYPE[^>[]*>/gi, '')

  if (!/<svg[\s>]/i.test(source)) {
    throw new SvgValidationError('El archivo no es un SVG válido.')
  }

  let result
  try {
    result = optimize(source, {
      multipass: true,
      floatPrecision: 3,
      plugins: [
        'removeScripts',
        sanitizePlugin,
        {
          name: 'preset-default',
          params: {
            overrides: {
              // Los IDs pueden ser referenciados por gradientes/máscaras.
              cleanupIds: { minify: true, remove: true },
            },
          },
        },
        responsivePlugin,
        'removeDimensions',
      ],
    })
  } catch {
    throw new SvgValidationError('No se pudo interpretar el SVG. Verifica que el archivo no esté dañado.')
  }

  const output = String(result?.data ?? '').trim()
  if (!output.startsWith('<svg') || !/viewBox=/.test(output)) {
    throw new SvgValidationError('El SVG no tiene dimensiones válidas (viewBox).')
  }

  // Debe quedar al menos un elemento dibujable.
  if (!/<(path|rect|circle|ellipse|line|polyline|polygon|text|use)[\s>/]/.test(output)) {
    throw new SvgValidationError('El SVG no contiene gráficos visibles.')
  }

  return Buffer.from(output, 'utf8')
}
