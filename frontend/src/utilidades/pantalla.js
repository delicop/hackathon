import { useSyncExternalStore } from 'react'

// Desde este ancho (1600 px) caben tres columnas sin apretarse. Es el mismo valor que usa index.css.
const AMPLIA = window.matchMedia('(min-width: 100rem)')

const suscribir = (avisar) => {
  AMPLIA.addEventListener('change', avisar)
  return () => AMPLIA.removeEventListener('change', avisar)
}

export const usePantallaAmplia = () => useSyncExternalStore(suscribir, () => AMPLIA.matches)
