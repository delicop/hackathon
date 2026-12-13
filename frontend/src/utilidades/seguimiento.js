import { useEffect, useRef } from 'react'

const PAUSA_MS = 6000

// Mantiene a la vista el elemento con aria-current de una lista con desplazamiento.
// Si la persona mueve la lista, se queda quieta unos segundos. Solo mueve la lista, no la página.
// `altura` es dónde queda el elemento: 0 arriba, 0.5 en el centro.
// Devuelve las propiedades que se le ponen a la lista.
export function useSeguirActual(clave, visible = true, altura = 0.5) {
  const ref = useRef(null)
  const pausadaHasta = useRef(0)

  useEffect(() => {
    const lista = ref.current
    const actual = lista?.querySelector('[aria-current]')
    if (!visible || !actual || Date.now() < pausadaHasta.current) return
    const caja = lista.getBoundingClientRect()
    const fila = actual.getBoundingClientRect()
    const sobra = caja.height - fila.height
    lista.scrollTo({ top: lista.scrollTop + fila.top - caja.top - sobra * altura })
  }, [clave, visible, altura])

  // En el celular la lista va completa en la página: al abrirla, la que se mueve es la página.
  useEffect(() => {
    const lista = ref.current
    if (!visible || !lista || lista.scrollHeight > lista.clientHeight) return
    lista.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [visible])

  const pausar = () => {
    pausadaHasta.current = Date.now() + PAUSA_MS
  }
  return { ref, onWheel: pausar, onTouchMove: pausar, onPointerDown: pausar, onKeyDown: pausar }
}
