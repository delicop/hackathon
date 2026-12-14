import { useEffect, useRef } from 'react'
import { DETALLE_RESULTADOS, RESULTADOS, nombreHablante, origenDe } from '../utilidades/textos.js'
import Carga from './Carga.jsx'
import Icono from './Icono.jsx'
import IrAlMinuto from './IrAlMinuto.jsx'

// `elegida` es el id de la diferencia que se abrió desde la línea de tiempo.
export default function Diferencias({ carga, elegida, hablantes, desfase, visible, irA }) {
  const tarjetaElegida = useRef(null)

  useEffect(() => {
    if (visible) tarjetaElegida.current?.scrollIntoView({ block: 'nearest' })
  }, [elegida, visible])

  if (!carga.datos) return <Carga error={carga.error} reintentar={carga.reintentar} />
  const { diferencias } = carga.datos
  if (diferencias.length === 0) {
    return <p className="aviso">No se encontraron diferencias con los documentos.</p>
  }

  return (
    <ul className="desplazable puntos">
      {diferencias.map((d) => (
        <li key={d.diferencia_id} ref={d.diferencia_id === elegida ? tarjetaElegida : null}>
          <span
            className={`resultado resultado-${d.resultado}`}
            title={DETALLE_RESULTADOS[d.resultado]}
          >
            {RESULTADOS[d.resultado] ?? d.resultado}
          </span>
          <h3>{d.explicacion}</h3>
          <div className="comparacion">
            <div>
              <h4>En la audiencia</h4>
              <p>{d.dicho_en_audiencia}</p>
              <footer>
                <IrAlMinuto segundo={d.inicio_seg} desfase={desfase} irA={irA} />
                {nombreHablante(d.hablante_id, hablantes)}
              </footer>
            </div>
            <div>
              <h4>En el documento</h4>
              <p>{d.dice_el_documento}</p>
              <footer>
                <span>
                  <Icono nombre="documento" /> {origenDe(d)}
                </span>
              </footer>
            </div>
          </div>
        </li>
      ))}
    </ul>
  )
}
