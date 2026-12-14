import { useRef, useState } from 'react'
import { pedirInforme } from '../api/cliente.js'
import Icono from './Icono.jsx'

const MAXIMO_FIRMA = 100 // lo que acepta el servidor

// El botón de la cabecera y la ventana donde se firma y se descarga el informe en Word.
export default function Informe({ id }) {
  const ventana = useRef(null)
  const [firma, setFirma] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState(null)
  const cerrar = () => ventana.current.close()

  async function descargar(evento) {
    evento.preventDefault()
    setOcupado(true)
    setError(null)
    try {
      const { url, nombre } = await pedirInforme(id, firma.trim())
      // Un enlace y no window.open: después de esperar, el navegador lo bloquearía.
      Object.assign(document.createElement('a'), { href: url, download: nombre }).click()
      cerrar()
    } catch (e) {
      setError(e)
    }
    setOcupado(false)
  }

  return (
    <>
      <button
        type="button"
        className="boton"
        aria-label="Informe"
        title="Descargar el informe en Word"
        onClick={() => ventana.current.showModal()}
      >
        <Icono nombre="descargar" /> <span>Informe</span>
      </button>
      <dialog
        ref={ventana}
        className="ventana"
        aria-labelledby="titulo-informe"
        onClick={(e) => e.target === ventana.current && cerrar()}
      >
        <form onSubmit={descargar}>
          <header>
            <h2 id="titulo-informe">Informe en Word</h2>
            <button
              type="button"
              className="boton-icono"
              aria-label="Cerrar"
              title="Cerrar"
              onClick={cerrar}
            >
              <Icono nombre="quitar" />
            </button>
          </header>
          <p>Reúne el resumen, los hechos, las diferencias, los momentos y, aparte, sus notas.</p>
          <div className="campo">
            <label htmlFor="firma">Preparado por (opcional)</label>
            <input
              id="firma"
              type="text"
              value={firma}
              maxLength={MAXIMO_FIRMA}
              autoComplete="name"
              onChange={(e) => setFirma(e.target.value)}
            />
          </div>
          {error && (
            <p className="aviso-error" role="alert">
              {error.message}
            </p>
          )}
          <button type="submit" className="boton boton-principal boton-grande" disabled={ocupado}>
            {ocupado ? 'Preparando el informe...' : 'Descargar'}
          </button>
        </form>
      </dialog>
    </>
  )
}
