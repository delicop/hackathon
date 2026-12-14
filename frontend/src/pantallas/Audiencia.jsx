import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  obtenerDiferencias,
  obtenerEnfoque,
  obtenerHechos,
  obtenerMomentos,
  obtenerNotas,
  obtenerResumen,
  obtenerTurnos,
} from '../api/cliente.js'
import Cabecera from '../componentes/Cabecera.jsx'
import Carga from '../componentes/Carga.jsx'
import Chat from '../componentes/Chat.jsx'
import Diferencias from '../componentes/Diferencias.jsx'
import Icono from '../componentes/Icono.jsx'
import Informe from '../componentes/Informe.jsx'
import LineaDeTiempo from '../componentes/LineaDeTiempo.jsx'
import Momentos from '../componentes/Momentos.jsx'
import Notas from '../componentes/Notas.jsx'
import Reproductor from '../componentes/Reproductor.jsx'
import Resumen from '../componentes/Resumen.jsx'
import Transcripcion from '../componentes/Transcripcion.jsx'
import { coincide } from '../utilidades/busqueda.js'
import { useAudiencia, useCarga } from '../utilidades/datos.js'
import { usePantallaAmplia } from '../utilidades/pantalla.js'
import { VENTANAS, reemplazarRuta, rutaAudiencia } from '../utilidades/ruta.js'
import { AVISO_IA, ESTADOS, NOMBRE_APP, PASOS } from '../utilidades/textos.js'

export default function Audiencia({ id, ventana }) {
  const { audiencia, error, renovar } = useAudiencia(id)
  const titulo = audiencia?.titulo

  useEffect(() => {
    if (titulo) document.title = `${titulo} · ${NOMBRE_APP}`
  }, [titulo])

  if (audiencia?.estado === 'lista') {
    return <Lista audiencia={audiencia} renovar={renovar} ventana={ventana} />
  }
  return (
    <>
      <Cabecera compacta>
        <Volver />
      </Cabecera>
      <main className="pagina pagina-angosta">
        {audiencia ? <Proceso audiencia={audiencia} /> : <Carga error={error} />}
        {audiencia && error && (
          <p className="aviso-error" role="alert">
            {error.message} Se volverá a intentar en unos segundos.
          </p>
        )}
      </main>
    </>
  )
}

function Volver() {
  return (
    <a className="volver" href="#/audiencias">
      <Icono nombre="volver" /> <span>Audiencias</span>
    </a>
  )
}

function Proceso({ audiencia: { titulo, estado, mensaje_error } }) {
  if (PASOS.includes(estado)) {
    return (
      <>
        <h1>{titulo}</h1>
        <p role="status">
          Tarda varios minutos. Puede cerrar esta página: la audiencia queda en la lista.
        </p>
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
      </>
    )
  }
  return (
    <>
      <h1>{titulo}</h1>
      <p className="aviso-error" role="alert">
        {estado === 'creada'
          ? 'Los archivos de esta audiencia no terminaron de subir.'
          : (mensaje_error ?? ESTADOS.error)}
      </p>
      <a className="boton boton-principal" href="#/subir">
        <Icono nombre="subir" /> Subir otra vez
      </a>
    </>
  )
}

const SIN_FILTRO = { tipo: null, busqueda: '' }
const SIEMPRE_VISIBLES = ['transcripcion', 'preguntar']

