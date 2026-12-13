import { useEffect, useRef } from 'react'
import { DETALLE_RESULTADOS, RESULTADOS, nombreHablante } from '../utilidades/textos.js'
import Carga from './Carga.jsx'
import Icono from './Icono.jsx'
import Minuto from './Minuto.jsx'

// `elegida` es el id de la diferencia que se abrió desde la línea de tiempo o con un clic.
export default function Diferencias(props) {
  const { carga, elegida, setElegida, verHecho, hablantes, desfase, visible, irA } = props
  const tarjetaElegida = useRef(null)

  useEffect(() => {
    if (visible) tarjetaElegida.current?.scrollIntoView({ block: 'nearest' })
  }, [elegida, visible])

  if (!carga.datos) return <Carga error={carga.error} reintentar={carga.reintentar} />
  const { diferencias } = carga.datos
  if (diferencias.length === 0) {
    return <p className="aviso">No se encontraron diferencias en esta audiencia.</p>
  }

  return (
    <ul className="desplazable diferencias">
      {diferencias.map((d) => {
        const esElegida = d.diferencia_id === elegida
        const abrir = () => {
          setElegida(d.diferencia_id)
          irA(d.inicio_seg)
        }
        return (
          <li
            key={d.diferencia_id}
            ref={esElegida ? tarjetaElegida : null}
            className="diferencia"
            aria-current={esElegida || undefined}
          >
            <button type="button" className="diferencia-ir" onClick={abrir}>
              <span className="diferencia-datos">
                <Minuto segundo={d.inicio_seg} desfase={desfase} />
                <span>{nombreHablante(d.hablante_id, hablantes)}</span>
                <span
                  className={`resultado resultado-${d.resultado}`}
                  title={DETALLE_RESULTADOS[d.resultado]}
                >
                  {RESULTADOS[d.resultado] ?? d.resultado}
                </span>
              </span>
              <span className="comparacion">
                <span className="dicho">
                  <strong>
                    <Icono nombre="voz" /> Dicho en la audiencia
                  </strong>
                  {d.dicho_en_audiencia}
                </span>
                <span className="escrito">
                  <strong>
                    <Icono nombre="documento" /> Dice el documento
                  </strong>
                  {d.dice_el_documento}
                  <span className="fuente">
                    {d.documento}
                    {d.pagina != null && `, pág. ${d.pagina}`}
                  </span>
                </span>
              </span>
              <span className="diferencia-pie">{d.explicacion}</span>
            </button>
            <div className="diferencia-acciones">
              <button type="button" className="boton boton-chico" onClick={abrir}>
                <Icono nombre="reproducir" /> Oír en el video
              </button>
              <button
                type="button"
                className="boton boton-chico"
                onClick={() => verHecho(d.inicio_seg)}
              >
                <Icono nombre="linea" /> Ver en la línea de tiempo
              </button>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
