import { useEffect, useState } from 'react'
import Icono from '../componentes/Icono.jsx'
import { LeyendaResultados, LeyendaTipos, LeyendaVideo } from '../componentes/Leyenda.jsx'

// La clave va en la dirección (#/guia/revisar), así se puede enlazar una sección.
const SECCIONES = {
  antes: { titulo: 'Antes de empezar', Contenido: Antes },
  subir: { titulo: 'Subir una audiencia', Contenido: ComoSubir },
  analisis: { titulo: 'Seguir el análisis', Contenido: Analisis },
  revisar: { titulo: 'Revisar la audiencia', Contenido: Revisar },
  citar: { titulo: 'Citar y verificar', Contenido: Citar },
  preguntas: { titulo: 'Preguntas frecuentes', Contenido: Frecuentes },
}

const irA = (clave) => document.getElementById(`guia-${clave}`)?.scrollIntoView()

export default function Guia({ seccion }) {
  const [actual, setActual] = useState(seccion ?? 'antes')

  useEffect(() => {
    if (seccion) irA(seccion)
  }, [seccion])

  // El índice marca la sección que está en la parte alta de la ventana.
  useEffect(() => {
    const observador = new IntersectionObserver(
      (entradas) => {
        const visible = entradas.find((e) => e.isIntersecting)
        if (visible) setActual(visible.target.id.slice('guia-'.length))
      },
      { rootMargin: '-15% 0px -75% 0px' },
    )
    for (const s of document.querySelectorAll('.guia section')) observador.observe(s)
    return () => observador.disconnect()
  }, [])

  return (
    <main className="pagina guia">
      <header className="pagina-titulo">
        <div>
          <h1>Guía de uso</h1>
          <p>De la grabación de la audiencia a una cita verificada.</p>
        </div>
      </header>
      <div className="guia-cuerpo">
        <nav aria-label="Contenido de la guía">
          <ol>
            {Object.entries(SECCIONES).map(([clave, { titulo }]) => (
              <li key={clave}>
                <a
                  href={`#/guia/${clave}`}
                  aria-current={clave === actual || undefined}
                  onClick={() => irA(clave)}
                >
                  {titulo}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <article>
          {Object.entries(SECCIONES).map(([clave, { titulo, Contenido }]) => (
            <section key={clave} id={`guia-${clave}`} aria-labelledby={`titulo-${clave}`}>
              <h2 id={`titulo-${clave}`}>{titulo}</h2>
              <Contenido />
            </section>
          ))}
        </article>
      </div>
    </main>
  )
}

function Antes() {
  return (
    <>
      <p>Reúna el material del caso y compruebe que cumpla lo siguiente.</p>
      <dl className="tabla">
        <div>
          <dt>Video</dt>
          <dd>
            Un solo archivo MP4 o WebM de menos de 2 GB, en el que se oiga con claridad a quien habla.
          </dd>
        </div>
        <div>
          <dt>Documentos</dt>
          <dd>
            Uno o varios PDF con texto que se pueda seleccionar. Los PDF que son fotos de un papel no
            se pueden leer. Sin documentos hay línea de tiempo, pero no hay con qué comparar.
          </dd>
        </div>
        <div>
          <dt>Inicio del recorte</dt>
          <dd>
            Solo si el video es un fragmento de una grabación más larga: el minuto del video original
            en que empieza el fragmento.
          </dd>
        </div>
      </dl>
      <p className="nota">
        <strong>Material reservado.</strong> Esta es una versión de demostración, sin usuarios ni
        contraseñas: quien tenga la dirección puede ver las audiencias. Use solo material público.
      </p>
    </>
  )
}

function ComoSubir() {
  return (
    <>
      <ol className="lista-pasos">
        <li>
          Abra <a href="#/subir">Subir audiencia</a> y escriba un título que identifique el caso y a
          quien declara.
        </li>
        <li>Elija el video y los PDF, o arrástrelos hasta su casilla.</li>
        <li>Si el video es un recorte, escriba el minuto original en que empieza.</li>
        <li>
          Pulse <strong>Analizar</strong> y deje la página abierta hasta que termine la subida.
        </li>
      </ol>
      <p>Mientras se suben los archivos puede cancelar sin perder lo que escribió.</p>
    </>
  )
}

function Analisis() {
  return (
    <>
      <p>
        El análisis tarda varios minutos y avanza en tres pasos. En este punto ya puede cerrar la
        página: la audiencia queda en <a href="#/audiencias">Audiencias</a> con su estado.
      </p>
      <dl className="tabla">
        <div>
          <dt>Transcribir el video</dt>
          <dd>Pasa a texto lo que se dice y anota el momento de cada intervención.</dd>
        </div>
        <div>
          <dt>Buscar los hechos</dt>
          <dd>Identifica los hechos, las afirmaciones y las admisiones, con su cita textual.</dd>
        </div>
        <div>
          <dt>Preparar el buscador</dt>
          <dd>Deja listos la transcripción y los documentos para responder preguntas.</dd>
        </div>
      </dl>
      <p>Si algo falla, la audiencia muestra el motivo y se puede volver a subir.</p>
    </>
  )
}

function Revisar() {
  return (
    <>
      <p>
        El video queda a un lado y el análisis al otro. Todo lo que tiene un minuto se puede pulsar:
        lleva el video a ese momento.
      </p>

      <h3>El video</h3>
      <p>
        La barra resume la audiencia completa. Los botones de los extremos pasan al hecho anterior y
        al siguiente; también puede cambiar la velocidad o ver en pantalla completa.
      </p>
      <LeyendaVideo />

      <h3>Línea de tiempo</h3>
      <p>
        Los puntos de la audiencia, en orden. Puede buscar una palabra o ver un solo tipo; la barra
        del video muestra lo mismo que la lista.
      </p>
      <LeyendaTipos />

      <h3>Diferencias a revisar</h3>
      <p>
        Cada tarjeta pone lo dicho frente a lo que dice el documento, con el nombre del archivo y la
        página cuando se conoce. Es un aviso para que usted lo revise, no una conclusión.
      </p>
      <LeyendaResultados />

      <h3>Preguntar</h3>
      <p>
        Escriba una pregunta concreta o use una de las sugeridas. Las marcas como [1] abren la
        fuente: el minuto del video, o el fragmento y la página del documento. Si el material no trae
        la respuesta, el sistema lo dice.
      </p>

      <h3>Transcripción</h3>
      <p>
        El texto completo de lo que se dijo. Sirve para buscar una palabra exacta e ir al momento en
        que se pronunció.
      </p>
    </>
  )
}

function Citar() {
  return (
    <>
      <p>
        El botón <Icono nombre="copiar" /> de cada hecho copia la cita textual con quién la dijo, el
        minuto y el título de la audiencia. En el chat copia la respuesta con todas sus fuentes.
      </p>
      <p>
        Antes de llevar una cita a un escrito, oiga ese momento del video o lea la página del
        documento. El análisis lo genera una inteligencia artificial y puede equivocarse, por ejemplo
        al transcribir nombres propios.
      </p>
    </>
  )
}

function Frecuentes() {
  return (
    <>
      <Pregunta titulo="¿Por qué aparecen dos minutos?" open>
        El primero es el del video que se subió. El segundo, entre paréntesis, es el de la grabación
        original, y solo aparece si indicó que el video es un recorte. Al copiar un hecho se usa el
        original.
      </Pregunta>
      <Pregunta titulo="¿Por qué no hay diferencias?">
        Porque no se subieron documentos, o porque el sistema no encontró ninguna. Eso no garantiza
        que no existan.
      </Pregunta>
      <Pregunta titulo="¿Por qué no responde si alguien es responsable?">
        El sistema no da veredictos, valoraciones ni consejos legales. Ante una pregunta así, muestra
        lo que dice el material, con sus citas.
      </Pregunta>
      <Pregunta titulo="¿Por qué algunas intervenciones no dicen quién habla?">
        Cuando no se puede saber con certeza, el nombre se deja vacío en lugar de adivinarlo.
      </Pregunta>
      <Pregunta titulo="¿Qué hago si el video deja de cargar?">
        El enlace del video dura una hora y se renueva solo. Si aparece un aviso, pulse Reintentar.
      </Pregunta>
    </>
  )
}

function Pregunta({ titulo, open, children }) {
  return (
    <details open={open}>
      <summary>{titulo}</summary>
      <p>{children}</p>
    </details>
  )
}
