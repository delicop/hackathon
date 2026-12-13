import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  obtenerDiferencias,
  obtenerEnfoque,
  obtenerHechos,
  obtenerTurnos,
} from '../api/cliente.js'
import Ayuda from '../componentes/Ayuda.jsx'
import Carga from '../componentes/Carga.jsx'
import Chat from '../componentes/Chat.jsx'
import Diferencias from '../componentes/Diferencias.jsx'
import Etapas from '../componentes/Etapas.jsx'
import Icono from '../componentes/Icono.jsx'
import LineaDeTiempo from '../componentes/LineaDeTiempo.jsx'
import Reproductor from '../componentes/Reproductor.jsx'
import Transcripcion from '../componentes/Transcripcion.jsx'
import { coincide } from '../utilidades/busqueda.js'
import { useAudiencia, useCarga } from '../utilidades/datos.js'
import { PESTANAS, reemplazarRuta, rutaAudiencia } from '../utilidades/ruta.js'
import { AVISO_IA, ESTADOS, NOMBRE_APP, PASOS } from '../utilidades/textos.js'

export default function Audiencia({ id, pestana }) {
  const { audiencia, error, renovar } = useAudiencia(id)
  const titulo = audiencia?.titulo

  useEffect(() => {
    if (titulo) document.title = `${titulo} · ${NOMBRE_APP}`
  }, [titulo])

  if (audiencia?.estado === 'lista') {
    return <Lista audiencia={audiencia} renovar={renovar} pestana={pestana} />
  }
  return (
    <main className="proceso">
      <Volver />
      {audiencia ? <Proceso audiencia={audiencia} /> : <Carga error={error} />}
      {audiencia && error && (
        <p className="aviso-error" role="alert">
          {error.message} Se volverá a intentar en unos segundos.
        </p>
      )}
      {(error || audiencia?.estado === 'error') && (
        <div className="botones">
          <a className="boton" href="#/audiencias">
            Ver las audiencias
          </a>
          <a className="boton boton-principal" href="#/subir">
            <Icono nombre="subir" /> Subir otra vez
          </a>
        </div>
      )}
    </main>
  )
}

function Volver() {
  return (
    <a className="volver" href="#/audiencias">
      <Icono nombre="volver" /> Audiencias
    </a>
  )
}

function Proceso({ audiencia: { titulo, estado, mensaje_error } }) {
  return (
    <>
      <h1>{titulo}</h1>
      {estado === 'error' && (
        <div className="hoja aviso-error" role="alert">
          <strong>{ESTADOS.error}</strong>
          {mensaje_error && <p>{mensaje_error}</p>}
        </div>
      )}
      {estado === 'creada' && (
        <p>
          Los archivos de esta audiencia no terminaron de subir. Si cerró la página durante la
          subida, <a href="#/subir">súbala de nuevo</a>.
        </p>
      )}
      {PASOS.includes(estado) && (
        <>
          <Etapas actual={2} />
          <div className="hoja">
            <ol className="pasos">
              {PASOS.map((p, i) => (
                <li
                  key={p}
                  className={i < PASOS.indexOf(estado) ? 'terminado' : undefined}
                  aria-current={p === estado ? 'step' : undefined}
                >
                  {ESTADOS[p]}
                </li>
              ))}
            </ol>
            <p role="status">
              Puede tardar varios minutos. Esta página se actualiza sola, y la audiencia también
              queda en la lista de inicio.
            </p>
          </div>
        </>
      )}
    </>
  )
}

const SIN_FILTRO = { tipo: null, busqueda: '' }

