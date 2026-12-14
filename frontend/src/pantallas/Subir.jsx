import { useEffect, useRef, useState } from 'react'
import { crearAudiencia, procesar, subirArchivo } from '../api/cliente.js'
import Icono from '../componentes/Icono.jsx'
import { rutaAudiencia } from '../utilidades/ruta.js'
import { aSegundos } from '../utilidades/tiempo.js'

// Los formatos de video que acepta Amazon Transcribe.
const ES_VIDEO_VALIDO = /\.(mp4|webm)$/i

export default function Subir() {
  const [errores, setErrores] = useState({})
  const [subidas, setSubidas] = useState(null) // [{ nombre, progreso }] mientras se sube
  const cancelar = useRef(null)
  const subiendo = subidas !== null

  // Si la persona se va de esta pantalla, la subida se cancela.
  useEffect(() => () => cancelar.current?.abort(), [])

  useEffect(() => {
    if (!subiendo) return
    const avisar = (e) => e.preventDefault()
    window.addEventListener('beforeunload', avisar)
    return () => window.removeEventListener('beforeunload', avisar)
  }, [subiendo])

  async function alEnviar(evento) {
    evento.preventDefault()
    const campos = new FormData(evento.target)
    const titulo = campos.get('titulo').trim()
    const video = campos.get('video')
    const documentos = campos.getAll('documentos').filter((d) => d.name)
    const recorte = campos.get('recorte').trim()
    const desfase = recorte ? aSegundos(recorte) : 0

    const faltan = {}
    if (!titulo) faltan.titulo = 'Escriba un título.'
    if (!video.name) faltan.video = 'Elija el video de la audiencia.'
    else if (!ES_VIDEO_VALIDO.test(video.name)) faltan.video = 'El video debe ser MP4 o WebM.'
    if (desfase === null) faltan.recorte = 'Use el formato hh:mm:ss, por ejemplo 00:15:26.'
    setErrores(faltan)
    if (Object.keys(faltan).length > 0) return

    const { signal } = (cancelar.current = new AbortController())
    const archivos = [video, ...documentos]
    setSubidas(archivos.map((a) => ({ nombre: a.name, progreso: 0 })))
    const avanzar = (i, progreso) =>
      setSubidas((previas) => previas?.map((s, j) => (j === i ? { ...s, progreso } : s)) ?? null)

    try {
      const creada = await crearAudiencia({
        titulo,
        // Windows no reconoce el tipo de algunos videos y lo deja vacío.
        video: { nombre: video.name, tipo: video.type || 'video/mp4' },
        documentos: documentos.map((d) => ({ nombre: d.name })),
        desfase_seg: desfase,
      })
      const enlaces = [
        creada.subida_video,
        ...documentos.map((d) => creada.subida_documentos.find((e) => e.nombre === d.name)),
      ]
      for (const [i, { url, encabezados }] of enlaces.entries()) {
        signal.throwIfAborted()
        await subirArchivo(url, encabezados, archivos[i], (p) => avanzar(i, p), signal)
        avanzar(i, 1)
      }
      signal.throwIfAborted()
      await procesar(creada.audiencia_id)
      if (!signal.aborted) window.location.hash = rutaAudiencia(creada.audiencia_id)
    } catch (e) {
      if (signal.aborted) return
      setErrores({ envio: e.message })
      setSubidas(null)
    }
  }

  function cancelarSubida() {
    cancelar.current.abort()
    setSubidas(null)
  }

  return (
    <main className="pagina pagina-angosta">
      <h1>Subir audiencia</h1>
      {/* El formulario se oculta, no se quita, para no perder lo elegido si la subida falla. */}
      <form className="subir" onSubmit={alEnviar} noValidate hidden={subiendo}>
        <Campo
          name="titulo"
          type="text"
          placeholder="Caso, audiencia y quién declara"
          etiqueta="Título"
          error={errores.titulo}
        />
        <CampoArchivo
          name="video"
          icono="video"
          accept=".mp4,.webm"
          etiqueta="Video de la audiencia"
          ayuda="MP4 o WebM, de menos de 2 GB."
          error={errores.video}
        />
        <CampoArchivo
          name="documentos"
          icono="documento"
          accept="application/pdf,.pdf"
          multiple
          etiqueta="Documentos del caso (opcional)"
          ayuda="PDF con texto que se pueda seleccionar, para comparar lo dicho."
        />
        <details open={Boolean(errores.recorte) || undefined}>
          <summary>El video es un recorte de una grabación más larga</summary>
          <Campo
            name="recorte"
            type="text"
            placeholder="00:15:26"
            etiqueta="Minuto de la grabación original en que empieza"
            error={errores.recorte}
          />
        </details>
        <p className="nota">
          <strong>Use solo material público.</strong> Esta versión de demostración no tiene usuarios
          ni contraseñas.
        </p>
        {errores.envio && (
          <p className="aviso-error" role="alert">
            {errores.envio} Puede volver a intentarlo.
          </p>
        )}
        <div className="botones">
          <button type="submit" className="boton boton-principal boton-grande">
            Analizar
          </button>
          <a className="boton boton-grande" href="#/audiencias">
            Cancelar
          </a>
        </div>
      </form>

      {subiendo && (
        <section className="subidas" aria-label="Progreso de la subida">
          <p>No cierre esta página hasta que termine la subida.</p>
          <ul>
            {subidas.map((s, i) => (
              <li key={i}>
                <label htmlFor={`subida-${i}`}>{s.nombre}</label>
                <span>{Math.round(s.progreso * 100)} %</span>
                <progress id={`subida-${i}`} value={s.progreso} />
              </li>
            ))}
          </ul>
          <button type="button" className="boton" onClick={cancelarSubida}>
            Cancelar la subida
          </button>
        </section>
      )}
    </main>
  )
}

function Campo({ etiqueta, ayuda, error, children, ...entrada }) {
  const { name } = entrada
  return (
    <div className="campo">
      <label htmlFor={name}>{etiqueta}</label>
      {ayuda && <p id={`${name}-ayuda`}>{ayuda}</p>}
      <div className={children && 'zona'}>
        {children}
        <input
          {...entrada}
          id={name}
          autoComplete="off"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${name}-error` : ayuda && `${name}-ayuda`}
        />
      </div>
      {error && (
        <p id={`${name}-error`} className="campo-error">
          {error}
        </p>
      )}
    </div>
  )
}

const peso = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 })

// La entrada nativa cubre toda la zona: así se puede hacer clic o soltar archivos encima.
function CampoArchivo({ icono, ...campo }) {
  const entrada = useRef(null)
  const [archivos, setArchivos] = useState([])
  const plural = campo.multiple

  function quitar() {
    entrada.current.value = ''
    setArchivos([])
  }

  return (
    <Campo {...campo} ref={entrada} type="file" onChange={(e) => setArchivos([...e.target.files])}>
      <Icono nombre={archivos.length > 0 ? icono : 'subir'} />
      {archivos.length === 0 ? (
        <span>
          <b>{plural ? 'Elija los archivos' : 'Elija el archivo'}</b> o{' '}
          {plural ? 'suéltelos' : 'suéltelo'} aquí
        </span>
      ) : (
        <>
          <ul>
            {archivos.map((a) => (
              <li key={a.name}>
                <b>{a.name}</b> {peso.format(a.size / 1e6)} MB
              </li>
            ))}
          </ul>
          <button type="button" className="boton boton-chico" onClick={quitar}>
            Quitar
          </button>
        </>
      )}
    </Campo>
  )
}
