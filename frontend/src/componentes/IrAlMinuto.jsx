import Icono from './Icono.jsx'
import Minuto from './Minuto.jsx'

// El botón que lleva el video a un momento. Es el mismo en todas las ventanas.
export default function IrAlMinuto({ segundo, desfase, irA }) {
  return (
    <button
      type="button"
      className="ir-al-minuto"
      title="Oír en el video"
      onClick={() => irA(segundo)}
    >
      <Icono nombre="reproducir" />
      <Minuto segundo={segundo} desfase={desfase} />
    </button>
  )
}
