// Trazos en una cuadrícula de 24. Son decorativos: el texto o la etiqueta del botón dice lo mismo.
const TRAZOS = {
  adelantar: 'M20 5v5h-5M20 10a8 8 0 1 0 0 5',
  alerta: 'M12 4l9 16H3zM12 10v4M12 17v.5',
  anterior: 'M6 5v14M19 5v14l-10-7z',
  ayuda:
    'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8M12 16.8v.2',
  buscar: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14M16 16l4.5 4.5',
  chat: 'M4 5h16v11H10l-5 4v-4H4z',
  copiar: 'M9 9h11v11H9zM15 9V4H4v11h5',
  descargar: 'M12 4v11M7 10.5l5 5 5-5M4 16v4h16v-4',
  documento: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  entrar: 'M9 5l7 7-7 7',
  enviar: 'M4 12h15M13 6l6 6-6 6',
  espera: 'M12 3a9 9 0 1 0 9 9M12 7v5l3 2',
  linea: 'M6 4v16M6 7h.01M11 7h9M6 12h.01M11 12h9M6 17h.01M11 17h6',
  listo: 'M5 12.5l4.5 4.5L19 7.5',
  pantalla: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  pausa: 'M8 5v14M16 5v14',
  quitar: 'M6 6l12 12M18 6L6 18',
  reproducir: 'M7 4.5v15l12.5-7.5z',
  retroceder: 'M4 5v5h5M4 10a8 8 0 1 1 0 5',
  rombo: 'M12 4l8 8-8 8-8-8z',
  siguiente: 'M18 5v14M5 5v14l10-7z',
  silencio: 'M4 9.5v5h4l5 4.5V5L8 9.5zM17 9.5l5 5M22 9.5l-5 5',
  sonido: 'M4 9.5v5h4l5 4.5V5L8 9.5zM16.5 9a4.5 4.5 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11',
  subir: 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4',
  texto: 'M4 6h16M4 11h16M4 16h10',
  video: 'M4 6h11v12H4zM15 10.5l5-3v9l-5-3',
  volver: 'M15 5l-7 7 7 7',
  voz: 'M12 4a3 3 0 0 1 3 3v4a3 3 0 0 1-6 0V7a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4',
}
const LLENOS = ['anterior', 'reproducir', 'rombo', 'siguiente']

export default function Icono({ nombre }) {
  return (
    <svg
      className={LLENOS.includes(nombre) ? 'icono icono-lleno' : 'icono'}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d={TRAZOS[nombre]} />
    </svg>
  )
}
