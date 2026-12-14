import { useState } from 'react'
import { coincide } from '../utilidades/busqueda.js'
import { useSeguirActual } from '../utilidades/seguimiento.js'
import { indiceActual } from '../utilidades/tiempo.js'
import Buscador from './Buscador.jsx'
import Carga from './Carga.jsx'
import Hablante from './Hablante.jsx'
import Minuto from './Minuto.jsx'
import Resaltado from './Resaltado.jsx'

// Todo lo que se dijo. Sigue al video y marca la intervención que está sonando.
export default function Transcripcion({ carga, hablantes, segundo, irA, visible }) {
  const { datos, error, reintentar } = carga
  const [busqueda, setBusqueda] = useState('')
  const turnos = datos?.turnos ?? []
  const ultimo = indiceActual(turnos, segundo)
  // Los tiempos son enteros: hasta 1 segundo entre dos turnos no es un silencio.
  const actual = ultimo >= 0 && segundo <= turnos[ultimo].fin_seg + 1 ? ultimo : -1
  const lista = useSeguirActual(actual, visible)

  if (!datos) return <Carga error={error} reintentar={reintentar} />
  if (turnos.length === 0) {
    return <p className="aviso">Esta audiencia no tiene transcripción guardada.</p>
  }
  const visibles = turnos
    .map((turno, i) => ({ ...turno, i }))
    .filter((t) => coincide(busqueda, t.texto))
  return (
    <>
      <div className="herramientas">
        <Buscador valor={busqueda} alCambiar={setBusqueda} etiqueta="Buscar en la transcripción" />
        {busqueda.trim() && (
          <span className="cuenta" role="status">
            {visibles.length} de {turnos.length} intervenciones
          </span>
        )}
      </div>
      {visibles.length === 0 && <p className="aviso">Nadie dijo eso en la transcripción.</p>}
      <ol className="desplazable turnos" {...lista}>
        {visibles.map((t, n) => (
          <li key={t.i}>
            <Hablante actual={t} anterior={visibles[n - 1]} hablantes={hablantes} />
            <button
              type="button"
              className="turno"
              aria-current={t.i === actual || undefined}
              onClick={() => irA(t.inicio_seg)}
            >
              <Minuto segundo={t.inicio_seg} />
              <span>
                <Resaltado texto={t.texto} busqueda={busqueda} />
              </span>
            </button>
          </li>
        ))}
      </ol>
    </>
  )
}
