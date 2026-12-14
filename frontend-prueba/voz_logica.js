"use strict";
// Decisiones de la conversación por voz como funciones puras (sin DOM ni red).
// Se prueban con: node pruebas_voz.js

// Frases fijas de la app (se piden a la voz una sola vez por voz).
const FRASE_PAUSA = "Claro, te escucho.";
const FRASE_RETOMAR = "Te decía que";
const FRASE_SIN_PENDIENTE = "No tengo nada pendiente. ¿Qué quieres saber?";
const FRASE_OLVIDAR = "Listo, lo dejamos ahí.";
const FRASE_OFERTA = "¿Quieres que siga con lo anterior?";
const FRASE_SIN_INFO_VOZ = "Eso no lo encontré en el material de esta audiencia."; // en pantalla va el texto fijo del servidor
const MS_RELLENO = 700; // el relleno solo suena si la respuesta tarda más que esto
const SEGUNDOS_PREVIOS_MOMENTO = 8; // salto de respaldo si no se encuentra la pregunta en los turnos
const TOPE_PREGUNTA_SEG = 60;

const ORDENES = {
  asentir: ["aja", "aha", "ok", "okay", "si", "ya", "mm", "mmm", "mhm", "vale", "entendido", "claro"],
  pausa: ["espera", "espera un momento", "espera un segundo", "un momento", "un momentito", "para", "parate", "alto", "detente", "callate"],
  retomar: ["sigue", "sigue con lo anterior", "continua", "continua con lo anterior", "en que ibas", "que me decias", "termina lo anterior", "retoma"],
  olvidar: ["olvidalo", "olvida eso", "deja asi", "dejalo asi", "ya no", "no importa"],
};

// Minúsculas, sin tildes ni signos, espacios simples, sin "por favor" final.
function normalizar(texto) {
  return String(texto || "")
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9ñ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/ por favor$/, "");
}

// Solo si la frase ENTERA es la orden; si no, es una pregunta ("¿para qué fue...?").
// Devuelve "asentir" | "pausa" | "retomar" | "olvidar" | "no" | null.
function clasificarOrden(texto) {
  const n = normalizar(texto);
  if (!n) return null;
  if (n === "no") return "no";
  for (const [orden, lista] of Object.entries(ORDENES)) if (lista.includes(n)) return orden;
  return null;
}

function partirFrases(texto) {
  return String(texto).replace(/\[\d+\]/g, "").split(/(?<=[.!?:;])\s+/).map((f) => f.trim()).filter((f) => f.length > 1);
}

// ---- charla: saludos y cortesías que no son sobre el caso ----
// Charla frecuente: se responde desde el navegador, sin ir al chat, con frases fijas (máximo 6 audios por voz).
const RESPUESTAS_CHARLA = {
  escucha: "Sí, te escucho.",
  saludo: "Hola, ¿qué quieres saber de la audiencia?",
  gracias: "De nada.",
  adios: "Hasta luego.",
  capacidad: "Puedo buscar en la transcripción y en los documentos de esta audiencia, y decirte dónde sale cada cosa.",
  estado: "Bien, gracias. ¿Qué quieres saber de la audiencia?",
};
const CATEGORIAS_CHARLA = {
  escucha: ["me escuchas", "me oyes", "me escucha", "estas ahi"],
  capacidad: ["que puedes hacer", "que sabes hacer", "en que me puedes ayudar", "como me puedes ayudar", "quien eres"],
  estado: ["como estas", "que tal"],
  saludo: ["hola", "buenas", "buenos dias", "buenas tardes", "buenas noches"],
  gracias: ["gracias", "muchas gracias", "ok gracias", "perfecto", "listo", "genial"],
  adios: ["adios", "hasta luego"],
};
const FRASES_CHARLA = Object.values(RESPUESTAS_CHARLA); // las que se precargan (6)

