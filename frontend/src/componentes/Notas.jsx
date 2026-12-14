import { useState } from 'react'
import { borrarNota, crearNota } from '../api/cliente.js'
import { aTexto } from '../utilidades/tiempo.js'
import Carga from './Carga.jsx'
import IrAlMinuto from './IrAlMinuto.jsx'

const MAXIMO_NOTA = 1000 // lo que acepta el servidor

// Lo que escribe quien revisa el caso. Sale en el informe, aparte del análisis.
export default function Notas({ id, carga, desfase, segundo, irA }) {
  const [texto, setTexto] = useState('')
  const [conMinuto, setConMinuto] = useState(true)
  const [porBorrar, setPorBorrar] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState(null)
  const notas = carga.datos?.notas ?? []

  async function intentar(accion, alTerminar) {
    setOcupado(true)
    setError(null)
    try {
      await accion()
      alTerminar()
      carga.refrescar()
    } catch (e) {
      setError(e)
    }
    setOcupado(false)
  }

  function guardar(evento) {
    evento.preventDefault()
    if (!texto.trim() || ocupado) return
    const nota = { texto: texto.trim(), ...(conMinuto && { inicio_seg: segundo }) }
    intentar(
      () => crearNota(id, nota),
      () => setTexto(''),
    )
  }

  const borrar = (notaId) =>
    intentar(
      () => borrarNota(id, notaId),
      () => setPorBorrar(null),
    )

  return (
    <>
      <div className="desplazable">
        {!carga.datos && <Carga error={carga.error} reintentar={carga.reintentar} />}
        {carga.datos && notas.length === 0 && (
          <p className="aviso">
            Todavía no hay notas. Las que escriba salen en el informe, separadas del análisis.
          </p>
        )}
        <ul className="notas">
          {notas.map((n) => (
            <li key={n.nota_id}>
              <p>{n.texto}</p>
              <footer>
                {n.inicio_seg != null && (
                  <IrAlMinuto segundo={n.inicio_seg} desfase={desfase} irA={irA} />
                )}
                {porBorrar === n.nota_id ? (
                  <>
                    <button
                      type="button"
                      className="enlace enlace-alerta"
                      disabled={ocupado}
                      onClick={() => borrar(n.nota_id)}
                    >
                      Sí, borrar
                    </button>
                    <button type="button" className="enlace" onClick={() => setPorBorrar(null)}>
                      Conservar
                    </button>
                  </>
                ) : (
                  <button type="button" className="enlace" onClick={() => setPorBorrar(n.nota_id)}>
                    Borrar
                  </button>
                )}
              </footer>
            </li>
          ))}
        </ul>
      </div>
      <form className="caja caja-nota" onSubmit={guardar}>
        {error && (
          <p className="aviso-error" role="alert">
            {error.message}
          </p>
        )}
        <textarea
          rows={2}
          value={texto}
          maxLength={MAXIMO_NOTA}
          placeholder="Escriba una nota"
          aria-label="Nota"
          onChange={(e) => setTexto(e.target.value)}
        />
        <div>
          <label className="casilla">
            <input
              type="checkbox"
              checked={conMinuto}
              onChange={(e) => setConMinuto(e.target.checked)}
            />
            Guardar con el minuto {aTexto(segundo)}
          </label>
          <button
            type="submit"
            className="boton boton-principal"
            disabled={ocupado || !texto.trim()}
          >
            Guardar nota
          </button>
        </div>
        <p>Quien tenga la dirección de esta audiencia puede leer y borrar las notas.</p>
      </form>
    </>
  )
}
