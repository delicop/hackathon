import Icono from './Icono.jsx'

const ETAPAS = ['Archivos', 'Subida', 'Análisis']

// En qué va una audiencia nueva. `actual` empieza en 0.
export default function Etapas({ actual }) {
  return (
    <ol className="etapas" aria-label="Etapas">
      {ETAPAS.map((nombre, i) => (
        <li
          key={nombre}
          className={i < actual ? 'terminado' : undefined}
          aria-current={i === actual ? 'step' : undefined}
        >
          <span>{i < actual ? <Icono nombre="listo" /> : i + 1}</span>
          {nombre}
        </li>
      ))}
    </ol>
  )
}
