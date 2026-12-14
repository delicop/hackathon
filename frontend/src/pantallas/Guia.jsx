import Icono from '../componentes/Icono.jsx'
import { LeyendaResultados, LeyendaTipos, LeyendaVideo } from '../componentes/Leyenda.jsx'

// Cada sección es una página. La clave va en la dirección (#/guia/revisar) para poder enlazarla.
const SECCIONES = {
  archivos: { titulo: 'Reunir los archivos', Contenido: Archivos },
  subir: { titulo: 'Subir y esperar', Contenido: ComoSubir },
  revisar: { titulo: 'Revisar la audiencia', Contenido: Revisar },
  citar: { titulo: 'Citar y descargar', Contenido: Citar },
  alcance: { titulo: 'Alcance', Contenido: Alcance },
  preguntas: { titulo: 'Preguntas frecuentes', Contenido: Frecuentes },
}
const CLAVES = Object.keys(SECCIONES)

export default function Guia({ seccion }) {
  const actual = CLAVES.includes(seccion) ? seccion : CLAVES[0]
  const siguiente = CLAVES[CLAVES.indexOf(actual) + 1]
  const { titulo, Contenido } = SECCIONES[actual]

  return (
    <main className="pagina guia">
      <nav aria-label="Guía de uso">
        <ol>
          {CLAVES.map((clave) => (
            <li key={clave}>
              <a href={`#/guia/${clave}`} aria-current={clave === actual ? 'page' : undefined}>
                {SECCIONES[clave].titulo}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      <article>
        <h1>{titulo}</h1>
        <Contenido />
        {siguiente && (
          <a className="boton" href={`#/guia/${siguiente}`}>
            {SECCIONES[siguiente].titulo} <Icono nombre="enviar" />
          </a>
        )}
      </article>
    </main>
  )
}

function Archivos() {
  return (
    <>
      <dl className="tabla">
        <div>
          <dt>Video</dt>
          <dd>
            Un solo archivo MP4 o WebM de menos de 2 GB, en el que se oiga bien a quien habla.
          </dd>
        </div>
        <div>
          <dt>Documentos</dt>
          <dd>
            Uno o varios PDF con texto que se pueda seleccionar; las fotos de un papel no se pueden
            leer. Son opcionales, pero sin ellos no hay con qué comparar lo dicho.
          </dd>
        </div>
      </dl>
      <p className="nota">
        <strong>Use solo material público.</strong> Esta es una versión de demostración, sin
        usuarios ni contraseñas: quien tenga la dirección puede ver las audiencias.
      </p>
    </>
  )
}

function ComoSubir() {
  return (
    <>
      <ol className="lista-pasos">
        <li>
          En <a href="#/subir">Subir audiencia</a>, escriba un título que identifique el caso y a
          quien declara.
        </li>
        <li>Elija el video y los PDF, o arrástrelos hasta su casilla.</li>
        <li>Si el video es un recorte, indique en qué minuto de la grabación original empieza.</li>
        <li>
          Pulse <strong>Analizar</strong> y deje la página abierta hasta que termine la subida.
        </li>
      </ol>
      <p>
        Después empieza el análisis: se transcribe el video, se buscan los hechos y se preparan los
        documentos. Media hora de video tarda unos seis minutos. Ya puede cerrar la página; la
        audiencia queda en la lista.
      </p>
    </>
  )
}

function Revisar() {
  return (
    <>
      <p>
        El video queda siempre a la vista y al lado se abre una ventana a la vez. En pantallas muy
        anchas también quedan fijos la transcripción y el chat. Todo lo que tiene un minuto se puede
        pulsar: lleva el video a ese momento.
      </p>
      <h2>La barra del video</h2>
      <LeyendaVideo />
      <h2>Línea de tiempo</h2>
      <p>
        Cada renglón es un punto de la audiencia. Al pulsarlo se oye y se ve su cita. Si filtra por
        tipo o busca una palabra, la barra del video muestra lo mismo.
      </p>
      <LeyendaTipos />
      <h2>Diferencias a revisar</h2>
      <p>
        Lo dicho frente a lo que dice el documento. Es un aviso para revisar, no una conclusión.
      </p>
      <LeyendaResultados />
      <h2>Momentos a revisar</h2>
      <p>
        Preguntas que quedaron sin respuesta directa o que se pidió repetir. El video empieza en la
        pregunta.
      </p>
      <h2>Preguntar</h2>
      <p>
        Haga una pregunta concreta, o pida anotar algo: “Anota que debo pedir copia del expediente”.
        Si el material no trae la respuesta, el sistema lo dice.
      </p>
      <p>
        Con Hablar puede preguntar en voz alta y oír la respuesta. Si empieza a hablar, el sistema
        se calla y lo escucha; diga “continúa” para oír lo que faltaba. Es mejor usar audífonos.
      </p>
    </>
  )
}

function Citar() {
  return (
    <>
      <dl className="tabla">
        <div>
          <dt>Copiar una cita</dt>
          <dd>
            El botón <Icono nombre="copiar" /> copia las palabras textuales, quién las dijo, el
            minuto y el título de la audiencia.
          </dd>
        </div>
        <div>
          <dt>Tomar notas</dt>
          <dd>Se guardan con el minuto en que va el video y salen aparte en el informe.</dd>
        </div>
        <div>
          <dt>Descargar el informe</dt>
          <dd>Un documento de Word con todo el análisis. Puede indicar quién lo preparó.</dd>
        </div>
      </dl>
      <p>
        Antes de llevar una cita a un escrito, oiga ese momento del video o lea la página del
        documento. El análisis puede equivocarse, por ejemplo al transcribir nombres propios.
      </p>
    </>
  )
}

function Alcance() {
  return (
    <>
      <p>Es una herramienta de apoyo. No reemplaza el criterio de quien estudia el caso.</p>
      <h2>Lo que hace</h2>
      <ul className="lista-pasos">
        <li>Muestra de dónde sale cada dato para que usted lo compruebe.</li>
        <li>Presenta lo dicho como declaración de alguien, no como algo probado.</li>
        <li>Avisa cuando el material no responde la pregunta.</li>
      </ul>
      <h2>Lo que no hace</h2>
      <ul className="lista-pasos">
        <li>No da veredictos, valoraciones ni consejos legales.</li>
        <li>No concluye quién tiene la razón ni califica a quien declara.</li>
        <li>No reemplaza la lectura del expediente.</li>
      </ul>
    </>
  )
}

function Frecuentes() {
  return (
    <div>
      <Pregunta titulo="¿Por qué aparecen dos minutos?">
        El primero es el del video que se subió. El segundo es el de la grabación original, y solo
        aparece si indicó que el video es un recorte. Al copiar un hecho se usa el original.
      </Pregunta>
      <Pregunta titulo="¿Por qué no hay diferencias?">
        Porque no se subieron documentos, o porque el sistema no encontró ninguna. Eso no garantiza
        que no existan.
      </Pregunta>
      <Pregunta titulo="¿Por qué dice “Sin identificar”?">
        Cuando no se puede saber con certeza quién habla, el sistema no lo adivina.
      </Pregunta>
      <Pregunta titulo="¿Qué hago si el video deja de cargar?">
        El enlace del video dura una hora y se renueva solo. Si aparece un aviso, pulse Reintentar.
      </Pregunta>
      <Pregunta titulo="¿Por qué dice que se llegó al límite de uso?">
        La demostración tiene un cupo diario de videos, preguntas y voz para todas las personas. Al
        día siguiente se renueva; mientras tanto puede revisar las audiencias que ya están listas.
      </Pregunta>
    </div>
  )
}

function Pregunta({ titulo, children }) {
  return (
    <details>
      <summary>{titulo}</summary>
      <p>{children}</p>
    </details>
  )
}
