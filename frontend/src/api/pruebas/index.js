// Imita la API en memoria con los JSON de esta carpeta. Al recargar la página se borra lo subido.
// Los textos salen del caso real: los tiempos, de la transcripción; las diferencias, de la sentencia.
import { ErrorApi } from '../errores.js'
import muestra from './audiencia.json'
import diferencias from './diferencias.json'
import enfoque from './enfoque.json'
import hechos from './hechos.json'
import momentos from './momentos.json'
import respuesta from './respuesta.json'
import resumen from './resumen.json'
import turnos from './turnos.json'

const ESPERA_MS = 500
const ESTADO_MS = 5000
const ESTADOS = ['transcribiendo', 'extrayendo', 'indexando']

const esperar = (ms = ESPERA_MS) => new Promise((resolver) => setTimeout(resolver, ms))

// El video no está en el repositorio: cada quien apunta al suyo en .env.local.
const audiencias = new Map([
  [muestra.audiencia_id, { ...muestra, video_url: import.meta.env.VITE_VIDEO_PRUEBAS || null }],
])
const procesadasEn = new Map()
const notas = new Map() // id de la audiencia -> sus notas
let notasCreadas = 0

function leer(id) {
  const audiencia = audiencias.get(id)
  if (!audiencia) throw new ErrorApi('NO_ENCONTRADA', 'La audiencia no existe')
  if (!procesadasEn.has(id)) return audiencia
  const estado = ESTADOS[Math.floor((Date.now() - procesadasEn.get(id)) / ESTADO_MS)] ?? 'lista'
  if (estado !== 'lista') return { ...audiencia, estado }
  const { duracion_seg, hablantes, totales } = muestra
  return { ...audiencia, estado, duracion_seg, hablantes, totales }
}

async function siEstaLista(id, datos) {
  await esperar()
  if (leer(id).estado !== 'lista') {
    throw new ErrorApi('NO_LISTA', 'La audiencia todavía no está lista')
  }
  return datos
}

export async function crearAudiencia({ titulo, video, documentos = [], desfase_seg = 0 }) {
  await esperar()
  const id = `aud_prueba_${audiencias.size + 1}`
  audiencias.set(id, {
    audiencia_id: id,
    titulo,
    estado: 'creada',
    mensaje_error: null,
    creada_en: new Date().toISOString(),
    duracion_seg: null,
    desfase_seg,
    video_url: null,
    hablantes: null,
    documentos,
    totales: null,
  })
  const enlace = (nombre, tipo) => ({
    url: `prueba:${id}/${nombre}`,
    metodo: 'PUT',
    encabezados: { 'Content-Type': tipo },
  })
  return {
    audiencia_id: id,
    subida_video: enlace(video.nombre, video.tipo),
    subida_documentos: documentos.map(({ nombre }) => ({
      nombre,
      ...enlace(nombre, 'application/pdf'),
    })),
  }
}

export async function subirArchivo(url, encabezados, archivo, alProgresar, senal) {
  for (let paso = 1; paso <= 10; paso++) {
    await esperar(100)
    if (senal?.aborted) throw new ErrorApi('SUBIDA_FALLIDA', `No se pudo subir ${archivo.name}.`)
    alProgresar(paso / 10)
  }
  if (encabezados['Content-Type'].startsWith('video/')) {
    const id = url.slice('prueba:'.length).split('/')[0]
    audiencias.get(id).video_url = URL.createObjectURL(archivo)
  }
}

export async function procesar(id) {
  await esperar()
  leer(id)
  if (!procesadasEn.has(id)) procesadasEn.set(id, Date.now())
  return { audiencia_id: id, estado: leer(id).estado }
}

export async function listarAudiencias() {
  await esperar()
  return {
    audiencias: [...audiencias.keys()].reverse().map((id) => {
      const { audiencia_id, titulo, estado, creada_en } = leer(id)
      return { audiencia_id, titulo, estado, creada_en }
    }),
  }
}

export async function obtenerAudiencia(id) {
  await esperar()
  return leer(id)
}

export const obtenerHechos = (id) => siEstaLista(id, hechos)
export const obtenerDiferencias = (id) => siEstaLista(id, diferencias)
export const obtenerTurnos = (id) => siEstaLista(id, turnos)
export const obtenerEnfoque = (id) => siEstaLista(id, enfoque)
export const obtenerResumen = (id) => siEstaLista(id, resumen)
export const obtenerMomentos = (id) => siEstaLista(id, momentos)
export const obtenerNotas = (id) => siEstaLista(id, { notas: notas.get(id) ?? [] })

export async function crearNota(id, { texto, inicio_seg = null }) {
  const nota = {
    nota_id: `n_${++notasCreadas}`,
    texto,
    inicio_seg,
    creada_en: new Date().toISOString(),
  }
  await siEstaLista(id)
  notas.set(id, [...(notas.get(id) ?? []), nota])
  return nota
}

export async function borrarNota(id, notaId) {
  await siEstaLista(id)
  notas.set(
    id,
    notas.get(id).filter((n) => n.nota_id !== notaId),
  )
  return { nota_id: notaId }
}

async function soloConServidor() {
  await esperar()
  throw new ErrorApi('SIN_DATOS', 'Esto solo funciona con el servidor conectado.')
}
export { soloConServidor as pedirInforme, soloConServidor as hablar, soloConServidor as escuchar }

// Devuelve la misma respuesta a cualquier pregunta, salvo que se le pida anotar algo.
export async function preguntar(id, pregunta) {
  await esperar(1500)
  if (!/^anota /i.test(pregunta)) return siEstaLista(id, respuesta)
  const nota_agregada = await crearNota(id, { texto: pregunta.replace(/^anota (que )?/i, '') })
  return { tipo: 'nota', respuesta: 'Listo, guardé la nota.', citas: [], nota_agregada }
}
