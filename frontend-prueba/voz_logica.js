"use strict";
// Decisiones de la conversación por voz como funciones puras (sin DOM ni red).
// Se prueban con: node pruebas_voz.js

// Frases fijas de la app (se piden a la voz una sola vez por voz).
const FRASE_PAUSA = "Claro, te escucho.";
const FRASE_RETOMAR = "Te decía que";
const FRASE_SIN_PENDIENTE = "No tengo nada pendiente. ¿Qué quieres saber?";
const FRASE_OLVIDAR = "Listo, lo dejamos ahí.";
const FRASE_OFERTA = "¿Quieres que siga con lo anterior?";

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

// ---- estado del pendiente: { pendiente: null | P, oferta: boolean } ----
// P = { id, pregunta, respuesta, citas, frases, indice, ofrecido }
//   respuesta/frases son null mientras la respuesta sigue en camino (interrupción en "Pensando…").
const estadoInicial = () => ({ pendiente: null, oferta: false });

// Interrumpieron mientras pensaba: la petición sigue en segundo plano y queda pendiente.
function interrumpirPensando(estado, id, pregunta) {
  return { pendiente: { id, pregunta, respuesta: null, citas: null, frases: null, indice: 0, ofrecido: false }, oferta: false };
}

// Interrumpieron mientras hablaba la frase `indice`: se guarda para retomarla desde su inicio.
// Máximo un pendiente: el más reciente. Si es el mismo que se estaba retomando, conserva `ofrecido`.
function interrumpirHablando(estado, { id, pregunta, respuesta, citas, frases, indice }) {
  const mismo = estado.pendiente && estado.pendiente.id === id;
  return { pendiente: { id, pregunta, respuesta, citas, frases, indice, ofrecido: mismo ? estado.pendiente.ofrecido : false }, oferta: false };
}

// Llegó la respuesta de una pregunta interrumpida mientras pensaba. Si ya no es el pendiente, se ignora.
function llegoRespuesta(estado, id, respuesta, citas) {
  const p = estado.pendiente;
  if (!p || p.id !== id) return estado;
  return { ...estado, pendiente: { ...p, respuesta, citas, frases: partirFrases(respuesta), indice: 0 } };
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
  FRASE_PAUSA, FRASE_RETOMAR, FRASE_SIN_PENDIENTE, FRASE_OLVIDAR, FRASE_OFERTA,
  normalizar, clasificarOrden, partirFrases, estadoInicial, interrumpirPensando, interrumpirHablando,
  llegoRespuesta, olvidar, cambiarAudiencia, decidir, alTerminarRespuesta,
};
if (typeof module !== "undefined" && module.exports) module.exports = exportado;
else Object.assign(globalThis, exportado);
