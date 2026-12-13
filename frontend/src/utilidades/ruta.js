// Rutas con # para que funcionen en Amplify sin configurar redirecciones.
import { useSyncExternalStore } from 'react'

export const PESTANAS = ['linea', 'diferencias', 'preguntar', 'transcripcion']

const suscribir = (avisar) => {
  window.addEventListener('hashchange', avisar)
  return () => window.removeEventListener('hashchange', avisar)
}

// La pestaña va en la dirección: se conserva al recargar y se puede compartir.
export const rutaAudiencia = (id, pestana = PESTANAS[0]) =>
  `#/audiencias/${encodeURIComponent(id)}/${pestana}`

// Cambia la dirección sin sumar un paso: "atrás" vuelve a la lista, no a la pestaña anterior.
export function reemplazarRuta(ruta) {
  window.history.replaceState(null, '', ruta)
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}

// Devuelve { pantalla, id?, pestana?, seccion? }. Lo que no se reconoce lleva al inicio.
export function useRuta() {
  const hash = useSyncExternalStore(suscribir, () => window.location.hash)
  if (hash === '#/subir') return { pantalla: 'subir' }
  if (hash === '#/audiencias') return { pantalla: 'audiencias' }
  const guia = /^#\/guia(?:\/(\w+))?$/.exec(hash)
  if (guia) return { pantalla: 'guia', seccion: guia[1] }
  const [, id, pestana] = /^#\/audiencias\/([^/]+)(?:\/(\w+))?$/.exec(hash) ?? []
  if (!id) return { pantalla: 'inicio' }
  return {
    pantalla: 'audiencia',
    id: decodeURIComponent(id),
    pestana: PESTANAS.includes(pestana) ? pestana : PESTANAS[0],
  }
}
