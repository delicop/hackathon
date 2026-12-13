import { useEffect, useRef, useState } from 'react'
import { preguntar } from '../api/cliente.js'
import { PREGUNTAS_SUGERIDAS } from '../utilidades/textos.js'
import { aTexto } from '../utilidades/tiempo.js'
import BotonCopiar from './BotonCopiar.jsx'
import Icono from './Icono.jsx'
import Minuto from './Minuto.jsx'

const MAXIMO_PREGUNTA = 500 // lo que acepta el servidor

// `carga` trae el área del caso y las preguntas sugeridas (ruta 10).
export default function Chat({ id, desfase, irA, carga }) {
  const [mensajes, setMensajes] = useState([]) // { pregunta, datos?, error? }
  const [texto, setTexto] = useState('')
  const ultimo = useRef(null)
  const ocupado = mensajes.some((m) => !m.datos && !m.error)
  const sugeridas = carga.datos?.preguntas_sugeridas ?? (carga.error ? PREGUNTAS_SUGERIDAS : [])

  useEffect(() => {
    ultimo.current?.scrollIntoView({ block: 'start' })
  }, [mensajes])

  async function enviar(pregunta, posicion = mensajes.length) {
    const poner = (mensaje) =>
      setMensajes((previos) => [
        ...previos.slice(0, posicion),
        mensaje,
        ...previos.slice(posicion + 1),
      ])
    poner({ pregunta })
    try {
      poner({ pregunta, datos: await preguntar(id, pregunta) })
    } catch (error) {
      poner({ pregunta, error })
    }
  }

  function alEnviar(evento) {
    evento.preventDefault()
    const pregunta = texto.trim()
    if (!pregunta || ocupado) return
    setTexto('')
    enviar(pregunta)
  }

  const botonesSugeridas = (
    <ul className="sugeridas">
      {sugeridas.map((p) => (
        <li key={p}>
          <button type="button" title={p} disabled={ocupado} onClick={() => enviar(p)}>
            {p}
          </button>
        </li>
      ))}
    </ul>
  )

  return (
    <div className="chat">
      <div className="desplazable chat-mensajes" aria-live="polite">
        {mensajes.length === 0 && (
          <div className="chat-vacio">
            <h2>Pregunte sobre la audiencia o los documentos</h2>
            <p>
              Cada respuesta trae el minuto o la página de donde sale. El sistema no da veredictos ni
              consejos legales.
            </p>
            {sugeridas.length > 0 && <h3>Preguntas sugeridas</h3>}
            {botonesSugeridas}
          </div>
        )}
        {mensajes.map((m, i) => (
          <article key={i} className="mensaje" ref={i === mensajes.length - 1 ? ultimo : null}>
            <p className="pregunta">{m.pregunta}</p>
            {m.datos && <Respuesta datos={m.datos} desfase={desfase} irA={irA} />}
            {m.error && (
              <div className="aviso-error" role="alert">
                <p>{m.error.message}</p>
                <button
                  type="button"
                  className="boton"
                  disabled={ocupado}
                  onClick={() => enviar(m.pregunta, i)}
                >
                  Reintentar
                </button>
              </div>
            )}
            {!m.datos && !m.error && <p className="buscando">Buscando en la audiencia...</p>}
          </article>
        ))}
      </div>

      {mensajes.length > 0 && botonesSugeridas}
      <form className="chat-caja" onSubmit={alEnviar}>
        <input
          type="text"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={MAXIMO_PREGUNTA}
          placeholder="Escriba su pregunta"
          aria-label="Pregunta"
        />
        <button type="submit" className="boton boton-principal" disabled={ocupado}>
          Preguntar <Icono nombre="enviar" />
        </button>
      </form>
    </div>
  )
}

function Respuesta({ datos: { respuesta, citas }, desfase, irA }) {
  const [abierta, setAbierta] = useState(null)
  const fragmento = useRef(null)

  useEffect(() => {
    fragmento.current?.scrollIntoView({ block: 'nearest' })
  }, [abierta])

  function abrir(cita) {
    setAbierta(cita)
    if (cita.fuente === 'video') irA(cita.inicio_seg)
  }

  return (
    <div className="respuesta">
      <p>
        {respuesta.split(/(\[\d+\])/).map((trozo, i) => {
          const numero = Number(/^\[(\d+)\]$/.exec(trozo)?.[1])
          const cita = citas.find((c) => c.numero === numero)
          if (!cita) return trozo
          return (
            <button
              key={i}
              type="button"
              className="marca"
              title={origen(cita)}
              onClick={() => abrir(cita)}
            >
              {trozo}
            </button>
          )
        })}
      </p>
      {citas.length > 0 && (
        <>
          <ul className="citas">
            {citas.map((c) => (
              <li key={c.numero}>
                <button type="button" aria-pressed={c === abierta} onClick={() => abrir(c)}>
                  <Icono nombre={c.fuente === 'video' ? 'video' : 'documento'} />[{c.numero}]{' '}
                  {origen(c)}
                </button>
              </li>
            ))}
          </ul>
          <BotonCopiar etiqueta="Copiar la respuesta con sus fuentes" texto={conFuentes()} />
        </>
      )}
      {abierta && (
        <blockquote className="fragmento" ref={fragmento}>
          <q>{abierta.texto}</q>
          <footer>
            {abierta.fuente === 'video' ? (
              <>
                Video, <Minuto segundo={abierta.inicio_seg} desfase={desfase} />
              </>
            ) : (
              origen(abierta)
            )}
          </footer>
        </blockquote>
      )}
    </div>
  )

  function conFuentes() {
    return [respuesta, '', ...citas.map((c) => `[${c.numero}] ${origen(c)}: “${c.texto}”`)].join('\n')
  }
}

function origen(cita) {
  if (cita.fuente === 'video') return `Video, ${aTexto(cita.inicio_seg)}`
  return cita.pagina == null ? cita.documento : `${cita.documento}, pág. ${cita.pagina}`
}
