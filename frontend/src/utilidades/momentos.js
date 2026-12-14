import { soloPalabras } from './busqueda.js'

const SEGUNDOS_ANTES = 8 // si no se encuentra la pregunta en la transcripción
const TOPE_SEG = 60
const PALABRAS_MINIMAS = 6 // la pregunta puede seguir en la intervención siguiente

// `inicio_seg` de un momento es el de la respuesta. Devuelve dónde empieza la pregunta: la
// intervención anterior de otra persona que la contiene.
export function inicioDePregunta(turnos, { inicio_seg, hablante_id, pregunta }) {
  const comienzo = soloPalabras(pregunta).split(' ').slice(0, PALABRAS_MINIMAS).join(' ')
  const turno = turnos.findLast(
    (t) =>
      t.inicio_seg <= inicio_seg &&
      t.inicio_seg >= inicio_seg - TOPE_SEG &&
      t.hablante_id !== hablante_id &&
      soloPalabras(t.texto).includes(comienzo),
  )
  return turno ? turno.inicio_seg : Math.max(0, inicio_seg - SEGUNDOS_ANTES)
}
