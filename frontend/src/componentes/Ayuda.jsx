import { useRef } from 'react'
import Icono from './Icono.jsx'
import { LeyendaResultados, LeyendaTipos, LeyendaVideo } from './Leyenda.jsx'

// La ayuda se abre encima de la audiencia para no perder el punto del video ni el chat.
export default function Ayuda() {
  const ventana = useRef(null)
  const cerrar = () => ventana.current.close()

  return (
    <>
      <button
        type="button"
        className="enlace"
        title="Cómo leer esta pantalla"
        onClick={() => ventana.current.showModal()}
      >
        <Icono nombre="ayuda" /> Ayuda
      </button>
      <dialog
        ref={ventana}
        className="ayuda"
        aria-labelledby="titulo-ayuda"
        onClick={(e) => e.target === ventana.current && cerrar()}
      >
        <div className="ayuda-cuerpo">
          <header>
            <h2 id="titulo-ayuda">Cómo leer esta pantalla</h2>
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
          <h3>La barra del video</h3>
          <LeyendaVideo />
          <h3>Los tipos de hecho</h3>
          <LeyendaTipos />
          <h3>Las diferencias a revisar</h3>
          <LeyendaResultados />
          <p>
            <a href="#/guia/revisar" target="_blank">
              Abrir la guía completa en otra pestaña
            </a>
          </p>
        </div>
      </dialog>
    </>
  )
}