// En pantallas amplias se ven a la vez el video, la transcripción, el chat y una ventana al centro.
// En las demás, el video y una sola ventana.
function Lista({ audiencia, renovar, ventana: pedida }) {
  const amplia = usePantallaAmplia()
  const fijas = amplia ? SIEMPRE_VISIBLES : []
  const pestanas = VENTANAS.filter((clave) => !fijas.includes(clave))
  const ventana = fijas.includes(pedida) ? pestanas[0] : pedida
  const seVe = (clave) => clave === ventana || fijas.includes(clave)
  const { audiencia_id: id, titulo, hablantes, documentos } = audiencia
  const reproductor = useRef(null)
  const arriba = useRef(null) // marca dónde termina la cabecera
  const [segundo, setSegundo] = useState(0)
  const [filtro, setFiltro] = useState(SIN_FILTRO)
  const [elegida, setElegida] = useState(null)
  const cargaHechos = useCarga(obtenerHechos, id)
  const cargaDiferencias = useCarga(obtenerDiferencias, id)
  const cargaMomentos = useCarga(obtenerMomentos, id)
  const cargaTurnos = useCarga(obtenerTurnos, id)
  const cargaEnfoque = useCarga(obtenerEnfoque, id)
  const cargaResumen = useCarga(obtenerResumen, id)
  const cargaNotas = useCarga(obtenerNotas, id)

  // En el celular la página se desplaza: cada ventana se abre desde su comienzo, y la fila de
  // nombres se corre hasta el de la ventana abierta.
  useLayoutEffect(() => {
    window.scrollTo(0, Math.min(window.scrollY, arriba.current.offsetTop))
    document
      .getElementById(`pestana-${ventana}`)
      .scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [ventana])

  const diferencias = cargaDiferencias.datos?.diferencias ?? []
  // Los mismos hechos se ven en la lista y en la regla, y los recorren los botones del video.
  const hechos = (cargaHechos.datos?.hechos ?? []).filter(
    (h) => (!filtro.tipo || h.tipo === filtro.tipo) && coincide(filtro.busqueda, h.texto, h.cita),
  )

  const abrirVentana = (clave) => reemplazarRuta(rutaAudiencia(id, clave))
  const comunes = {
    id,
    titulo,
    hablantes,
    desfase: audiencia.desfase_seg ?? 0,
    segundo,
    irA: (segundos) => reproductor.current.irA(segundos),
  }

  const ventanas = {
    resumen: {
      nombre: 'Resumen',
      contenido: (
        <Resumen
          {...comunes}
          carga={cargaResumen}
          area={cargaEnfoque.datos?.area_nombre}
          documentos={documentos}
        />
      ),
    },
    linea: {
      nombre: 'Línea de tiempo',
      contenido: (
        <LineaDeTiempo
          {...comunes}
          {...{ hechos, filtro, setFiltro, diferencias }}
          carga={cargaHechos}
          visible={seVe('linea')}
          verDiferencia={(diferenciaId) => {
            setElegida(diferenciaId)
            abrirVentana('diferencias')
          }}
        />
      ),
    },
    diferencias: {
      nombre: (
        <>
          Diferencias
          <i> a revisar</i>
        </>
      ),
      total: diferencias.length,
      contenido: (
        <Diferencias
          {...comunes}
          elegida={elegida}
          carga={cargaDiferencias}
          visible={seVe('diferencias')}
        />
      ),
    },
    momentos: {
      nombre: (
        <>
          Momentos
          <i> a revisar</i>
        </>
      ),
      total: cargaMomentos.datos?.momentos.length,
      contenido: (
        <Momentos {...comunes} carga={cargaMomentos} turnos={cargaTurnos.datos?.turnos ?? []} />
      ),
    },
    preguntar: {
      nombre: 'Preguntar',
      contenido: (
        <Chat
          {...comunes}
          carga={cargaEnfoque}
          visible={seVe('preguntar')}
          alAnotar={cargaNotas.refrescar}
        />
      ),
    },
    transcripcion: {
      nombre: 'Transcripción',
      contenido: <Transcripcion {...comunes} carga={cargaTurnos} visible={seVe('transcripcion')} />,
    },
    notas: {
      nombre: 'Notas',
      total: cargaNotas.datos?.notas.length,
      contenido: <Notas {...comunes} carga={cargaNotas} />,
    },
  }

  function alTeclear(evento) {
    const paso = { ArrowRight: 1, ArrowLeft: -1 }[evento.key]
    if (!paso) return
    const i = pestanas.indexOf(ventana) + paso + pestanas.length
    const clave = pestanas[i % pestanas.length]
    abrirVentana(clave)
    document.getElementById(`pestana-${clave}`).focus()
  }

  return (
    <>
      <Cabecera compacta>
        <Volver />
        <h1 title={titulo}>{titulo}</h1>
        <a className="enlace" href="#/guia/revisar" target="_blank">
          <Icono nombre="ayuda" /> <span>Ayuda</span>
        </a>
        <Informe id={id} />
      </Cabecera>
      <i ref={arriba} />
      <main className="audiencia" data-ventana={ventana}>
        <div className="ventanas" role="tablist" aria-label="Ventanas" onKeyDown={alTeclear}>
          {pestanas.map((clave) => {
            const { nombre, total } = ventanas[clave]
            return (
              <button
                key={clave}
                id={`pestana-${clave}`}
                type="button"
                role="tab"
                aria-selected={clave === ventana}
                aria-controls={`panel-${clave}`}
                tabIndex={clave === ventana ? 0 : -1}
                onClick={() => abrirVentana(clave)}
              >
                {nombre}
                {total > 0 && <span>{total}</span>}
              </button>
            )
          })}
        </div>
        <div className="columna-video">
          <Reproductor
            ref={reproductor}
            url={audiencia.video_url}
            duracion={audiencia.duracion_seg}
            {...{ hechos, diferencias, segundo }}
            alAvanzar={(s) => setSegundo(Math.floor(s))}
            alVencer={renovar}
          />
          <p className="aviso-ia">{AVISO_IA}</p>
        </div>
        {/* Todas quedan montadas para no perder el chat ni la búsqueda al cambiar. */}
        {VENTANAS.map((clave) => (
          <section
            key={clave}
            id={`panel-${clave}`}
            className="panel"
            role={fijas.includes(clave) ? 'region' : 'tabpanel'}
            aria-labelledby={fijas.includes(clave) ? `titulo-${clave}` : `pestana-${clave}`}
            hidden={!seVe(clave)}
          >
            {fijas.includes(clave) && <h2 id={`titulo-${clave}`}>{ventanas[clave].nombre}</h2>}
            {ventanas[clave].contenido}
          </section>
        ))}
      </main>
    </>
  )
}
