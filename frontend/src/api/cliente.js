// Una función por cada ruta de CONTRATO_API.md.
// Con VITE_USAR_PRUEBAS=true responden los JSON de ./pruebas; si no, la API real.
import { ErrorApi } from './errores.js'
import * as pruebas from './pruebas/index.js'

export const USAR_PRUEBAS = import.meta.env.VITE_USAR_PRUEBAS === 'true'

const URL_BASE = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '')
// La ruta más lenta es el chat, que responde en menos de 25 segundos.
const ESPERA_MAXIMA_MS = 30_000

// `senal` (AbortSignal) cancela la petición: quien la cancela recibe el código CANCELADA.
async function pedir(metodo, ruta, cuerpo, { ms = ESPERA_MAXIMA_MS, senal } = {}) {
  if (!URL_BASE) {
    throw new ErrorApi('SIN_CONFIGURAR', 'Falta configurar la dirección de la API (VITE_API_URL).')
  }
  let respuesta
  try {
    respuesta = await fetch(URL_BASE + ruta, {
      method: metodo,
      headers: cuerpo && { 'Content-Type': 'application/json' },
      body: cuerpo && JSON.stringify(cuerpo),
      signal: AbortSignal.any([AbortSignal.timeout(ms), ...(senal ? [senal] : [])]),
    })
  } catch (e) {
    if (senal?.aborted) throw new ErrorApi('CANCELADA', 'Se canceló la solicitud.')
    throw new ErrorApi(
      'SIN_CONEXION',
      e.name === 'TimeoutError'
        ? 'El servidor tardó demasiado en responder.'
        : 'No se pudo conectar con el servidor.',
    )
  }
  const datos = await respuesta.json().catch(() => null)
  // El límite diario trae su mensaje; el de solicitudes por segundo llega sin él.
  if (respuesta.status === 429 && !datos?.error) {
    throw new ErrorApi('LIMITE_DE_USO', 'Hay muchas solicitudes seguidas. Espere unos segundos.')
  }
  if (!respuesta.ok || !datos) {
    throw new ErrorApi(
      datos?.error?.codigo ?? 'ERROR_INTERNO',
      datos?.error?.mensaje ?? `El servidor respondió algo inesperado (HTTP ${respuesta.status}).`,
    )
  }
  return datos
}

// El servidor atiende pocas solicitudes a la vez, entre todas las personas: abrir una audiencia pide
// siete cosas, y van de a cuatro.
let libres = 4
const enEspera = []
async function porTurnos(tarea) {
  if (libres > 0) libres--
  else await new Promise((resolver) => enEspera.push(resolver))
  try {
    return await tarea()
  } finally {
    if (enEspera.length > 0) enEspera.shift()()
    else libres++
  }
}

// Las lecturas se repiten una vez si el fallo parece pasajero. Lo que escribe o cuesta, nunca.
const PASAJEROS = ['SIN_CONEXION', 'ERROR_INTERNO', 'LIMITE_DE_USO']
async function leer(ruta) {
  const intentar = () => porTurnos(() => pedir('GET', ruta))
  try {
    return await intentar()
  } catch (e) {
    if (!PASAJEROS.includes(e.codigo)) throw e
    await new Promise((resolver) => setTimeout(resolver, 1000))
    return intentar()
  }
}

const rutaDe = (id) => `/audiencias/${encodeURIComponent(id)}`

const reales = {
  crearAudiencia: (solicitud) => pedir('POST', '/audiencias', solicitud),
  procesar: (id) => pedir('POST', `${rutaDe(id)}/procesar`),
  listarAudiencias: () => leer('/audiencias'),
  obtenerAudiencia: (id) => leer(rutaDe(id)),
  obtenerHechos: (id) => leer(`${rutaDe(id)}/hechos`),
  obtenerDiferencias: (id) => leer(`${rutaDe(id)}/diferencias`),
  obtenerTurnos: (id) => leer(`${rutaDe(id)}/turnos`),
  obtenerEnfoque: (id) => leer(`${rutaDe(id)}/enfoque`),
  obtenerResumen: (id) => leer(`${rutaDe(id)}/resumen`),
  obtenerMomentos: (id) => leer(`${rutaDe(id)}/momentos`),
  // `historial`: los últimos turnos, [{ pregunta, respuesta }], para entender "¿y quién más?".
  preguntar: (id, pregunta, historial = [], senal) =>
    pedir('POST', `${rutaDe(id)}/preguntas`, { pregunta, historial }, { senal }),
  obtenerNotas: (id) => leer(`${rutaDe(id)}/notas`),
  crearNota: (id, nota) => pedir('POST', `${rutaDe(id)}/notas`, nota),
  borrarNota: (id, notaId) =>
    pedir('POST', `${rutaDe(id)}/notas/${encodeURIComponent(notaId)}/borrar`),
  // El enlace vence en una hora: se pide en cada descarga.
  pedirInforme: (id, preparadoPor) =>
    pedir('POST', `${rutaDe(id)}/informe`, preparadoPor ? { preparado_por: preparadoPor } : {}),
  // La voz: `hablar` devuelve { audio_base64 } en mp3 y `escuchar` recibe un clip webm de hasta 30 s.
  hablar: (texto, voz, senal) =>
    pedir('POST', '/voz/hablar', { texto, voz }, { ms: 10_000, senal }),
  escuchar: (audioBase64, senal) =>
    pedir(
      'POST',
      '/voz/escuchar',
      { audio_base64: audioBase64, formato: 'webm' },
      { ms: 15_000, senal },
    ),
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
  obtenerResumen,
  obtenerMomentos,
  preguntar,
  obtenerNotas,
  crearNota,
  borrarNota,
  pedirInforme,
  hablar,
  escuchar,
  subirArchivo,
} = USAR_PRUEBAS ? pruebas : reales
