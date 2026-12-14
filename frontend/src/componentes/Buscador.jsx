import Icono from './Icono.jsx'

export default function Buscador({ valor, alCambiar, etiqueta }) {
  return (
    <div className="buscador">
      <Icono nombre="buscar" />
      <input
        type="text"
        value={valor}
        onChange={(e) => alCambiar(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && alCambiar('')}
        placeholder={etiqueta}
        aria-label={etiqueta}
      />
      {valor && (
        <button
          type="button"
          className="boton-icono"
          aria-label="Borrar la búsqueda"
          title="Borrar la búsqueda"
          onClick={() => alCambiar('')}
        >
          <Icono nombre="quitar" />
        </button>
      )}
    </div>
  )
}
