/**
 * Colorizado de piezas grises del personaje (por ahora, el cabello).
 *
 * Los PNG de cabello están dibujados en GRIS (líneas + sombreado), para poder
 * teñirlos a cualquier color conservando volumen. No se puede con un "multiply"
 * simple (solo oscurece: no haría un rubio); en vez de eso mapeamos la
 * LUMINANCIA de cada pixel al color objetivo:
 *   - sombras / contorno (L<0.5): de negro → color
 *   - brillos           (L>0.5): de color → blanco
 * `gamma` (<1) aclara el mapeo para que el gris oscuro base no quede apagado.
 */

export function hexToRgb(hex) {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ]
}

/** Coloriza in-place los píxeles RGBA (Uint8ClampedArray de un ImageData). */
export function colorizePixels(data, hex, gamma = 0.72) {
  const t = hexToRgb(hex)
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue
    let L = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255
    L = Math.pow(L, gamma)
    for (let c = 0; c < 3; c++) {
      data[i + c] = L < 0.5 ? t[c] * (L * 2) : t[c] + (255 - t[c]) * ((L - 0.5) * 2)
    }
  }
}