// Devuelve la categoría de charla de la frase ENTERA, o null. Una o varias frases de charla seguidas
// cuentan; la categoría que manda es la primera en este orden de prioridad.
// "gracias, ¿y quién es Gloria?" NO es charla: tiene una pregunta sobre el caso.
function categoriaCharla(texto) {
  const n = normalizar(texto);
  if (!n) return null;
  const palabras = n.split(" ");
  const llegada = new Array(palabras.length + 1).fill(null); // categorías usadas para llegar a cada posición
  llegada[0] = [];
  for (let i = 0; i < palabras.length; i++) {
    if (!llegada[i]) continue;
    for (const [cat, frases] of Object.entries(CATEGORIAS_CHARLA)) {
      for (const frase of frases) {
        const trozo = frase.split(" ");
        if (palabras.slice(i, i + trozo.length).join(" ") === frase && !llegada[i + trozo.length]) llegada[i + trozo.length] = [...llegada[i], cat];
      }
    }
  }
  const usadas = llegada[palabras.length];
  if (!usadas) return null;
  return Object.keys(CATEGORIAS_CHARLA).find((c) => usadas.includes(c));
}
const esCharla = (texto) => categoriaCharla(texto) !== null;
const respuestaCharla = (texto) => { const c = categoriaCharla(texto); return c ? RESPUESTAS_CHARLA[c] : null; };

// Cuánto esperar antes de poner el relleno ("Déjame revisar…"): null = nunca (es charla).
const esperaRelleno = (texto) => (esCharla(texto) ? null : MS_RELLENO);

// Estos tipos de respuesta del chat nunca quedan como "pendiente" ni disparan la oferta.
const tipoSinPendiente = (tipo) => tipo === "charla" || tipo === "nota";

// ---- fin de turno: cuánto silencio hace falta para dar por terminada la frase ----
const MS_SILENCIO_BASE = 700, MS_SILENCIO_CORTO = 500, MS_SILENCIO_COLGANTE = 1500, MS_SILENCIO_SIN_TEXTO = 1000;
const PALABRAS_COLGANTES = ["y", "e", "o", "u", "de", "del", "que", "pero", "entonces", "porque", "pues", "como", "con", "para", "por",
  "a", "al", "en", "la", "el", "los", "las", "un", "una", "mi", "su", "sobre", "si", "cuando", "donde", "quien", "cual", "aunque", "ni", "me", "se", "lo"];

// parcial: texto parcial de la transcripción en vivo ("" si todavía no hay). Si no hay transcripción en vivo
// (tieneTexto=false) no se puede saber si la frase terminó: se usa un valor intermedio.
function silencioNecesario(parcial, { tieneTexto = true } = {}) {
  if (!tieneTexto) return MS_SILENCIO_SIN_TEXTO;
  const n = normalizar(parcial);
  if (!n) return MS_SILENCIO_BASE;
  if (esCharla(parcial) || (clasificarOrden(parcial) !== null && clasificarOrden(parcial) !== "no")) return MS_SILENCIO_CORTO;
  const ultima = n.split(" ").pop();
  if (PALABRAS_COLGANTES.includes(ultima)) return MS_SILENCIO_COLGANTE; // sigue pensando
  return MS_SILENCIO_BASE;
}

// ---- momentos a revisar: dónde empezar para oír la pregunta ----
function contienePregunta(textoTurno, pregunta) {
  const t = normalizar(textoTurno), q = normalizar(pregunta);
  if (!q) return false;
  if (t.includes(q)) return true;
  const palabras = q.split(" ");
  return palabras.length >= 4 && t.includes(palabras.slice(0, 6).join(" ")); // la cita puede seguir en el turno siguiente
}

// m.inicio_seg es el segundo exacto de la respuesta; la pregunta pudo empezar hasta 40 s antes.
// Busca el turno anterior de OTRO hablante que contiene la pregunta (tope 60 s); si no, 8 s antes.
function inicioDePregunta(turnos, m) {
  const respaldo = Math.max(0, m.inicio_seg - SEGUNDOS_PREVIOS_MOMENTO);
  for (let i = (turnos || []).length - 1; i >= 0; i--) {
    const t = turnos[i];
    if (t.inicio_seg > m.inicio_seg) continue;
    if (m.inicio_seg - t.inicio_seg > TOPE_PREGUNTA_SEG) break;
    const otroHablante = t.hablante_id == null || m.hablante_id == null || t.hablante_id !== m.hablante_id;
    if (otroHablante && contienePregunta(t.texto, m.pregunta)) return t.inicio_seg;
  }
  return respaldo;
}

// ---- estado del pendiente: { pendiente: null | P, oferta: boolean } ----
// P = { id, pregunta, respuesta, citas, frases, indice, ofrecido }
//   respuesta/frases son null mientras la respuesta sigue en camino (interrupción en "Pensando…").
const estadoInicial = () => ({ pendiente: null, oferta: false });

// Interrumpieron mientras pensaba: la petición sigue en segundo plano y queda pendiente.
// Guarda el pendiente anterior (`previo`): si lo interrumpido resulta ser charla, se restituye.
function interrumpirPensando(estado, id, pregunta) {
  return { pendiente: { id, pregunta, respuesta: null, citas: null, frases: null, indice: 0, ofrecido: false, previo: estado.pendiente || null }, oferta: false };
}

