import Icono from '../componentes/Icono.jsx'

export default function Inicio() {
  return (
    <main className="inicio">
      <header className="portada">
        <div>
          <div className="portada-texto">
            <h1>Análisis de audiencias judiciales, con cada dato en su fuente</h1>
            <p>
              El sistema recibe el video de una audiencia y los documentos del caso. Entrega los
              hechos con el minuto exacto en que se dijeron, señala dónde los documentos dicen otra
              cosa y responde preguntas citando el minuto o la página.
            </p>
            <div className="botones">
              <a className="boton boton-claro boton-grande" href="#/subir">
                <Icono nombre="subir" /> Subir audiencia
              </a>
              <a className="boton boton-contorno boton-grande" href="#/audiencias">
                Ver audiencias
              </a>
            </div>
          </div>
          <Extracto />
        </div>
      </header>

      <section className="seccion" aria-labelledby="titulo-que">
        <div>
          <h2 id="titulo-que">Qué hace el sistema</h2>
          <p>
            Está pensado para abogados y equipos jurídicos que deben revisar horas de grabación para
            encontrar quién dijo qué, y cuándo.
          </p>
        </div>
        <ul className="funciones">
          <Funcion
            icono="linea"
            titulo="Línea de tiempo de los hechos"
            muestra={
              <>
                <span className="minuto">00:05:12</span>{' '}
                <span className="tipo tipo-afirmacion">Afirmación</span>
              </>
            }
          >
            Ordena los hechos, las afirmaciones y las admisiones. Cada uno lleva su minuto, la cita
            textual y, si se conoce, quién lo dijo.
          </Funcion>
          <Funcion
            icono="rombo"
            titulo="Diferencias a revisar"
            muestra={
              <>
                <span className="resultado">Difiere</span>
                <br />
                sentencia.pdf, pág. 14
              </>
            }
          >
            Compara lo dicho con los documentos del caso y señala los puntos en que dicen otra cosa
            o no lo mencionan.
          </Funcion>
          <Funcion
            icono="chat"
            titulo="Preguntas con respuesta citada"
            muestra={
              <>
                [1] Video, 00:14:05
                <br />
                [2] sentencia.pdf, pág. 22
              </>
            }
          >
            Responde sobre el video y los documentos. Cada cita abre el minuto o el fragmento que la
            respalda.
          </Funcion>
          <Funcion
            icono="texto"
            titulo="Transcripción sincronizada"
            muestra={
              <q>
                ese mismo día a poner la <mark>denuncia</mark>
              </q>
            }
          >
            Sigue lo que se dice mientras corre el video. Permite buscar una palabra e ir al momento
            en que se dijo.
          </Funcion>
        </ul>
      </section>

      <section className="seccion" aria-labelledby="titulo-como">
        <div>
          <h2 id="titulo-como">Cómo se usa</h2>
          <p>Cuatro pasos, de la grabación a la cita lista para un escrito.</p>
          <a className="boton" href="#/guia">
            Leer la guía de uso <Icono nombre="enviar" />
          </a>
        </div>
        <ol className="pasos-uso">
          <li>
            <h3>Reúna los archivos</h3>
            <p>El video de la audiencia y los documentos del caso en PDF.</p>
          </li>
          <li>
            <h3>Súbalos</h3>
            <p>Escriba un título que identifique el caso y a quien declara, y elija los archivos.</p>
          </li>
          <li>
            <h3>Espere el análisis</h3>
            <p>Tarda varios minutos. Puede cerrar la página: la audiencia queda en la lista.</p>
          </li>
          <li>
            <h3>Revise y verifique</h3>
            <p>Abra cada punto en el video o en el documento antes de citarlo.</p>
          </li>
        </ol>
      </section>

      <section className="seccion" aria-labelledby="titulo-alcance">
        <div>
          <h2 id="titulo-alcance">Alcance</h2>
          <p>
            Es una herramienta de apoyo para la revisión. No reemplaza el criterio de quien estudia
            el caso.
          </p>
        </div>
        <div className="alcance">
          <div>
            <h3>Lo que hace</h3>
            <ul>
              <Punto>Muestra de dónde sale cada dato para que usted lo compruebe.</Punto>
              <Punto>Presenta lo dicho como declaración de alguien, no como algo probado.</Punto>
              <Punto>Avisa cuando el material no responde la pregunta.</Punto>
            </ul>
          </div>
          <div>
            <h3>Lo que no hace</h3>
            <ul>
              <Punto no>No da veredictos, valoraciones ni consejos legales.</Punto>
              <Punto no>No concluye quién tiene la razón.</Punto>
              <Punto no>No reemplaza la lectura del expediente.</Punto>
            </ul>
          </div>
        </div>
      </section>
    </main>
  )
}

function Funcion({ icono, titulo, muestra, children }) {
  return (
    <li>
      <Icono nombre={icono} />
      <div>
        <h3>{titulo}</h3>
        <p>{children}</p>
      </div>
      <div className="funcion-muestra" aria-hidden="true">
        {muestra}
      </div>
    </li>
  )
}

function Punto({ no, children }) {
  return (
    <li className={no && 'no'}>
      <Icono nombre={no ? 'quitar' : 'listo'} /> {children}
    </li>
  )
}

// Muestra qué entrega el sistema. El texto es el ejemplo inventado del contrato, no un caso real.
function Extracto() {
  return (
    <figure className="extracto">
      <figcaption>
        <strong>Extracto de un análisis</strong> Ejemplo ilustrativo
      </figcaption>
      <div>
        <span className="minuto">00:05:12</span>
        <div>
          <p className="extracto-origen">
            <span className="tipo tipo-afirmacion">Afirmación</span> Testigo
          </p>
          <p>Dice que presentó la denuncia el mismo día de los hechos.</p>
          <p aria-current>
            <q>
              <span className="resaltable">yo fui ese mismo día a poner la denuncia</span>
            </q>
          </p>
        </div>
      </div>
      <div>
        <span className="resultado">Difiere</span>
        <div>
          <p className="extracto-origen">
            <Icono nombre="documento" /> sentencia.pdf, pág. 14
          </p>
          <p>El documento ubica la denuncia varios días después.</p>
        </div>
      </div>
    </figure>
  )
}
