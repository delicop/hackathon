import { VOCES } from '../voz/useConversacion.js'
import Icono from './Icono.jsx'

const FASES = {
  escuchando: 'Escuchando. Haga su pregunta.',
  voz: 'Le escucho...',
  pensando: 'Buscando en la audiencia...',
  hablando: 'Respondiendo...',
}

// Reemplaza la caja de texto mientras dura la conversación por voz.
export default function BarraVoz({ voz }) {
  const { activa, fase, silenciada, videoSonando, aviso, pendiente } = voz
  let estado = FASES[fase]
  if (videoSonando) estado = 'Pause el video para hablar.'
  if (silenciada) estado = 'Micrófono silenciado.'

  if (!activa && !aviso.texto) return null
  return (
    <div className="caja caja-voz">
      {aviso.texto && (
        <p className={aviso.error ? 'aviso-error' : undefined} role="status">
          {aviso.texto}
        </p>
      )}
      {pendiente && (
        <p>
          Quedó a medias: {pendiente.pregunta}{' '}
          <button type="button" className="enlace" disabled={!pendiente.lista} onClick={voz.seguir}>
            Seguir
          </button>{' '}
          <button type="button" className="enlace" onClick={voz.descartar}>
            Descartar
          </button>
        </p>
      )}
      {activa && (
        <div>
          <strong
            className={`fase fase-${silenciada || videoSonando ? 'quieta' : fase}`}
            role="status"
          >
            <Icono nombre="voz" /> {estado}
          </strong>
          <label>
            Voz{' '}
            <select value={voz.voz} onChange={(e) => voz.elegirVoz(e.target.value)}>
              {Object.entries(VOCES).map(([clave, nombre]) => (
                <option key={clave} value={clave}>
                  {nombre}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="boton"
            onClick={silenciada ? voz.activar : voz.silenciar}
          >
            {silenciada ? 'Activar' : 'Silenciar'}
          </button>
          <button type="button" className="boton" onClick={voz.terminar}>
            Terminar
          </button>
        </div>
      )}
    </div>
  )
}
