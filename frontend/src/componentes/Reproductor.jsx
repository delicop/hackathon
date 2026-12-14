import { useImperativeHandle, useRef, useState } from 'react'
import { aTexto } from '../utilidades/tiempo.js'
import Icono from './Icono.jsx'
import Regla from './Regla.jsx'

const MINIMO_ENTRE_RENOVACIONES_MS = 60_000
const VELOCIDADES = [1, 1.25, 1.5, 2]
const SALTO_SEG = 10

// `ref.current.irA(segundos)` mueve el video y lo reproduce.
// `alAvanzar(segundos)` avisa por dónde va. `alVencer()` pide la audiencia con un enlace nuevo.
export default function Reproductor(props) {
  const { ref, url, hechos, diferencias, segundo, alAvanzar, alVencer } = props
  const caja = useRef(null)
  const video = useRef(null)
  const renovadoEn = useRef(-Infinity)
  const pendiente = useRef(null) // dónde seguir cuando cargue el enlace nuevo
  const [fallo, setFallo] = useState(false)
  const [sonando, setSonando] = useState(false)
  const [silencio, setSilencio] = useState(false)
  const [velocidad, setVelocidad] = useState(1)
  const [duracionVideo, setDuracionVideo] = useState(0)
  const duracion = props.duracion || duracionVideo

  // Un hecho que acaba de empezar no cuenta como anterior: si no, el botón no avanzaría hacia atrás.
  const anterior = hechos.findLast((h) => h.inicio_seg < segundo - 2)
  const siguiente = hechos.find((h) => h.inicio_seg > segundo)

  useImperativeHandle(ref, () => ({ irA }))

  function mover(segundos) {
    const destino = Math.max(0, duracion ? Math.min(segundos, duracion) : segundos)
    alAvanzar(destino)
    // Mientras carga un enlace nuevo solo se anota; `alCargar` mueve el video.
    if (pendiente.current) pendiente.current.segundo = destino
    else if (video.current) video.current.currentTime = destino
  }

  function irA(segundos) {
    mover(segundos)
    if (pendiente.current) pendiente.current.sonando = true
    else if (video.current) reproducir()
  }

  function reproducir() {
    // Se rechaza si el navegador lo bloquea o si el enlace venció; lo segundo lo atiende onError.
    video.current.play().catch(() => {})
  }

  function alternar() {
    if (video.current.paused) reproducir()
    else video.current.pause()
  }

  function cambiarVelocidad() {
    const nueva = VELOCIDADES[(VELOCIDADES.indexOf(velocidad) + 1) % VELOCIDADES.length]
    setVelocidad(nueva)
    video.current.playbackRate = nueva
  }

  function pantallaCompleta() {
    if (document.fullscreenElement) document.exitFullscreen()
    else caja.current.requestFullscreen().catch(() => {})
  }

  async function renovar() {
    const { currentTime, paused } = video.current
    pendiente.current ??= { segundo: currentTime, sonando: !paused }
    renovadoEn.current = Date.now()
    setFallo(false)
    try {
      const { video_url } = await alVencer()
      // Con el mismo enlace el navegador no vuelve a intentarlo solo.
      if (video_url === url) video.current?.load()
    } catch {
      setFallo(true)
    }
  }

  function alFallar() {
    // El enlace dura 1 hora. Si vuelve a fallar enseguida, el problema es otro.
    if (Date.now() - renovadoEn.current > MINIMO_ENTRE_RENOVACIONES_MS) renovar()
    else setFallo(true)
  }

  function alCargar() {
    setDuracionVideo(Math.floor(video.current.duration))
    video.current.playbackRate = velocidad // vuelve a 1 con cada enlace nuevo
    if (!pendiente.current) return
    const donde = pendiente.current
    pendiente.current = null
    video.current.currentTime = donde.segundo
    if (donde.sonando) reproducir()
  }

  return (
    <div className="reproductor" ref={caja} data-sonando={sonando || undefined}>
      <div className="reproductor-imagen">
        {url ? (
          <video
            ref={video}
            src={url}
            muted={silencio}
            playsInline
            preload="metadata"
            onClick={alternar}
            onPlay={() => setSonando(true)}
            onPause={() => setSonando(false)}
            onTimeUpdate={(e) => !pendiente.current && alAvanzar(e.target.currentTime)}
            onLoadedMetadata={alCargar}
            onError={alFallar}
          />
        ) : (
          <p className="reproductor-aviso">Esta audiencia no tiene video disponible.</p>
        )}
        {fallo && (
          <div className="reproductor-aviso" role="alert">
            <p>No se pudo cargar el video.</p>
            <button type="button" className="boton" onClick={renovar}>
              Reintentar
            </button>
          </div>
        )}
      </div>

      {duracion > 0 && <Regla {...{ duracion, hechos, diferencias, segundo, mover, irA }} />}

      <div className="controles" role="group" aria-label="Controles del video">
        <Control
          icono="anterior"
          etiqueta="Hecho anterior"
          disabled={!anterior}
          onClick={() => irA(anterior.inicio_seg)}
        />
        <Control
          icono="retroceder"
          etiqueta={`Retroceder ${SALTO_SEG} segundos`}
          onClick={() => mover(segundo - SALTO_SEG)}
        />
        <Control
          icono={sonando ? 'pausa' : 'reproducir'}
          etiqueta={sonando ? 'Pausar' : 'Reproducir'}
          className="control-principal"
          disabled={!url}
          onClick={alternar}
        />
        <Control
          icono="adelantar"
          etiqueta={`Adelantar ${SALTO_SEG} segundos`}
          onClick={() => mover(segundo + SALTO_SEG)}
        />
        <Control
          icono="siguiente"
          etiqueta="Hecho siguiente"
          disabled={!siguiente}
          onClick={() => irA(siguiente.inicio_seg)}
        />
        <span className="controles-tiempo">
          {aTexto(segundo)} <span>/ {aTexto(duracion)}</span>
        </span>
        <button
          type="button"
          className="control control-velocidad"
          aria-label={`Velocidad: ${velocidad}`}
          title="Velocidad"
          disabled={!url}
          onClick={cambiarVelocidad}
        >
          {velocidad.toLocaleString('es-CO')}×
        </button>
        <Control
          icono={silencio ? 'silencio' : 'sonido'}
          etiqueta={silencio ? 'Activar el sonido' : 'Silenciar'}
          className="control-sonido"
          disabled={!url}
          onClick={() => setSilencio(!silencio)}
        />
        <Control
          icono="pantalla"
          etiqueta="Pantalla completa"
          disabled={!url}
          onClick={pantallaCompleta}
        />
      </div>
    </div>
  )
}

function Control({ icono, etiqueta, className = '', ...boton }) {
  return (
    <button
      type="button"
      className={`control ${className}`}
      aria-label={etiqueta}
      title={etiqueta}
      {...boton}
    >
      <Icono nombre={icono} />
    </button>
  )
}
