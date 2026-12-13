// Lo que se muestra mientras llegan los datos o si fallan.
export default function Carga({ error, reintentar }) {
  if (!error) {
    return (
      <p className="aviso" role="status">
        Cargando...
      </p>
    )
  }
  return (
    <div className="aviso aviso-error" role="alert">
      <p>{error.message}</p>
      {reintentar && (
        <button type="button" className="boton" onClick={reintentar}>
          Reintentar
        </button>
      )}
    </div>
  )
}
