import { inicioDePregunta } from '../utilidades/momentos.js'
import { MOMENTOS, nombreHablante } from '../utilidades/textos.js'
import Carga from './Carga.jsx'
import IrAlMinuto from './IrAlMinuto.jsx'

// Describen lo que pasó, sin interpretar a quien declara. El video empieza en la pregunta.
export default function Momentos({ carga, turnos, hablantes, desfase, irA }) {
  if (!carga.datos) return <Carga error={carga.error} reintentar={carga.reintentar} />
  const { momentos } = carga.datos
  if (momentos.length === 0) return <p className="aviso">No se encontraron momentos a revisar.</p>

  return (
    <ul className="desplazable puntos">
      {momentos.map((m) => (
        <li key={m.momento_id}>
          <span className="resultado resultado-momento">{MOMENTOS[m.tipo] ?? m.tipo}</span>
          <h3>{m.descripcion}</h3>
          <dl className="tabla">
            <div>
              <dt>Pregunta</dt>
              <dd>
                <q>{m.pregunta}</q>
              </dd>
            </div>
            <div>
              <dt>Respuesta</dt>
              <dd>
                <q>{m.respuesta}</q>
              </dd>
            </div>
          </dl>
          <footer>
            <IrAlMinuto
              segundo={m.inicio_seg}
              desfase={desfase}
              irA={() => irA(inicioDePregunta(turnos, m))}
            />
            {nombreHablante(m.hablante_id, hablantes)}
          </footer>
        </li>
      ))}
    </ul>
  )
}
