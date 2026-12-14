// Rutas con # para que funcionen en Amplify sin configurar redirecciones.
import { useSyncExternalStore } from 'react'

// Las ventanas de una audiencia, en el orden en que se muestran.
export const VENTANAS = [
  'linea',
  'resumen',
  'diferencias',
  'momentos',
  'preguntar',
  'transcripcion',
  'notas',
]

const suscribir = (avisar) => {
  window.addEventListener('hashchange', avisar)
  return () => window.removeEventListener('hashchange', avisar)
}

// La ventana va en la dirección: se conserva al recargar y se puede compartir.
export const rutaAudiencia = (id, ventana = VENTANAS[0]) =>
  `#/audiencias/${encodeURIComponent(id)}/${ventana}`

// Cambia la dirección sin sumar un paso: "atrás" vuelve a la lista, no a la ventana anterior.
export function reemplazarRuta(ruta) {
  window.history.replaceState(null, '', ruta)
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}

// Devuelve { pantalla, id?, ventana?, seccion? }. Lo que no se reconoce lleva al inicio.
export function useRuta() {
  const hash = useSyncExternalStore(suscribir, () => window.location.hash)
  if (hash === '#/subir') return { pantalla: 'subir' }
  if (hash === '#/audiencias') return { pantalla: 'audiencias' }
  const guia = /^#\/guia(?:\/(\w+))?$/.exec(hash)
  if (guia) return { pantalla: 'guia', seccion: guia[1] }
  const [, id, ventana] = /^#\/audiencias\/([^/]+)(?:\/(\w+))?$/.exec(hash) ?? []
  if (!id) return { pantalla: 'inicio' }
  return {
    pantalla: 'audiencia',
    id: decodeURIComponent(id),
    ventana: VENTANAS.includes(ventana) ? ventana : VENTANAS[0],
  }
}
