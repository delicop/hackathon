import { useState } from 'react'
import { coincide } from '../utilidades/busqueda.js'
import { useSeguirActual } from '../utilidades/seguimiento.js'
import { nombreHablante } from '../utilidades/textos.js'
import { indiceActual } from '../utilidades/tiempo.js'
import Buscador from './Buscador.jsx'
import Carga from './Carga.jsx'
import Minuto from './Minuto.jsx'
import Resaltado from './Resaltado.jsx'

// Lo que se va diciendo mientras corre el video. Va dos veces en la pantalla: corta debajo del
// video, y completa con buscador (`buscable`) en su pestaña.
export default function Transcripcion({ carga, hablantes, segundo, irA, buscable, visible }) {
  const { datos, error, reintentar } = carga
  const [busqueda, setBusqueda] = useState('')
  const turnos = datos?.turnos ?? []
  const ultimo = indiceActual(turnos, segundo)
  // Los tiempos son enteros: hasta 1 segundo entre dos turnos no es un silencio.
  const actual = ultimo >= 0 && segundo <= turnos[ultimo].fin_seg + 1 ? ultimo : -1
  const lista = useSeguirActual(actual, visible, buscable ? 0.5 : 0)

  if (!datos) return <Carga error={error} reintentar={reintentar} />
  if (turnos.length === 0) {
    return <p className="aviso">Esta audiencia no tiene transcripción guardada.</p>
  }
  const visibles = turnos
    .map((turno, i) => ({ ...turno, i }))
    .filter((t) => coincide(busqueda, t.texto))
  return (
    <>
      {buscable && (
        <div className="herramientas">
          <Buscador
            valor={busqueda}
            alCambiar={setBusqueda}
            etiqueta="Buscar en la transcripción"
          />
          <span className="cuenta" role="status">
            {busqueda.trim()
              ? `${visibles.length} de ${turnos.length} intervenciones`
              : `${turnos.length} intervenciones`}
          </span>
        </div>
      )}
      {visibles.length === 0 && <p className="aviso">Nadie dijo eso en la transcripción.</p>}
      <ol className="desplazable turnos" {...lista}>
        {visibles.map((t) => {
          const nombre = nombreHablante(t.hablante_id, hablantes)
          return (
            <li key={t.i}>
              <button
                type="button"
                className="turno"
                aria-current={t.i === actual || undefined}
                onClick={() => irA(t.inicio_seg)}
              >
                <Minuto segundo={t.inicio_seg} />
                <span>
                  {nombre && <strong>{nombre}: </strong>}
                  <span className="resaltable">
                    <Resaltado texto={t.texto} busqueda={busqueda} />
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </>
  )
}
