// Decisiones de la conversación por voz, sin pantalla ni red: qué orden dio la persona y qué se
// hace con una respuesta que quedó a medias.

import { soloPalabras } from '../utilidades/busqueda.js'

// Frases fijas de la app (se piden a la voz una sola vez por voz).
export const FRASE_PAUSA = 'Claro, le escucho.'
export const FRASE_RETOMAR = 'Le decía que'
export const FRASE_SIN_PENDIENTE = 'No tengo nada pendiente. ¿Qué quiere saber?'
export const FRASE_OLVIDAR = 'Listo, lo dejamos ahí.'
export const FRASE_OFERTA = '¿Quiere que siga con lo anterior?'
export const FRASE_SIN_INFO = 'Eso no lo encontré en el material de esta audiencia.'
export const MS_RELLENO = 700 // el relleno solo suena si la respuesta tarda más que esto

const ORDENES = {
  asentir: [
    'aja',
    'aha',
    'ok',
    'okay',
    'si',
    'ya',
    'mm',
    'mmm',
    'mhm',
    'vale',
    'entendido',
    'claro',
  ],
  pausa: [
    'espera',
    'espere',
    'espere un momento',
    'callese',
    'detengase',
    'espera un momento',
    'espera un segundo',
    'un momento',
    'un momentito',
    'para',
    'parate',
    'alto',
    'detente',
    'callate',
  ],
  retomar: [
    'sigue',
    'siga',
    'continue',
    'en que iba',
    'sigue con lo anterior',
    'continua',
    'continua con lo anterior',
    'en que ibas',
    'que me decias',
    'que me decia',
    'termina lo anterior',
    'retoma',
  ],
  olvidar: [
    'olvidalo',
    'olvidelo',
    'olvide eso',
    'dejelo asi',
    'olvida eso',
    'deja asi',
    'dejalo asi',
    'ya no',
    'no importa',
  ],
}

// "¡Espera, por favor!" cuenta como "espera".
const normalizar = (texto) => soloPalabras(texto ?? '').replace(/ por favor$/, '')

// Solo si la frase ENTERA es la orden; si no, es una pregunta ("¿para qué fue...?").
// Devuelve "asentir" | "pausa" | "retomar" | "olvidar" | "no" | null.
export function clasificarOrden(texto) {
  const n = normalizar(texto)
  if (!n) return null
  if (n === 'no') return 'no'
  for (const [orden, lista] of Object.entries(ORDENES)) if (lista.includes(n)) return orden
  return null
}

export function partirFrases(texto) {
  return String(texto)
    .replace(/\[\d+\]/g, '')
    .split(/(?<=[.!?:;])\s+/)
    .map((f) => f.trim())
    .filter((f) => f.length > 1)
}

// ---- charla: saludos y cortesías que no son sobre el caso ----
// Charla frecuente: se responde desde el navegador, sin ir al chat, con frases fijas (máximo 6 audios por voz).
export const RESPUESTAS_CHARLA = {
  escucha: 'Sí, le escucho.',
  saludo: 'Hola, ¿qué quiere saber de la audiencia?',
  gracias: 'De nada.',
  adios: 'Hasta luego.',
  capacidad:
    'Puedo buscar en la transcripción y en los documentos de esta audiencia, y decirle dónde sale cada cosa.',
  estado: 'Bien, gracias. ¿Qué quiere saber de la audiencia?',
}
const CATEGORIAS_CHARLA = {
  escucha: ['me escuchas', 'esta ahi', 'me oyes', 'me escucha', 'estas ahi'],
  capacidad: [
    'que puede hacer',
    'quien es usted',
    'que puedes hacer',
    'que sabes hacer',
    'en que me puedes ayudar',
    'como me puedes ayudar',
    'quien eres',
  ],
  estado: ['como esta', 'como estas', 'que tal'],
  saludo: ['hola', 'buenas', 'buenos dias', 'buenas tardes', 'buenas noches'],
  gracias: ['gracias', 'muchas gracias', 'ok gracias', 'perfecto', 'listo', 'genial'],
  adios: ['adios', 'hasta luego'],
}

// Devuelve la categoría de charla de la frase ENTERA, o null. Una o varias frases de charla seguidas
// cuentan; la categoría que manda es la primera en este orden de prioridad.
// "gracias, ¿y quién es Gloria?" NO es charla: tiene una pregunta sobre el caso.
export function categoriaCharla(texto) {
  const n = normalizar(texto)
  if (!n) return null
  const palabras = n.split(' ')
  const llegada = new Array(palabras.length + 1).fill(null) // categorías usadas para llegar a cada posición
  llegada[0] = []
  for (let i = 0; i < palabras.length; i++) {
    if (!llegada[i]) continue
    for (const [cat, frases] of Object.entries(CATEGORIAS_CHARLA)) {
      for (const frase of frases) {
        const trozo = frase.split(' ')
        if (palabras.slice(i, i + trozo.length).join(' ') === frase && !llegada[i + trozo.length])
          llegada[i + trozo.length] = [...llegada[i], cat]
      }
    }
  }
  const usadas = llegada[palabras.length]
  if (!usadas) return null
  return Object.keys(CATEGORIAS_CHARLA).find((c) => usadas.includes(c))
}
export const respuestaCharla = (texto) => {
  const c = categoriaCharla(texto)
  return c ? RESPUESTAS_CHARLA[c] : null
}

