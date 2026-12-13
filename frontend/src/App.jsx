import { useEffect, useLayoutEffect } from 'react'
import { USAR_PRUEBAS } from './api/cliente.js'
import Icono from './componentes/Icono.jsx'
import Audiencia from './pantallas/Audiencia.jsx'
import Audiencias from './pantallas/Audiencias.jsx'
import Guia from './pantallas/Guia.jsx'
import Inicio from './pantallas/Inicio.jsx'
import Subir from './pantallas/Subir.jsx'
import { useRuta } from './utilidades/ruta.js'
import { AVISO_IA, NOMBRE_APP } from './utilidades/textos.js'

const TITULOS = { audiencias: 'Audiencias', guia: 'Guía de uso', subir: 'Subir audiencia' }

export default function App() {
  const { pantalla, id, pestana, seccion } = useRuta()

  // Antes que los efectos de cada pantalla: la guía se mueve después a la sección pedida.
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [pantalla, id])

  useEffect(() => {
    const titulo = TITULOS[pantalla]
    document.title = titulo ? `${titulo} · ${NOMBRE_APP}` : NOMBRE_APP
  }, [pantalla, id])

  const enlace = (destino) => ({
    href: `#/${destino === 'inicio' ? '' : destino}`,
    'aria-current': pantalla === destino ? 'page' : undefined,
  })

  return (
    <>
      <header className="cabecera">
        <a className="logo" href="#/">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 8v8M7.5 10v4M16.5 10v4M21 8v8" />
            <path className="logo-aguja" d="M12 3v18" />
          </svg>
          <span>{NOMBRE_APP}</span>
        </a>
        {USAR_PRUEBAS && <span className="etiqueta-pruebas">Datos de prueba</span>}
        <nav aria-label="Principal">
          <a {...enlace('inicio')}>Inicio</a>
          <a {...enlace('audiencias')}>Audiencias</a>
          <a {...enlace('guia')}>
            Guía<span className="solo-ancho"> de uso</span>
          </a>
          <a {...enlace('subir')} className="boton boton-principal">
            <Icono nombre="subir" />
            <span>
              Subir<span className="solo-ancho"> audiencia</span>
            </span>
          </a>
        </nav>
      </header>
      {pantalla === 'inicio' && <Inicio />}
      {pantalla === 'audiencias' && <Audiencias />}
      {pantalla === 'guia' && <Guia seccion={seccion} />}
      {pantalla === 'subir' && <Subir />}
      {pantalla === 'audiencia' ? (
        <Audiencia key={id} id={id} pestana={pestana} />
      ) : (
        <footer className="pie">
          <p>
            <strong>{NOMBRE_APP}</strong> {AVISO_IA}
          </p>
          <p>Versión de demostración, sin usuarios ni contraseñas.</p>
        </footer>
      )}
    </>
  )
}
