import { USAR_PRUEBAS } from '../api/cliente.js'
import { NOMBRE_APP } from '../utilidades/textos.js'

// Dentro de una audiencia (`compacta`) solo queda el símbolo: el espacio es para el título.
export default function Cabecera({ compacta, children }) {
  return (
    <header className={compacta ? 'cabecera cabecera-compacta' : 'cabecera'}>
      <a className="logo" href="#/" title="Inicio">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 8v8M7.5 10v4M16.5 10v4M21 8v8" />
          <path className="logo-aguja" d="M12 3v18" />
        </svg>
        <span>{NOMBRE_APP}</span>
      </a>
      {children}
      {USAR_PRUEBAS && <span className="etiqueta-pruebas">Datos de prueba</span>}
    </header>
  )
}