function Lista({ audiencia, renovar, pestana }) {
  const { audiencia_id: id, titulo, hablantes, documentos, totales } = audiencia
  const reproductor = useRef(null)
  const analisis = useRef(null)
  const [segundo, setSegundo] = useState(0)
  const [filtro, setFiltro] = useState(SIN_FILTRO)
  const [elegida, setElegida] = useState(null)
  const cargaHechos = useCarga(obtenerHechos, id)
  const cargaDiferencias = useCarga(obtenerDiferencias, id)
  const cargaTurnos = useCarga(obtenerTurnos, id)
  const cargaEnfoque = useCarga(obtenerEnfoque, id)
  const area = cargaEnfoque.datos?.area_nombre

  // En el celular se puede cambiar de pestaña desde la mitad de una lista: la nueva se ve desde el
  // comienzo, y después cada una busca lo que esté sonando.
  useLayoutEffect(() => {
    if (analisis.current.getBoundingClientRect().top < 0) analisis.current.scrollIntoView()
  }, [pestana])

  const diferencias = cargaDiferencias.datos?.diferencias ?? []
  // Los mismos hechos se ven en la lista y en la regla, y los recorren los botones del video.
  const hechos = (cargaHechos.datos?.hechos ?? []).filter(
    (h) => (!filtro.tipo || h.tipo === filtro.tipo) && coincide(filtro.busqueda, h.texto, h.cita),
  )

  const irA = (segundos) => reproductor.current.irA(segundos)
  const abrirPestana = (clave) => reemplazarRuta(rutaAudiencia(id, clave))
  const comunes = { id, titulo, hablantes, desfase: audiencia.desfase_seg ?? 0, segundo, irA }

  const pestanas = {
    linea: {
      nombre: 'Línea de tiempo',
      icono: 'linea',
      total: totales?.hechos,
      contenido: (
        <LineaDeTiempo
          {...comunes}
          {...{ hechos, filtro, setFiltro, diferencias }}
          carga={cargaHechos}
          visible={pestana === 'linea'}
          verDiferencia={(diferenciaId) => {
            setElegida(diferenciaId)
            abrirPestana('diferencias')
          }}
        />
      ),
    },
    diferencias: {
      nombre: (
        <span>
          Diferencias<span className="solo-ancho"> a revisar</span>
        </span>
      ),
      icono: 'rombo',
      total: totales?.diferencias,
      contenido: (
        <Diferencias
          {...comunes}
          {...{ elegida, setElegida }}
          carga={cargaDiferencias}
          visible={pestana === 'diferencias'}
          verHecho={(segundos) => {
            setFiltro(SIN_FILTRO)
            abrirPestana('linea')
            irA(segundos)
          }}
        />
      ),
    },
    preguntar: { nombre: 'Preguntar', icono: 'chat', contenido: <Chat {...comunes} carga={cargaEnfoque} /> },
    transcripcion: {
      nombre: 'Transcripción',
      icono: 'texto',
      contenido: (
        <Transcripcion
          {...comunes}
          carga={cargaTurnos}
          visible={pestana === 'transcripcion'}
          buscable
        />
      ),
    },
  }

  function alTeclear(evento) {
    const paso = { ArrowRight: 1, ArrowLeft: -1 }[evento.key]
    if (!paso) return
    const i = PESTANAS.indexOf(pestana) + paso + PESTANAS.length
    const clave = PESTANAS[i % PESTANAS.length]
    abrirPestana(clave)
    document.getElementById(`pestana-${clave}`).focus()
  }

  return (
    <main className="audiencia">
      <div className="columna-video">
        <header>
          <div>
            <Volver />
            {area && <span className="area">{area}</span>}
            <Ayuda />
          </div>
          <h1 title={titulo}>{titulo}</h1>
          {documentos?.length > 0 && (
            <ul aria-label="Documentos del caso">
              {documentos.map((d) => (
                <li key={d.nombre}>
                  <Icono nombre="documento" /> {d.nombre}
                </li>
              ))}
            </ul>
          )}
        </header>
        <Reproductor
          ref={reproductor}
          url={audiencia.video_url}
          duracion={audiencia.duracion_seg}
          {...{ hechos, diferencias, segundo }}
          alAvanzar={(s) => setSegundo(Math.floor(s))}
          alVencer={renovar}
        />
        <section className="en-vivo" aria-label="Lo que se está diciendo">
          <Transcripcion {...comunes} carga={cargaTurnos} />
        </section>
      </div>

      <div className="columna-analisis" ref={analisis}>
        <div role="tablist" aria-label="Análisis de la audiencia" onKeyDown={alTeclear}>
          {PESTANAS.map((clave) => {
            const { nombre, icono, total } = pestanas[clave]
            return (
              <button
                key={clave}
                id={`pestana-${clave}`}
                type="button"
                role="tab"
                aria-selected={clave === pestana}
                aria-controls={`panel-${clave}`}
                tabIndex={clave === pestana ? 0 : -1}
                onClick={() => abrirPestana(clave)}
              >
                <Icono nombre={icono} />
                {nombre}
                {total > 0 && <span className="total">{total}</span>}
              </button>
            )
          })}
        </div>
        {/* Todas quedan montadas para no perder el chat ni la búsqueda al cambiar. */}
        {PESTANAS.map((clave) => (
          <div
            key={clave}
            id={`panel-${clave}`}
            role="tabpanel"
            aria-labelledby={`pestana-${clave}`}
            hidden={clave !== pestana}
          >
            {pestanas[clave].contenido}
          </div>
        ))}
        <p className="aviso-ia">{AVISO_IA}</p>
      </div>
    </main>
  )
}
