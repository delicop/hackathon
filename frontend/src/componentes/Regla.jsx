import { useRef, useState } from 'react'
import { aTexto } from '../utilidades/tiempo.js'
import Icono from './Icono.jsx'

const ALCANCE_PX = 8 // qué tan cerca de una marca cuenta como señalarla
const PASO_TECLADO_SEG = 5

// La barra del reproductor, con la audiencia completa de un vistazo: una marca por hecho y un
// rombo donde hay una diferencia. Un clic en una marca va al hecho; en lo demás, a ese momento.
export default function Regla({ duracion, hechos, diferencias, segundo, mover, irA }) {
  const [senalado, setSenalado] = useState(null)
  const inicioX = useRef(null) // dónde se presionó; null si no se está arrastrando
  const posicion = (s) => `${Math.min(100, (s / duracion) * 100)}%`
  const difiere = (hecho) => diferencias.some((d) => d.hecho_id === hecho.hecho_id)

  function bajoElPuntero(evento) {
    const caja = evento.currentTarget.getBoundingClientRect()
    const x = Math.min(Math.max(evento.clientX - caja.left, 0), caja.width)
    const distancia = (h) => Math.abs((h.inicio_seg / duracion) * caja.width - x)
    const hecho = hechos.reduce((a, b) => (a && distancia(a) <= distancia(b) ? a : b), null)
    if (hecho && distancia(hecho) <= ALCANCE_PX) return { hecho, segundo: hecho.inicio_seg }
    return { segundo: Math.floor((x / caja.width) * duracion) }
  }

  function alPresionar(evento) {
    evento.currentTarget.setPointerCapture(evento.pointerId)
    inicioX.current = evento.clientX
  }

  function alMover(evento) {
    const punto = bajoElPuntero(evento)
    setSenalado(punto)
    if (inicioX.current !== null && seArrastro(evento)) mover(punto.segundo)
  }

  function alSoltar(evento) {
    if (inicioX.current === null) return
    const punto = bajoElPuntero(evento)
    if (punto.hecho && !seArrastro(evento)) irA(punto.segundo)
    else mover(punto.segundo)
    inicioX.current = null
    if (evento.pointerType !== 'mouse') setSenalado(null)
  }

  const seArrastro = (evento) => Math.abs(evento.clientX - inicioX.current) > 4

  function alTeclear(evento) {
    const destino = {
      ArrowLeft: segundo - PASO_TECLADO_SEG,
      ArrowRight: segundo + PASO_TECLADO_SEG,
      Home: 0,
      End: duracion,
    }[evento.key]
    if (destino === undefined) return
    evento.preventDefault()
    mover(destino)
  }

  return (
    <div
      className="regla"
      role="slider"
      tabIndex={0}
      aria-label="Momento del video"
      aria-valuemin={0}
      aria-valuemax={duracion}
      aria-valuenow={segundo}
      aria-valuetext={aTexto(segundo)}
      onPointerDown={alPresionar}
      onPointerMove={alMover}
      onPointerUp={alSoltar}
      onPointerCancel={() => {
        inicioX.current = null
      }}
      onPointerLeave={() => setSenalado(null)}
      onKeyDown={alTeclear}
    >
      <div className="regla-recorrido" style={{ width: posicion(segundo) }} />
      {hechos.map((h) => (
        <i
          key={h.hecho_id}
          className={`regla-hecho tipo-${h.tipo}`}
          data-senalado={h === senalado?.hecho || undefined}
          style={{ left: posicion(h.inicio_seg) }}
        />
      ))}
      {diferencias.map((d) => (
        <i
          key={d.diferencia_id}
          className="regla-diferencia"
          style={{ left: posicion(d.inicio_seg) }}
        />
      ))}
      <div className="regla-aguja" style={{ left: posicion(segundo) }} />
      {senalado && (
        <div className="regla-globo" style={{ '--x': (senalado.segundo / duracion).toFixed(4) }}>
          <b>{aTexto(senalado.segundo)}</b> {senalado.hecho?.texto}
          {senalado.hecho && difiere(senalado.hecho) && (
            <small>
              <Icono nombre="rombo" /> Tiene una diferencia a revisar
            </small>
          )}
        </div>
      )}
    </div>
  )
}
