import { useState } from 'react'
import Buscador from '../componentes/Buscador.jsx'
import Carga from '../componentes/Carga.jsx'
import Icono from '../componentes/Icono.jsx'
import { coincide } from '../utilidades/busqueda.js'
import { useAudiencias } from '../utilidades/datos.js'
import { rutaAudiencia } from '../utilidades/ruta.js'
import { ESTADOS } from '../utilidades/textos.js'

const MINIMO_PARA_FILTRAR = 5
const fecha = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' })
const ICONOS = { lista: 'listo', error: 'alerta' }

const GRUPOS = {
  Todas: () => true,
  Listas: (a) => a.estado === 'lista',
  'En proceso': (a) => a.estado !== 'lista' && a.estado !== 'error',
  'Con error': (a) => a.estado === 'error',
}

export default function Audiencias() {
  const { datos, error, reintentar } = useAudiencias()
  const [busqueda, setBusqueda] = useState('')
  const [grupo, setGrupo] = useState('Todas')
  const audiencias = datos?.audiencias ?? []
  const visibles = audiencias.filter((a) => GRUPOS[grupo](a) && coincide(busqueda, a.titulo))

  return (
    <main className="pagina">
      <header className="pagina-titulo">
        <div>
          <h1>Audiencias</h1>
          <p>Elija una para revisarla, o suba una nueva para analizarla.</p>
        </div>
      </header>

      <section className="hoja" aria-label="Lista de audiencias">
        {audiencias.length >= MINIMO_PARA_FILTRAR && (
          <div className="herramientas">
            <Buscador valor={busqueda} alCambiar={setBusqueda} etiqueta="Buscar por título" />
            <div className="filtros" role="group" aria-label="Filtrar por estado">
              {Object.entries(GRUPOS).map(([nombre, pertenece]) => (
                <button
                  key={nombre}
                  type="button"
                  aria-pressed={grupo === nombre}
                  onClick={() => setGrupo(nombre)}
                >
                  {nombre} <span>{audiencias.filter(pertenece).length}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {!datos && <Carga error={error} reintentar={reintentar} />}
        {datos && audiencias.length === 0 && (
          <p className="aviso">
            Todavía no hay audiencias. <a href="#/subir">Suba la primera</a> o{' '}
            <a href="#/guia">lea la guía de uso</a>.
          </p>
        )}
        {audiencias.length > 0 && visibles.length === 0 && (
          <p className="aviso">Ninguna audiencia coincide con la búsqueda.</p>
        )}
        {visibles.length > 0 && (
          <>
            <div className="fila fila-encabezado" aria-hidden="true">
              <span>Audiencia</span>
              <span>Estado</span>
              <span>Creada</span>
              <span>Abrir en</span>
            </div>
            <ul>
              {visibles.map((a) => (
                <Fila key={a.audiencia_id} audiencia={a} />
              ))}
            </ul>
          </>
        )}
      </section>
    </main>
  )
}

function Fila({ audiencia: { audiencia_id: id, titulo, estado, creada_en } }) {
  return (
    <li className={`fila estado-${estado}`}>
      <a className="fila-titulo" href={rutaAudiencia(id)}>
        {titulo}
      </a>
      <span className="estado">
        <Icono nombre={ICONOS[estado] ?? 'espera'} /> {ESTADOS[estado] ?? estado}
      </span>
      <time dateTime={creada_en}>{fecha.format(new Date(creada_en))}</time>
      <nav aria-label={`Abrir ${titulo}`}>
        {estado === 'lista' ? (
          <>
            <a className="boton boton-chico" href={rutaAudiencia(id, 'linea')}>
              Línea de tiempo
            </a>
            <a className="boton boton-chico" href={rutaAudiencia(id, 'diferencias')}>
              Diferencias
            </a>
            <a className="boton boton-chico" href={rutaAudiencia(id, 'preguntar')}>
              Preguntar
            </a>
          </>
        ) : (
          <a className="boton boton-chico" href={rutaAudiencia(id)}>
            {estado === 'error' ? 'Ver el motivo' : 'Ver el avance'}
          </a>
        )}
      </nav>
    </li>
  )
}
