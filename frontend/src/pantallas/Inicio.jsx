import Icono from '../componentes/Icono.jsx'

export default function Inicio() {
  return (
    <main className="inicio">
      <header className="portada">
        <div>
          <div className="portada-texto">
            <h1>Análisis de audiencias judiciales, con cada dato en su fuente</h1>
            <p>
              Suba el video de una audiencia y los documentos del caso. El sistema encuentra quién
              dijo qué, en qué minuto, y dónde los documentos dicen otra cosa.
            </p>
            <div className="botones">
              <a className="boton boton-claro boton-grande" href="#/audiencias">
                Ver audiencias
              </a>
              <a className="boton boton-contorno boton-grande" href="#/subir">
                Subir audiencia
              </a>
            </div>
          </div>
          <Extracto />
        </div>
      </header>

      <section className="seccion" aria-labelledby="titulo-que">
        <h2 id="titulo-que">Qué encuentra en cada audiencia</h2>
        <dl className="tabla">
          <Ventana nombre="Resumen">De qué trata, quiénes participan y qué documentos hay.</Ventana>
          <Ventana nombre="Línea de tiempo">
            Los hechos, las afirmaciones y las admisiones, en orden y con su cita textual.
          </Ventana>
          <Ventana nombre="Diferencias a revisar">
            Los puntos en que un documento dice otra cosa.
          </Ventana>
          <Ventana nombre="Momentos a revisar">
            Las preguntas que quedaron sin respuesta directa o que se pidió repetir.
          </Ventana>
          <Ventana nombre="Preguntar">
            Respuestas que citan el minuto del video o la página del documento.
          </Ventana>
          <Ventana nombre="Notas e informe">
            Sus anotaciones y un documento de Word con todo el análisis.
          </Ventana>
        </dl>
      </section>

      <section className="seccion" aria-labelledby="titulo-como">
        <h2 id="titulo-como">Cómo se usa</h2>
        <ol className="pasos-uso">
          <li>
            <a href="#/guia/archivos">Reúna los archivos</a>
          </li>
          <li>
            <a href="#/guia/subir">Súbalos</a>
          </li>
          <li>
            <a href="#/guia/revisar">Revise la audiencia</a>
          </li>
          <li>
            <a href="#/guia/citar">Cite y descargue</a>
          </li>
        </ol>
      </section>
    </main>
  )
}

function Ventana({ nombre, children }) {
  return (
    <div>
      <dt>{nombre}</dt>
      <dd>{children}</dd>
    </div>
  )
}

// Muestra qué entrega el sistema. El texto es el ejemplo inventado del contrato, no un caso real.
function Extracto() {
  return (
    <figure className="extracto">
      <figcaption>Ejemplo ilustrativo</figcaption>
      <div>
        <span className="minuto">00:05:12</span>
        <p aria-current>
          <q>
            <span className="resaltable">yo fui ese mismo día a poner la denuncia</span>
          </q>
        </p>
      </div>
      <div>
        <span className="extracto-fuente">
          <Icono nombre="documento" /> pág. 14
        </span>
        <p>El documento ubica la denuncia varios días después.</p>
      </div>
    </figure>
  )
}
