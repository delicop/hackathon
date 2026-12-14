import { useCallback, useEffect, useState } from 'react'
import { listarAudiencias, obtenerAudiencia } from '../api/cliente.js'
import { PASOS } from './textos.js'

const CONSULTA_MS = 5000

// Pide datos al montar. `funcion` debe ser una del cliente (no una flecha nueva en cada render).
// `reintentar` vuelve a mostrar la carga; `refrescar` pide de nuevo sin quitar lo que ya se ve.
export function useCarga(funcion, id) {
  const [resultado, setResultado] = useState({ datos: null, error: null })
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    let vigente = true
    funcion(id).then(
      (datos) => vigente && setResultado({ datos, error: null }),
      (error) => vigente && setResultado((previo) => ({ ...previo, error })),
    )
    return () => {
      vigente = false
    }
  }, [funcion, id, intento])

  const refrescar = useCallback(() => setIntento((n) => n + 1), [])
  const reintentar = useCallback(() => {
    setResultado({ datos: null, error: null })
    refrescar()
  }, [refrescar])
  return { ...resultado, reintentar, refrescar }
}

// La lista de audiencias. Se refresca sola mientras alguna se esté analizando.
export function useAudiencias() {
  const carga = useCarga(listarAudiencias)
  const { datos, refrescar } = carga
  const enCurso = datos?.audiencias.some((a) => PASOS.includes(a.estado)) ?? false

  useEffect(() => {
    if (!enCurso) return
    const reloj = setInterval(refrescar, CONSULTA_MS)
    return () => clearInterval(reloj)
  }, [enCurso, refrescar])
  return carga
}

// Consulta la audiencia cada 5 segundos hasta que quede en `lista` o `error`.
// `renovar` la vuelve a pedir una vez y la devuelve: sirve cuando vence `video_url`.
export function useAudiencia(id) {
  const [audiencia, setAudiencia] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let vigente = true
    let temporizador
    async function consultar() {
      try {
        const datos = await obtenerAudiencia(id)
        if (!vigente) return
        setAudiencia(datos)
        setError(null)
        if (datos.estado === 'lista' || datos.estado === 'error') return
      } catch (e) {
        if (!vigente) return
        setError(e)
        if (e.codigo === 'NO_ENCONTRADA') return
      }
      temporizador = setTimeout(consultar, CONSULTA_MS)
    }
    consultar()
    return () => {
      vigente = false
      clearTimeout(temporizador)
    }
  }, [id])

  const renovar = useCallback(async () => {
    const datos = await obtenerAudiencia(id)
    setAudiencia(datos)
    return datos
  }, [id])
  return { audiencia, error, renovar }
}
