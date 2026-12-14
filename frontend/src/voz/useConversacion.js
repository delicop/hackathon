import { useEffect, useState } from 'react'
import { escuchar, hablar } from '../api/cliente.js'
import { crearConversacion } from './conversacion.js'

export const VOCES = { mia: 'Mia', lupe: 'Lupe', andres: 'Andrés' }
const INICIAL = {
  activa: false,
  fase: null,
  silenciada: false,
  videoSonando: false,
  aviso: { texto: '', error: false },
  pendiente: null,
}

function vozGuardada() {
  try {
    const guardada = localStorage.getItem('voz')
    return guardada in VOCES ? guardada : 'mia'
  } catch {
    return 'mia' // el navegador no deja guardar
  }
}

// `preguntar(pregunta, senal)` es la del chat: pinta la pregunta y la respuesta, y devuelve los datos
// (o null). Si la ventana deja de verse o se cierra la página, el micrófono se apaga.
export function useConversacion({ preguntar, visible }) {
  const [estado, setEstado] = useState(INICIAL)
  const [voz, setVoz] = useState(vozGuardada)
  const [conversacion] = useState(() =>
    crearConversacion({
      hablar,
      escuchar,
      obtenerVideo: () => document.querySelector('video'),
      alCambiar: setEstado,
    }),
  )
  useEffect(() => conversacion.actualizar({ voz, preguntar }))
  useEffect(() => {
    if (visible) return conversacion.terminar
  }, [conversacion, visible])
  useEffect(() => {
    window.addEventListener('pagehide', conversacion.terminar)
    return () => window.removeEventListener('pagehide', conversacion.terminar)
  }, [conversacion])

  function elegirVoz(nueva) {
    setVoz(nueva)
    try {
      localStorage.setItem('voz', nueva)
    } catch {
      // Sin guardar: la voz elegida vale hasta cerrar la página.
    }
  }

  return { ...estado, voz, elegirVoz, ...conversacion }
}
