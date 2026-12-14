import { useState } from 'react'
import { useSeguirActual } from '../utilidades/seguimiento.js'
import {
  DETALLE_TIPOS,
  TIPOS,
  TIPOS_PLURAL,
  nombreHablante,
  sinAtribucion,
} from '../utilidades/textos.js'
import { aTexto, indiceActual } from '../utilidades/tiempo.js'
import BotonCopiar from './BotonCopiar.jsx'
import Buscador from './Buscador.jsx'
import Carga from './Carga.jsx'
import Hablante from './Hablante.jsx'
import Icono from './Icono.jsx'
import Minuto from './Minuto.jsx'
import Resaltado from './Resaltado.jsx'

// `hechos` son los que pasan el filtro; `carga` trae todos.
// `filtro` es { tipo, busqueda } y también decide qué marcas se ven en la regla.
// Cada hecho es un renglón. La cita y lo demás se ven en el que está sonando, o en todos si se
// piden las citas o se busca una palabra.
export default function LineaDeTiempo(props) {
  const { carga, hechos, filtro, setFiltro, diferencias, verDiferencia } = props
  const { titulo, hablantes, desfase, segundo, visible, irA } = props
  const [conCitas, setConCitas] = useState(false)
  // Si varios hechos empiezan en el mismo segundo, se resaltan todos.
  const inicioActual = hechos[indiceActual(hechos, segundo)]?.inicio_seg
  const lista = useSeguirActual(inicioActual, visible)

  if (!carga.datos) return <Carga error={carga.error} reintentar={carga.reintentar} />
  const todos = carga.datos.hechos
  if (todos.length === 0) {
    return <p className="aviso">No se encontraron hechos en esta audiencia.</p>
  }

  const botones = [
    { tipo: null, nombre: 'Todos', total: todos.length },
    ...Object.entries(TIPOS_PLURAL).map(([tipo, nombre]) => ({
      tipo,
      nombre,
      total: todos.filter((h) => h.tipo === tipo).length,
    })),
  ]

  return (
    <>
      <div className="herramientas">
        <Buscador
          valor={filtro.busqueda}
          alCambiar={(busqueda) => setFiltro({ ...filtro, busqueda })}
          etiqueta="Buscar en los hechos"
        />
        <label className="casilla">
          <input
            type="checkbox"
            checked={conCitas}
            onChange={(e) => setConCitas(e.target.checked)}
          />
          Mostrar las citas
        </label>
        <div className="filtros" role="group" aria-label="Filtrar por tipo">
          {botones.map(({ tipo, nombre, total }) => (
            <button
              key={nombre}
              type="button"
              className={tipo ? `tipo-${tipo}` : undefined}
              title={DETALLE_TIPOS[tipo]}
              aria-pressed={filtro.tipo === tipo}
              onClick={() => setFiltro({ ...filtro, tipo })}
            >
              {tipo && <i className="senal" />}
              {nombre} <span>{total}</span>
            </button>
          ))}
        </div>
      </div>

      {hechos.length === 0 && (
        <div className="aviso">
          <p>Ningún hecho coincide con la búsqueda.</p>
          <button
            type="button"
            className="boton"
            onClick={() => setFiltro({ tipo: null, busqueda: '' })}
          >
            Ver todos los hechos
          </button>
        </div>
      )}
      <ol className="desplazable hechos" {...lista}>
        {hechos.map((h, i) => {
          const esActual = h.inicio_seg === inicioActual
          const buscando = filtro.busqueda.trim() !== ''
          const abierto = esActual || conCitas || buscando
          const diferencia = diferencias.find((d) => d.hecho_id === h.hecho_id)
          const nombre = nombreHablante(h.hablante_id, hablantes)
          return (
            <li
              key={h.hecho_id}
              className={`hecho tipo-${h.tipo}`}
              aria-current={esActual || undefined}
            >
              <Hablante actual={h} anterior={hechos[i - 1]} hablantes={hablantes} segun />
              <button type="button" className="hecho-ir" onClick={() => irA(h.inicio_seg)}>
                <Minuto segundo={h.inicio_seg} />
                <i className="senal" title={TIPOS[h.tipo]} />
                <span>
                  <span className="resaltable">
                    <Resaltado
                      texto={nombre && !buscando ? sinAtribucion(h.texto) : h.texto}
                      busqueda={filtro.busqueda}
                    />
                  </span>
                  {diferencia && !abierto && (
                    <span className="con-diferencia" title="Tiene una diferencia a revisar">
                      <Icono nombre="rombo" />
                    </span>
                  )}
                </span>
              </button>
              {abierto && (
                <div className="hecho-detalle">
                  <q>
                    <Resaltado texto={h.cita} busqueda={filtro.busqueda} />
                  </q>
                  <div>
                    <span className="tipo">{TIPOS[h.tipo] ?? h.tipo}</span>
                    {desfase > 0 && (
                      <span>{aTexto(h.inicio_seg + desfase)} en el video original</span>
                    )}
                    {diferencia && (
                      <button
                        type="button"
                        className="enlace"
                        onClick={() => verDiferencia(diferencia.diferencia_id)}
                      >
                        <Icono nombre="rombo" /> Ver diferencia
                      </button>
                    )}
                    <BotonCopiar
                      etiqueta="Copiar la cita con su minuto"
                      texto={textoDeCita(h, nombre, desfase, titulo)}
                    />
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </>
  )
}

// Lista para pegar en un escrito: la cita, quién la dijo y dónde comprobarla.
function textoDeCita({ cita, inicio_seg }, nombre, desfase, titulo) {
  const minuto = aTexto(inicio_seg + desfase)
  const donde = desfase > 0 ? `minuto ${minuto} del video original` : `minuto ${minuto}`
  return `“${cita}” (${[nombre, donde, titulo].filter(Boolean).join(', ')})`
}
