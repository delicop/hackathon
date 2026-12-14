import { aTexto } from '../utilidades/tiempo.js'

// El minuto del video subido y, si es un recorte, también el del video original.
export default function Minuto({ segundo, desfase = 0 }) {
  return (
    <span className="minuto">
      {aTexto(segundo)}
      {desfase > 0 && (
        <small title="Minuto en el video original"> ({aTexto(segundo + desfase)})</small>
      )}
    </span>
  )
}
