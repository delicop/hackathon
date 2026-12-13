// Una función por cada ruta de CONTRATO_API.md.
// Con VITE_USAR_PRUEBAS=true responden los JSON de ./pruebas; si no, la API real.
import { ErrorApi } from './errores.js'
import * as pruebas from './pruebas/index.js'

export const USAR_PRUEBAS = import.meta.env.VITE_USAR_PRUEBAS === 'true'

const URL_BASE = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '')
// La ruta más lenta es el chat, que responde en menos de 25 segundos.
const ESPERA_MAXIMA_MS = 30_000

async function pedir(metodo, ruta, cuerpo) {
  if (!URL_BASE) {
    throw new ErrorApi('SIN_CONFIGURAR', 'Falta configurar la dirección de la API (VITE_API_URL).')
  }
  let respuesta
  try {
    respuesta = await fetch(URL_BASE + ruta, {
      method: metodo,
      headers: cuerpo && { 'Content-Type': 'application/json' },
      body: cuerpo && JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
    })
  } catch (e) {
    throw new ErrorApi(
      'SIN_CONEXION',
      e.name === 'TimeoutError'
        ? 'El servidor tardó demasiado en responder.'
        : 'No se pudo conectar con el servidor.',
    )
  }
  const datos = await respuesta.json().catch(() => null)
  if (!respuesta.ok || !datos) {
    throw new ErrorApi(
      datos?.error?.codigo ?? 'ERROR_INTERNO',
      datos?.error?.mensaje ?? `El servidor respondió algo inesperado (HTTP ${respuesta.status}).`,
    )
  }
  return datos
}

const rutaDe = (id) => `/audiencias/${encodeURIComponent(id)}`

const reales = {
  crearAudiencia: (solicitud) => pedir('POST', '/audiencias', solicitud),
  procesar: (id) => pedir('POST', `${rutaDe(id)}/procesar`),
  listarAudiencias: () => pedir('GET', '/audiencias'),
  obtenerAudiencia: (id) => pedir('GET', rutaDe(id)),
  obtenerHechos: (id) => pedir('GET', `${rutaDe(id)}/hechos`),
  obtenerDiferencias: (id) => pedir('GET', `${rutaDe(id)}/diferencias`),
  obtenerTurnos: (id) => pedir('GET', `${rutaDe(id)}/turnos`),
  obtenerEnfoque: (id) => pedir('GET', `${rutaDe(id)}/enfoque`),
  preguntar: (id, pregunta) => pedir('POST', `${rutaDe(id)}/preguntas`, { pregunta }),
  subirArchivo: subirAS3,
}

// Sube directo a S3. Usa XMLHttpRequest porque fetch no informa el progreso de subida.
// `alProgresar` recibe un número de 0 a 1. `senal` (AbortSignal) cancela la subida.
function subirAS3(url, encabezados, archivo, alProgresar, senal) {
  return new Promise((resolver, rechazar) => {
    const fallar = (detalle) =>
      rechazar(new ErrorApi('SUBIDA_FALLIDA', `No se pudo subir ${archivo.name} (${detalle}).`))
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    for (const [nombre, valor] of Object.entries(encabezados)) xhr.setRequestHeader(nombre, valor)
    xhr.upload.onprogress = (e) => e.lengthComputable && alProgresar(e.loaded / e.total)
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolver() : fallar(`HTTP ${xhr.status}`)
    xhr.onerror = () => fallar('se perdió la conexión')
    xhr.onabort = () => fallar('cancelada')
    senal?.addEventListener('abort', () => xhr.abort())
    xhr.send(archivo)
  })
}

export const {
  crearAudiencia,
  procesar,
  listarAudiencias,
  obtenerAudiencia,
  obtenerHechos,
  obtenerDiferencias,
  obtenerTurnos,
  obtenerEnfoque,
  preguntar,
  subirArchivo,
} = USAR_PRUEBAS ? pruebas : reales
