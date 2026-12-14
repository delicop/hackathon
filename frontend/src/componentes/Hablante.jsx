import { nombreHablante } from '../utilidades/textos.js'

// El nombre va una vez, donde empieza a hablar otra persona, y no en cada renglón de la lista.
export default function Hablante({ actual, anterior, hablantes, segun }) {
  if (anterior && anterior.hablante_id === actual.hablante_id) return null
  const nombre = nombreHablante(actual.hablante_id, hablantes)
  return (
    <h3 className="hablante">{nombre ? `${segun ? 'Según ' : ''}${nombre}` : 'Sin identificar'}</h3>
  )
}
