import Carga from './Carga.jsx'
import Icono from './Icono.jsx'
import TextoConCitas from './TextoConCitas.jsx'

// De qué trata la audiencia. `carga` es la ficha del caso (ruta 11); el resumen puede venir vacío.
export default function Resumen({ carga, area, documentos, irA }) {
  const { datos } = carga
  return (
    <div className="desplazable resumen">
      {area && <p className="area">{area}</p>}
      {!datos && <Carga error={carga.error} reintentar={carga.reintentar} />}
      {datos?.resumen === '' && <p>No se pudo preparar el resumen de esta audiencia.</p>}
      {datos?.resumen && (
        <TextoConCitas texto={datos.resumen} citas={datos.citas} irA={irA} porFrases />
      )}
      {datos?.personas.length > 0 && (
        <section>
          <h2>Personas</h2>
          <dl className="tabla">
            {datos.personas.map((p) => (
              <div key={p.nombre}>
                <dt>{p.nombre}</dt>
                <dd>{p.papel}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {documentos?.length > 0 && (
        <section>
          <h2>Documentos del caso</h2>
          <ul className="documentos">
            {documentos.map((d) => (
              <li key={d.nombre}>
                <Icono nombre="documento" /> {d.nombre}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
