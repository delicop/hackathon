import { useEffect, useState } from 'react'
import Icono from './Icono.jsx'

const AVISO_MS = 2000

export default function BotonCopiar({ texto, etiqueta }) {
  const [resultado, setResultado] = useState(null) // 'listo' | 'alerta'

  useEffect(() => {
    if (!resultado) return
    const reloj = setTimeout(() => setResultado(null), AVISO_MS)
    return () => clearTimeout(reloj)
  }, [resultado])

  const aviso = { listo: 'Copiado', alerta: 'No se pudo copiar' }[resultado] ?? etiqueta
  return (
    <button
      type="button"
      className="boton-icono"
      aria-label={aviso}
      title={aviso}
      data-resultado={resultado ?? undefined}
      onClick={() =>
        navigator.clipboard.writeText(texto).then(
          () => setResultado('listo'),
          () => setResultado('alerta'),
        )
      }
    >
      <Icono nombre={resultado ?? 'copiar'} />
    </button>
  )
}
