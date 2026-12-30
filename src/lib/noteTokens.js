/**
 * Textos especiales dentro del cuerpo de una nota. Viven en el mismo texto
 * plano (la API y la BD no cambian), con la forma `[[tipo:contenido]]`:
 *
 *   [[enlace:https://ejemplo.com]]  → se abre en una pestaña nueva
 *   [[clave:s3cr3to]]               → oculto, con botones de ver y copiar
 *   [[copiar:texto]]                → visible, con botón de copiar
 *
 * El contenido es de una sola línea y no puede llevar `]]`. Una nota puede
 * tener varios, mezclados con texto normal.
 */
export const NOTE_TOKEN_TYPES = ['enlace', 'clave', 'copiar']

const TOKEN_RE = /\[\[(enlace|clave|copiar):((?:(?!\]\])[^\n])+)\]\]/g

/** Parte el cuerpo en trozos: `{ type: 'text', value }` o `{ type: 'enlace' | 'clave' | 'copiar', value }`. */
export function parseNoteBody(body) {
  const parts = []
  let last = 0
  for (const m of body.matchAll(TOKEN_RE)) {
    const value = m[2].trim()
    if (!value) continue
    if (m.index > last) parts.push({ type: 'text', value: body.slice(last, m.index) })
    parts.push({ type: m[1], value })
    last = m.index + m[0].length
  }
  if (last < body.length) parts.push({ type: 'text', value: body.slice(last) })
  return parts
}

/** Texto para buscar: sin las marcas y sin el contenido de las claves. */
export const searchableBody = (body) =>
  parseNoteBody(body)
    .map((p) => (p.type === 'clave' ? '' : p.value))
    .join('')

/**
 * href seguro para un enlace: solo http(s) y mailto. Sin esquema se asume
 * https ("google.com" → "https://google.com"); cualquier otro esquema
 * (javascript:, data:…) devuelve null y se muestra como texto.
 */
export function safeHref(value) {
  const v = value.trim()
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`
  try {
    const url = new URL(withScheme)
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

/** Copia al portapapeles; en contextos sin la API moderna (http plano) usa el método viejo. */
export async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text)
    return
  }
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  try {
    if (!document.execCommand('copy')) throw new Error('copy failed')
  } finally {
    ta.remove()
  }
}
