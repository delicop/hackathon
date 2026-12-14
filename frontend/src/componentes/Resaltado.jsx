import { partir } from '../utilidades/busqueda.js'

// El texto con lo que coincide con la búsqueda marcado.
export default function Resaltado({ texto, busqueda }) {
  return partir(texto, busqueda).map((t, i) =>
    t.hallado ? <mark key={i}>{t.texto}</mark> : t.texto,
  )
}
