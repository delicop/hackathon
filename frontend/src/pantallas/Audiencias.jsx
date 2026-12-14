import { useState } from 'react'
import Buscador from '../componentes/Buscador.jsx'
import Carga from '../componentes/Carga.jsx'
import Icono from '../componentes/Icono.jsx'
import { coincide } from '../utilidades/busqueda.js'
import { useAudiencias } from '../utilidades/datos.js'
import { rutaAudiencia } from '../utilidades/ruta.js'
import { ESTADOS } from '../utilidades/textos.js'

const MINIMO_PARA_BUSCAR = 5
const fecha = new Intl.DateTimeFormat('es-CO', { dateStyle: 'long' })

export default function Audiencias() {
  const { datos, error, reintentar } = useAudiencias()
  const [busqueda, setBusqueda] = useState('')
  const audiencias = datos?.audiencias ?? []
  const visibles = audiencias.filter((a) => coincide(busqueda, a.titulo))

  return (
    <main className="pagina pagina-angosta">
      <header className="pagina-titulo">
        <h1>Audiencias</h1>
        <a className="boton boton-principal" href="#/subir">
          <Icono nombre="subir" /> Subir audiencia
        </a>
      </header>
      {audiencias.length >= MINIMO_PARA_BUSCAR && (
        <Buscador valor={busqueda} alCambiar={setBusqueda} etiqueta="Buscar por título" />
      )}
      {!datos && <Carga error={error} reintentar={reintentar} />}
      {datos && audiencias.length === 0 && (
        <p className="aviso">
          Todavía no hay audiencias. Vea en la <a href="#/guia">guía de uso</a> qué necesita para
          subir la primera.
        </p>
      )}
      {audiencias.length > 0 && visibles.length === 0 && (
        <p className="aviso">Ninguna audiencia tiene ese título.</p>
      )}
      <ul className="lista-audiencias">
        {visibles.map(({ audiencia_id: id, titulo, estado, creada_en }) => (
          <li key={id}>
            <a href={rutaAudiencia(id)}>
              <strong>{titulo}</strong>
              {/* Solo se avisa lo que todavía no se puede abrir. */}
              {estado !== 'lista' && (
                <span className={`estado estado-${estado}`}>{ESTADOS[estado] ?? estado}</span>
              )}
              <time dateTime={creada_en}>{fecha.format(new Date(creada_en))}</time>
              <Icono nombre="entrar" />
            </a>
          </li>
        ))}
      </ul>
    </main>
  )
}
