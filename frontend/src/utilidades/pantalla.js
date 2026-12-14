import { useSyncExternalStore } from 'react'

// Desde este ancho (1200 px) caben tres columnas. Es el mismo valor que usa index.css.
const AMPLIA = window.matchMedia('(min-width: 75rem)')

const suscribir = (avisar) => {
  AMPLIA.addEventListener('change', avisar)
  return () => AMPLIA.removeEventListener('change', avisar)
}

export const usePantallaAmplia = () => useSyncExternalStore(suscribir, () => AMPLIA.matches)