// Interrumpieron mientras hablaba la frase `indice`: se guarda para retomarla desde su inicio.
// Máximo un pendiente: el más reciente. Si es el mismo que se estaba retomando, conserva `ofrecido`.
function interrumpirHablando(estado, { id, pregunta, respuesta, citas, frases, indice }) {
  const mismo = estado.pendiente && estado.pendiente.id === id;
  return { pendiente: { id, pregunta, respuesta, citas, frases, indice, ofrecido: mismo ? estado.pendiente.ofrecido : false }, oferta: false };
}

// Llegó la respuesta de una pregunta interrumpida mientras pensaba. Si ya no es el pendiente, se ignora.
// Si era charla (o nota), no queda pendiente y vuelve el anterior, si lo había.
function llegoRespuesta(estado, id, respuesta, citas, tipo) {
  const p = estado.pendiente;
  if (!p || p.id !== id) return estado;
  if (tipoSinPendiente(tipo)) return { pendiente: p.previo || null, oferta: false };
  return { ...estado, pendiente: { ...p, respuesta, citas, frases: partirFrases(respuesta), indice: 0, previo: null } };
}

const olvidar = (estado) => ({ pendiente: null, oferta: false });
const cambiarAudiencia = estadoInicial;

// Qué hacer con lo que dijo la persona. `cortoVoz`: ese turno empezó mientras la app hablaba o pensaba.
// accion: "ignorar" | "pausa" | "retomar_directo" | "retomar_con_intro" | "sin_pendiente"
//         | "olvidar" | "aun_pensando" | "pregunta"
function decidir(estado, texto, { cortoVoz = false } = {}) {
  const p = estado.pendiente;
  const n = normalizar(texto);
  const sinOferta = { ...estado, oferta: false };
  const reanudar = (accion) => {
    if (!p) return { accion: "sin_pendiente", estado: sinOferta };
    if (!p.frases) return { accion: "aun_pensando", estado: sinOferta };
    return { accion, estado: sinOferta };
  };
  if (!n) {
    // Ruido o texto vacío: si cortó la voz, se retoma solo; si no, no hay nada que hacer.
    return cortoVoz && p ? reanudar("retomar_directo") : { accion: "ignorar", estado: sinOferta };
  }
  const orden = clasificarOrden(texto);
  if (estado.oferta && p) {
    if (n === "si") return reanudar("retomar_con_intro"); // solo justo después de la oferta
    if (n === "no") return { accion: "olvidar", estado: olvidar(estado) };
  }
  switch (orden) {
    case "asentir": return p ? reanudar("retomar_directo") : { accion: "ignorar", estado: sinOferta };
    case "pausa": return { accion: "pausa", estado: sinOferta };
    case "retomar": return reanudar("retomar_con_intro");
    case "olvidar": return { accion: "olvidar", estado: olvidar(estado) };
    default: return { accion: "pregunta", estado: sinOferta }; // incluye "no" suelto: sin oferta no es una orden
  }
}

// Al terminar de responder una pregunta nueva: si queda pendiente, se ofrece UNA sola vez.
function alTerminarRespuesta(estado) {
  const p = estado.pendiente;
  if (!p || !p.frases || p.ofrecido) return { ofrecer: false, estado };
  return { ofrecer: true, estado: { pendiente: { ...p, ofrecido: true }, oferta: true } };
}

const exportado = {
  FRASE_PAUSA, FRASE_RETOMAR, FRASE_SIN_PENDIENTE, FRASE_OLVIDAR, FRASE_OFERTA, FRASE_SIN_INFO_VOZ, MS_RELLENO,
  RESPUESTAS_CHARLA, FRASES_CHARLA, categoriaCharla, respuestaCharla, silencioNecesario, MS_SILENCIO_BASE, MS_SILENCIO_CORTO, MS_SILENCIO_COLGANTE, MS_SILENCIO_SIN_TEXTO,
  esCharla, esperaRelleno, tipoSinPendiente, contienePregunta, inicioDePregunta,
  normalizar, clasificarOrden, partirFrases, estadoInicial, interrumpirPensando, interrumpirHablando,
  llegoRespuesta, olvidar, cambiarAudiencia, decidir, alTerminarRespuesta,
};
if (typeof module !== "undefined" && module.exports) module.exports = exportado;
else Object.assign(globalThis, exportado);
