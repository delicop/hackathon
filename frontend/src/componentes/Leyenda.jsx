// Qué significa cada marca de la audiencia. Se explica solo en la guía, que también es la ayuda.
import { DETALLE_RESULTADOS, DETALLE_TIPOS, RESULTADOS, TIPOS } from '../utilidades/textos.js'

export function LeyendaVideo() {
  return (
    <dl className="tabla">
      <div>
        <dt>
          <span className="muestra">
            {Object.keys(TIPOS).map((tipo) => (
              <i key={tipo} className={`regla-hecho tipo-${tipo}`} />
            ))}
          </span>
          Marca
        </dt>
        <dd>Un hecho de la línea de tiempo. Un clic lleva el video a ese momento.</dd>
      </div>
      <div>
        <dt>
          <span className="muestra">
            <i className="regla-diferencia" />
          </span>
          Rombo
        </dt>
        <dd>Hay una diferencia a revisar entre lo dicho y un documento.</dd>
      </div>
      <div>
        <dt>
          <span className="muestra">
            <i className="regla-aguja" />
          </span>
          Aguja
        </dt>
        <dd>El momento en que va el video. Se puede arrastrar.</dd>
      </div>
      <div>
        <dt aria-current>
          <span className="resaltable">Resaltado</span>
        </dt>
        <dd>Lo que se está diciendo en ese momento.</dd>
      </div>
    </dl>
  )
}

export function LeyendaTipos() {
  return (
    <dl className="tabla">
      {Object.entries(TIPOS).map(([tipo, nombre]) => (
        <div key={tipo}>
          <dt className={`tipo tipo-${tipo}`}>
            <i className="senal" /> {nombre}
          </dt>
          <dd>{DETALLE_TIPOS[tipo]}</dd>
        </div>
      ))}
    </dl>
  )
}

export function LeyendaResultados() {
  return (
    <dl className="tabla">
      {Object.entries(RESULTADOS).map(([resultado, nombre]) => (
        <div key={resultado}>
          <dt>
            <span className={`resultado resultado-${resultado}`}>{nombre}</span>
          </dt>
          <dd>{DETALLE_RESULTADOS[resultado]}</dd>
        </div>
      ))}
    </dl>
  )
}
