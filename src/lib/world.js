import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './api'

/**
 * Oficina Virtual — datos y composición del personaje (paper-doll).
 *
 * Todas las piezas (cuerpo/cara/cabello/ropa/zapatos) están normalizadas al
 * MISMO lienzo cuadrado (1024×1024) con el muñeco en la misma posición en cada
 * capa. Por eso el compositor solo APILA: dibuja cada capa en el mismo cuadrado
 * y en el mismo lugar. La alineación vive en los PNG, no aquí.
 */

const WORLD = '/world'

export function charSrc(slot, id) {
  return `${WORLD}/characters/${slot}/${id}.png`
}
export function decorSrc(id) {
  return `${WORLD}/decor/${id}.png`
}

export function useManifest() {
  return useQuery({
    queryKey: ['world', 'manifest'],
    queryFn: async () => {
      const res = await fetch(`${WORLD}/manifest.json`)
      if (!res.ok) throw new Error('No se pudo cargar el catálogo de assets')
      return res.json()
    },
    staleTime: Infinity,
    retry: 1,
  })
}

export const AVATAR_KEY = ['world', 'avatar', 'me']
export const APPEARANCES_KEY = ['world', 'appearances']

export function useMyAvatar() {
  return useQuery({
    queryKey: AVATAR_KEY,
    queryFn: async () => {
      const { avatar } = await api.get('/mundo/me')
      return avatar
    },
    staleTime: 60 * 1000,
  })
}

/**
 * Apariencias de todos los usuarios ({ userId: appearance }). Lo usa el
 * componente Avatar para dibujar la CARA como foto de perfil en toda la app.
 * Se carga una vez y se cachea; se invalida al guardar el personaje propio.
 */
export function useAppearances() {
  return useQuery({
    queryKey: APPEARANCES_KEY,
    queryFn: async () => {
      const { appearances } = await api.get('/mundo/appearances')
      return appearances || {}
    },
    staleTime: 5 * 60 * 1000,
  })
}

export function useSaveAvatar() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (appearance) =>
      api.put('/mundo/me', {
        body: appearance.body,
        face: appearance.face ?? null,
        hair: appearance.hair ?? null,
        clothes: appearance.clothes ?? null,
        shoes: appearance.shoes ?? null,
        hair_color: appearance.hairColor ?? null,
        clothes_color: appearance.clothesColor ?? null,
        shoes_color: appearance.shoesColor ?? null,
        name_color: appearance.nameColor ?? null,
      }),
    onSuccess: ({ avatar }) => {
      qc.setQueryData(AVATAR_KEY, avatar)
      // Mi cara cambió: refresca el mapa que usan los avatares de toda la app.
      qc.invalidateQueries({ queryKey: APPEARANCES_KEY })
    },
  })
}

/** Busca una pieza por id dentro de manifest.characters[slot]. */
function piece(manifest, slot, id) {
  if (!id) return null
  return manifest.characters?.[slot]?.find((p) => p.id === id) || null
}

// Orden de apilado, de abajo hacia arriba. La cara va SOBRE el cuerpo (los
// cuerpos ya no traen cara dibujada). El cabello va SOBRE la cara (fleco) pero
// DEBAJO de la ropa, para que el pelo largo caiga por detrás de la ropa.
const STACK = [
  ['body', 1],
  ['face', 2],
  ['hair', 3],
  ['clothes', 4],
  ['shoes', 5],
]

// Slots teñibles → llave de color en el `appearance`. Solo se tiñe si la pieza
// es gris (flag `tintable` del manifest); si no, el color se ignora.
const COLOR_KEY = { hair: 'hairColor', clothes: 'clothesColor', shoes: 'shoesColor' }

/**
 * Calcula las capas (src + estilo absoluto) para componer el personaje dentro
 * de un recuadro SW×SH. Devuelve [] si falta el cuerpo.
 *
 * Como todas las piezas comparten el mismo lienzo cuadrado y el muñeco está en
 * la misma posición en cada una, solo apilamos: el cuadrado se escala para
 * llenar la altura del recuadro y se centra en horizontal; todas las capas
 * comparten left/top/width.
 */
export function layoutCharacter(appearance, manifest, SW, SH) {
  if (!manifest || !appearance) return []
  const bodyId = appearance.body || manifest.characters?.body?.[0]?.id
  if (!bodyId) return []

  const size = SH
  const left = (SW - size) / 2
  const top = 0

  const layers = []
  for (const [slot, z] of STACK) {
    const id = slot === 'body' ? bodyId : appearance[slot]
    if (!id) continue
    const p = slot === 'body' ? null : piece(manifest, slot, id)
    // Ignora una pieza que ya no exista en el catálogo (p. ej. asset borrado).
    if (slot !== 'body' && !p) continue
    const layer = { key: slot, src: charSrc(slot, id), left, top, width: size, z }
    // Tiñe la pieza (gris) al color elegido para su slot (ver lib/tint).
    const color = appearance[COLOR_KEY[slot]]
    if (color && p && p.tintable) layer.color = color
    layers.push(layer)
  }
  return layers
}
