import { useManifest, useAppearances } from '../lib/world'
import { CharacterSprite } from './CharacterSprite'

const COLORS = ['var(--yellow)', 'var(--lilac)', 'var(--coral)', 'var(--cyan)', 'var(--green)', 'var(--pink)']

// Encuadre de la cabeza dentro del círculo. Medido del lienzo 1024²: el centro
// de la cara (ojos/boca) está en y≈0.284 y el pelo arranca en y=0. ZOOM agranda
// el sprite respecto al círculo; EYE_AT coloca los ojos a esa altura del círculo
// (0 = arriba, 1 = abajo). Si quieres la cara más grande sube ZOOM; para subir
// o bajar el encuadre mueve EYE_AT.
const ZOOM = 1.45
const EYE_AT = 0.47
const FACE_CY = 0.284
// Corrige el centro horizontal: + mueve la cara a la izquierda (fracción del círculo).
const SHIFT_X = 0.05

function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '?'
}

function colorFor(seed = '') {
  let h = 0
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return COLORS[h % COLORS.length]
}

/**
 * Foto de perfil = CARA del personaje de la Oficina Virtual, sobre el color
 * favorito que el usuario eligió (nameColor). La apariencia se busca por id en
 * el mapa compartido (useAppearances). Mientras carga, o si el usuario no tiene
 * personaje aún, se muestran sus iniciales sobre un color estable.
 */
export function Avatar({ user, size = 36 }) {
  const { data: manifest } = useManifest()
  const { data: appearances } = useAppearances()
  const appearance = user?.id ? appearances?.[user.id] : null

  const bg = appearance?.nameColor || colorFor(user?.id || user?.name)
  const ready = manifest && appearance

  // Sprite agrandado y desplazado para que la cabeza llene el círculo.
  const spr = size * ZOOM
  const offLeft = (size - spr) / 2 - size * SHIFT_X
  const offTop = size * (EYE_AT - FACE_CY * ZOOM)

  return (
    <span
      className="avatar"
      style={{ width: size, height: size, fontSize: size * 0.38, background: bg }}
      title={user?.name}
    >
      {ready ? (
        <span className="avatar-face">
          <span style={{ position: 'absolute', left: offLeft, top: offTop, width: spr, height: spr }}>
            <CharacterSprite appearance={appearance} manifest={manifest} width={spr} height={spr} />
          </span>
        </span>
      ) : (
        <span aria-hidden="true">{initials(user?.name)}</span>
      )}
      <span className="sr-only">{user?.name}</span>
    </span>
  )
}
