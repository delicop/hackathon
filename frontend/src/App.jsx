import { useEffect, useLayoutEffect } from 'react'
import Cabecera from './componentes/Cabecera.jsx'
import Audiencia from './pantallas/Audiencia.jsx'
import Audiencias from './pantallas/Audiencias.jsx'
import Guia from './pantallas/Guia.jsx'
import Inicio from './pantallas/Inicio.jsx'
import Subir from './pantallas/Subir.jsx'
import { useRuta } from './utilidades/ruta.js'
import { AVISO_IA, NOMBRE_APP } from './utilidades/textos.js'

const TITULOS = { audiencias: 'Audiencias', guia: 'Guía de uso', subir: 'Subir audiencia' }

export default function App() {
  const { pantalla, id, ventana, seccion } = useRuta()

  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [pantalla, id, seccion])

  useEffect(() => {
    const titulo = TITULOS[pantalla]
    document.title = titulo ? `${titulo} · ${NOMBRE_APP}` : NOMBRE_APP
  }, [pantalla, id])

  if (pantalla === 'audiencia') return <Audiencia key={id} id={id} ventana={ventana} />

  const enlace = (destino) => ({
    href: `#/${destino === 'inicio' ? '' : destino}`,
    'aria-current': pantalla === destino ? 'page' : undefined,
  })
  return (
    <>
      <Cabecera>
        <nav aria-label="Principal">
          <a {...enlace('inicio')}>Inicio</a>
          <a {...enlace('audiencias')}>Audiencias</a>
          <a {...enlace('guia')}>Guía de uso</a>
        </nav>
      </Cabecera>
      {pantalla === 'inicio' && <Inicio />}
      {pantalla === 'audiencias' && <Audiencias />}
      {pantalla === 'guia' && <Guia seccion={seccion} />}
      {pantalla === 'subir' && <Subir />}
      <footer className="pie">{AVISO_IA}</footer>
    </>
  )
}
