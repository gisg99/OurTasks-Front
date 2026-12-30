import { useCallback, useState } from 'react'

/**
 * Preferencia de la interfaz recordada en este navegador (localStorage), p. ej.
 * la vista elegida en un listado. Sobrevive a recargas y a volver atrás; sin
 * storage (modo privado, bloqueado) dura lo que la pestaña.
 *
 * Solo acepta valores de `allowed`; cualquier otro cae en `fallback`.
 */
export function useStoredChoice(key, allowed, fallback) {
  const [value, setValue] = useState(() => {
    try {
      const saved = localStorage.getItem(key)
      return allowed.includes(saved) ? saved : fallback
    } catch {
      return fallback
    }
  })

  const choose = useCallback(
    (next) => {
      const v = allowed.includes(next) ? next : fallback
      setValue(v)
      try {
        localStorage.setItem(key, v)
      } catch {
        /* sin storage */
      }
    },
    // `allowed` suele ser un literal; lo que importa es su contenido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, fallback, allowed.join('|')],
  )

  return [value, choose]
}
