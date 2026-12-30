import { useEffect, useRef } from 'react'
import { layoutCharacter } from '../lib/world'
import { colorizePixels } from '../lib/tint'

/**
 * Capa de cabello teñida: dibuja el PNG gris en un canvas y lo coloriza al
 * `color` elegido (ver lib/tint). Si no hay color, se usa <img> normal.
 */
function TintedLayer({ src, color, style }) {
  const ref = useRef(null)
  useEffect(() => {
    let cancelled = false
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const cv = ref.current
      if (cancelled || !cv) return
      cv.width = img.naturalWidth
      cv.height = img.naturalHeight
      const ctx = cv.getContext('2d')
      ctx.clearRect(0, 0, cv.width, cv.height)
      ctx.drawImage(img, 0, 0)
      const data = ctx.getImageData(0, 0, cv.width, cv.height)
      colorizePixels(data.data, color)
      ctx.putImageData(data, 0, 0)
    }
    img.src = src
    return () => {
      cancelled = true
    }
  }, [src, color])
  return <canvas ref={ref} style={style} />
}

/**
 * Dibuja el personaje compuesto (paper-doll) dentro de un lienzo width×height.
 * `appearance` = { body, face, hair, clothes, shoes, hairColor }. `facing` 'left'
 * voltea el monito en horizontal (modo libre, Fase 2).
 */
export function CharacterSprite({ appearance, manifest, width = 200, height = 260, facing = 'right', className = '' }) {
  const layers = layoutCharacter(appearance, manifest, width, height)
  return (
    <div
      className={`char-sprite ${className}`}
      style={{
        position: 'relative',
        width,
        height,
        transform: facing === 'left' ? 'scaleX(-1)' : undefined,
      }}
    >
      {layers.map((l) => {
        const style = {
          position: 'absolute',
          left: `${l.left}px`,
          top: `${l.top}px`,
          width: `${l.width}px`,
          height: 'auto',
          zIndex: l.z,
          pointerEvents: 'none',
          userSelect: 'none',
        }
        if (l.color) {
          return <TintedLayer key={l.key} src={l.src} color={l.color} style={style} />
        }
        return <img key={l.key} src={l.src} alt="" draggable={false} style={style} />
      })}
    </div>
  )
}
