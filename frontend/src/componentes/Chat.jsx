import { useEffect, useRef, useState } from 'react'
import { USAR_PRUEBAS, preguntar } from '../api/cliente.js'
import { PREGUNTAS_SUGERIDAS, origenDe } from '../utilidades/textos.js'
import { useConversacion } from '../voz/useConversacion.js'
import BarraVoz from './BarraVoz.jsx'
import BotonCopiar from './BotonCopiar.jsx'
import Icono from './Icono.jsx'
import TextoConCitas from './TextoConCitas.jsx'

const MAXIMO_PREGUNTA = 500 // lo que acepta el servidor
const TURNOS_DE_MEMORIA = 4

// `carga` trae las preguntas sugeridas del caso (ruta 10). `alAnotar` avisa que el chat guardó una
// nota porque la persona se lo pidió.
export default function Chat({ id, irA, carga, visible, alAnotar }) {
  const [mensajes, setMensajes] = useState([]) // { pregunta, datos?, error? }
  const [texto, setTexto] = useState('')
  const ultimo = useRef(null)
  const ocupado = mensajes.some((m) => !m.datos && !m.error)
  const sugeridas = carga.datos?.preguntas_sugeridas ?? (carga.error ? PREGUNTAS_SUGERIDAS : [])

  useEffect(() => {
    ultimo.current?.scrollIntoView({ block: 'start' })
  }, [mensajes])

  // Devuelve la respuesta, o null si falló. La usan la caja de texto y la conversación por voz.
  async function enviar(pregunta, { posicion = mensajes.length, senal } = {}) {
    const poner = (mensaje) =>
      setMensajes((previos) => [
        ...previos.slice(0, posicion),
        mensaje,
        ...previos.slice(posicion + 1),
      ])
    const historial = mensajes
      .slice(0, posicion)
      .filter((m) => m.datos)
      .slice(-TURNOS_DE_MEMORIA)
      .map((m) => ({ pregunta: m.pregunta, respuesta: m.datos.respuesta }))
    poner({ pregunta })
    try {
      const datos = await preguntar(id, pregunta, historial, senal)
      poner({ pregunta, datos })
      if (datos.nota_agregada) alAnotar()
      return datos
    } catch (error) {
      poner({ pregunta, error })
      return null
    }
  }
  const voz = useConversacion({
    visible,
    preguntar: (pregunta, senal) => enviar(pregunta, { senal }),
  })

  function alEnviar(evento) {
    evento.preventDefault()
    const pregunta = texto.trim()
    if (!pregunta || ocupado) return
    setTexto('')
    enviar(pregunta)
  }

  return (
    <>
      <div className="desplazable chat" aria-live="polite">
        {mensajes.length === 0 && (
          <div className="chat-vacio">
            <p>Pregunte sobre la audiencia o los documentos. Cada respuesta trae su fuente.</p>
            <ul>
              {sugeridas.map((p) => (
                <li key={p}>
                  <button type="button" onClick={() => enviar(p)}>
                    {p}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {mensajes.map((m, i) => (
          <article key={i} ref={i === mensajes.length - 1 ? ultimo : null}>
            <h3>{m.pregunta}</h3>
            {m.datos && (
              <div className="respuesta">
                <TextoConCitas texto={m.datos.respuesta} citas={m.datos.citas} irA={irA} />
                {m.datos.citas.length > 0 && (
                  <BotonCopiar
                    etiqueta="Copiar la respuesta con sus fuentes"
                    texto={conFuentes(m.datos)}
                  />
                )}
              </div>
            )}
            {m.error && (
              <div className="aviso-error" role="alert">
                <p>{m.error.message}</p>
                <button
                  type="button"
                  className="boton"
                  disabled={ocupado}
                  onClick={() => enviar(m.pregunta, { posicion: i })}
                >
                  Reintentar
                </button>
              </div>
            )}
            {!m.datos && !m.error && <p className="buscando">Buscando en la audiencia...</p>}
          </article>
        ))}
      </div>

      <BarraVoz voz={voz} />
      <form className="caja caja-pregunta" onSubmit={alEnviar} hidden={voz.activa}>
        <input
          type="text"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={MAXIMO_PREGUNTA}
          placeholder="Escriba su pregunta"
          aria-label="Pregunta"
        />
        <button type="submit" className="boton boton-principal" disabled={ocupado}>
          Preguntar
        </button>
        {!USAR_PRUEBAS && (
          <button
            type="button"
            className="boton"
            aria-label="Hablar"
            title="Conversar por voz"
            onClick={voz.iniciar}
          >
            <Icono nombre="voz" /> <span>Hablar</span>
          </button>
        )}
      </form>
    </>
  )
}

const conFuentes = ({ respuesta, citas }) =>
  [respuesta, '', ...citas.map((c) => `[${c.numero}] ${origenDe(c)}: “${c.texto}”`)].join('\n')