// Estos tipos de respuesta del chat nunca quedan como "pendiente" ni disparan la oferta.
export const tipoSinPendiente = (tipo) => tipo === 'charla' || tipo === 'nota'

// ---- estado del pendiente: { pendiente: null | P, oferta: boolean } ----
// P = { id, pregunta, respuesta, citas, frases, indice, ofrecido }
//   respuesta/frases son null mientras la respuesta sigue en camino (interrupción en "Pensando…").
export const estadoInicial = () => ({ pendiente: null, oferta: false })

// Interrumpieron mientras pensaba: la petición sigue en segundo plano y queda pendiente.
// Guarda el pendiente anterior (`previo`): si lo interrumpido resulta ser charla, se restituye.
export function interrumpirPensando(estado, id, pregunta) {
  return {
    pendiente: {
      id,
      pregunta,
      respuesta: null,
      citas: null,
      frases: null,
      indice: 0,
      ofrecido: false,
      previo: estado.pendiente || null,
    },
    oferta: false,
  }
}

// Interrumpieron mientras hablaba la frase `indice`: se guarda para retomarla desde su inicio.
// Máximo un pendiente: el más reciente. Si es el mismo que se estaba retomando, conserva `ofrecido`.
export function interrumpirHablando(estado, { id, pregunta, respuesta, citas, frases, indice }) {
  const mismo = estado.pendiente && estado.pendiente.id === id
  return {
    pendiente: {
      id,
      pregunta,
      respuesta,
      citas,
      frases,
      indice,
      ofrecido: mismo ? estado.pendiente.ofrecido : false,
    },
    oferta: false,
  }
}

// Llegó la respuesta de una pregunta interrumpida mientras pensaba. Si ya no es el pendiente, se ignora.
// Si era charla (o nota), no queda pendiente y vuelve el anterior, si lo había.
export function llegoRespuesta(estado, id, respuesta, citas, tipo) {
  const p = estado.pendiente
  if (!p || p.id !== id) return estado
  if (tipoSinPendiente(tipo)) return { pendiente: p.previo || null, oferta: false }
  return {
    ...estado,
    pendiente: { ...p, respuesta, citas, frases: partirFrases(respuesta), indice: 0, previo: null },
  }
}

export const olvidar = () => ({ pendiente: null, oferta: false })
export const cambiarAudiencia = estadoInicial

// Qué hacer con lo que dijo la persona. `cortoVoz`: ese turno empezó mientras la app hablaba o pensaba.
// accion: "ignorar" | "pausa" | "retomar_directo" | "retomar_con_intro" | "sin_pendiente"
//         | "olvidar" | "aun_pensando" | "pregunta"
export function decidir(estado, texto, { cortoVoz = false } = {}) {
  const p = estado.pendiente
  const n = normalizar(texto)
  const sinOferta = { ...estado, oferta: false }
  const reanudar = (accion) => {
    if (!p) return { accion: 'sin_pendiente', estado: sinOferta }
    if (!p.frases) return { accion: 'aun_pensando', estado: sinOferta }
    return { accion, estado: sinOferta }
  }
  if (!n) {
    // Ruido o texto vacío: si cortó la voz, se retoma solo; si no, no hay nada que hacer.
    return cortoVoz && p ? reanudar('retomar_directo') : { accion: 'ignorar', estado: sinOferta }
  }
  const orden = clasificarOrden(texto)
  if (estado.oferta && p) {
    if (n === 'si') return reanudar('retomar_con_intro') // solo justo después de la oferta
    if (n === 'no') return { accion: 'olvidar', estado: olvidar() }
  }
  switch (orden) {
    case 'asentir':
      return p ? reanudar('retomar_directo') : { accion: 'ignorar', estado: sinOferta }
    case 'pausa':
      return { accion: 'pausa', estado: sinOferta }
    case 'retomar':
      return reanudar('retomar_con_intro')
    case 'olvidar':
      return { accion: 'olvidar', estado: olvidar() }
    default:
      return { accion: 'pregunta', estado: sinOferta } // incluye "no" suelto: sin oferta no es una orden
  }
}

// Al terminar de responder una pregunta nueva: si queda pendiente, se ofrece UNA sola vez.
export function alTerminarRespuesta(estado) {
  const p = estado.pendiente
  if (!p || !p.frases || p.ofrecido) return { ofrecer: false, estado }
  return { ofrecer: true, estado: { pendiente: { ...p, ofrecido: true }, oferta: true } }
}
