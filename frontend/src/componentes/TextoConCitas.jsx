import { useState } from 'react'
import { origenDe } from '../utilidades/textos.js'
import { aTexto } from '../utilidades/tiempo.js'
import Icono from './Icono.jsx'

const ENTRE_FRASES = /(?<=\[\d+\])\s+(?=\p{Lu}|¿)/u

// El texto trae marcas [n]. Cada una se muestra como su fuente (el minuto o la página) y al
// pulsarla se ve lo que respalda la frase; si es del video, además suena.
// `porFrases` separa el texto en una línea por frase.
export default function TextoConCitas({ texto, citas, irA, porFrases }) {
  const [abierta, setAbierta] = useState(null) // { cita, parrafo }
  // "lo dijo [1]." pasa a "lo dijo. [1]": el punto no queda suelto después de la fuente.
  const parrafos = texto
    .replace(/\s*((?:\[\d+\]\s*)+)\./g, '. $1')
    .split(porFrases ? ENTRE_FRASES : /\n+/)

  function abrir(cita, parrafo) {
    const repetida = abierta?.cita === cita && abierta.parrafo === parrafo
    setAbierta(repetida && cita.fuente !== 'video' ? null : { cita, parrafo })
    if (cita.fuente === 'video') irA(cita.inicio_seg)
  }

  return (
    <div className="con-citas">
      {parrafos.map((parrafo, i) => (
        <div key={i}>
          <p>
            {parrafo.split(/(\[\d+\])/).map((trozo, j) => {
              const numero = Number(/^\[(\d+)\]$/.exec(trozo)?.[1])
              const cita = citas.find((c) => c.numero === numero)
              if (!cita) return trozo
              const esVideo = cita.fuente === 'video'
              return (
                <button
                  key={j}
                  type="button"
                  className="marca"
                  title={esVideo ? 'Oír en el video' : 'Ver lo que dice el documento'}
                  aria-expanded={abierta?.cita === cita && abierta.parrafo === i}
                  onClick={() => abrir(cita, i)}
                >
                  <Icono nombre={esVideo ? 'reproducir' : 'documento'} />
                  {esVideo ? aTexto(cita.inicio_seg) : origenDe(cita)}
                </button>
              )
            })}
          </p>
          {abierta?.parrafo === i && (
            <blockquote>
              <q>{abierta.cita.texto}</q>
            </blockquote>
          )}
        </div>
      ))}
    </div>
  )
}
