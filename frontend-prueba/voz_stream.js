"use strict";
// Piezas puras de la transcripción en vivo (Amazon Transcribe Streaming por WebSocket).
// Formato event-stream de AWS: [largo total u32][largo de cabeceras u32][CRC del prelude u32]
// [cabeceras][carga][CRC del mensaje u32], todo en big-endian. Se prueba con: node pruebas_stream.js

const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();

function crc32(bytes, previo = 0) {
  let c = (previo ^ 0xffffffff) >>> 0;
  for (let i = 0; i < bytes.length; i++) c = TABLA_CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const codificador = new TextEncoder();
const decodificador = new TextDecoder("utf-8");

function cabeceraTexto(nombre, valor) {
  const n = codificador.encode(nombre), v = codificador.encode(valor);
  const b = new Uint8Array(1 + n.length + 1 + 2 + v.length);
  b[0] = n.length; b.set(n, 1);
  b[1 + n.length] = 7; // tipo "cadena"
  b[2 + n.length] = (v.length >> 8) & 0xff; b[3 + n.length] = v.length & 0xff;
  b.set(v, 4 + n.length);
  return b;
}

// Un cuadro de audio (PCM 16 bits mono). Con `pcm` vacío es el cuadro final.
function codificarAudio(pcm) {
  const cabeceras = [cabeceraTexto(":content-type", "application/octet-stream"), cabeceraTexto(":event-type", "AudioEvent"), cabeceraTexto(":message-type", "event")];
  const largoCab = cabeceras.reduce((s, c) => s + c.length, 0);
  const total = 16 + largoCab + pcm.length;
  const m = new Uint8Array(total), vista = new DataView(m.buffer);
  vista.setUint32(0, total); vista.setUint32(4, largoCab);
  vista.setUint32(8, crc32(m.subarray(0, 8)));
  let pos = 12;
  for (const c of cabeceras) { m.set(c, pos); pos += c.length; }
  m.set(pcm, pos);
  vista.setUint32(total - 4, crc32(m.subarray(0, total - 4)));
  return m;
}

// Lee un mensaje; devuelve { cabeceras, carga, largo } o null si el búfer aún no lo trae completo.
function decodificarMensaje(bytes) {
  if (bytes.length < 16) return null;
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const total = vista.getUint32(0), largoCab = vista.getUint32(4);
  if (bytes.length < total) return null;
  const cabeceras = {};
  let pos = 12;
  const finCab = 12 + largoCab;
  while (pos < finCab) {
    const ln = bytes[pos++]; const nombre = decodificador.decode(bytes.subarray(pos, pos + ln)); pos += ln;
    const tipo = bytes[pos++];
    if (tipo === 7) { const lv = vista.getUint16(pos); pos += 2; cabeceras[nombre] = decodificador.decode(bytes.subarray(pos, pos + lv)); pos += lv; }
    else if (tipo === 6) { const lv = vista.getUint16(pos); pos += 2 + lv; }
    else if (tipo === 0 || tipo === 1) { cabeceras[nombre] = tipo === 0; }
    else if (tipo === 2) pos += 1; else if (tipo === 3) pos += 2; else if (tipo === 4) pos += 4; else if (tipo === 5 || tipo === 8) pos += 8; else if (tipo === 9) pos += 16;
    else throw new Error("cabecera desconocida");
  }
  return { cabeceras, carga: bytes.subarray(finCab, total - 4), largo: total };
}

// Interpreta un mensaje recibido: { error } | { parcial: bool, texto } | null (otro evento).
function interpretarMensaje(mensaje) {
  const tipo = mensaje.cabeceras[":message-type"];
  if (tipo === "exception") {
    let detalle = ""; try { detalle = JSON.parse(decodificador.decode(mensaje.carga)).Message || ""; } catch (e) { /* sin detalle */ }
    return { error: (mensaje.cabeceras[":exception-type"] || "error") + (detalle ? ": " + detalle : "") };
  }
  if (mensaje.cabeceras[":event-type"] !== "TranscriptEvent") return null;
  const json = JSON.parse(decodificador.decode(mensaje.carga));
  const r = json.Transcript && json.Transcript.Results && json.Transcript.Results[0];
  if (!r || !r.Alternatives || !r.Alternatives[0]) return null;
  return { parcial: !!r.IsPartial, texto: r.Alternatives[0].Transcript || "" };
}

// Acumula los resultados: los finales se suman, el parcial se reemplaza. Devuelve el texto completo.
function crearAcumulador() {
  const finales = []; let parcial = "";
  return {
    agregar(r) { if (r.parcial) parcial = r.texto; else { if (r.texto) finales.push(r.texto); parcial = ""; } },
    texto() { return [...finales, parcial].filter(Boolean).join(" ").trim(); },
    hayFinal() { return finales.length > 0; },
  };
}

// Remuestreo a 16 kHz por promedio de ventanas (voz: basta). Con estado para encadenar bloques.
function crearRemuestreador(frecuenciaEntrada) {
  const razon = frecuenciaEntrada / 16000;
  let acum = 0, cuenta = 0, pos = 0;
  return function remuestrear(entrada) {
    const salida = [];
    for (let i = 0; i < entrada.length; i++) {
      acum += entrada[i]; cuenta++; pos += 1;
      if (pos >= razon) { salida.push(acum / cuenta); acum = 0; cuenta = 0; pos -= razon; }
    }
    return salida;
  };
}

function aInt16(muestras) {
  const b = new Int16Array(muestras.length);
  for (let i = 0; i < muestras.length; i++) { const x = Math.max(-1, Math.min(1, muestras[i])); b[i] = x < 0 ? x * 0x8000 : x * 0x7fff; }
  return b;
}
const aBytes = (int16) => new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength); // little-endian en x86/ARM

const exportadoStream = { crc32, codificarAudio, decodificarMensaje, interpretarMensaje, crearAcumulador, crearRemuestreador, aInt16, aBytes };
if (typeof module !== "undefined" && module.exports) module.exports = exportadoStream;
else Object.assign(globalThis, exportadoStream);
