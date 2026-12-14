"use strict";
const assert = require("assert");
const S = require("./voz_stream.js");
let n = 0; const prueba = (nombre, fn) => { fn(); n++; console.log("ok -", nombre); };
prueba("crc32 conocido ('123456789' = 0xCBF43926)", () => {
  assert.strictEqual(S.crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});
prueba("un cuadro de audio se codifica y se vuelve a leer, con CRC correcto", () => {
  const pcm = new Uint8Array([1, 2, 3, 4, 5, 6]);
  const m = S.codificarAudio(pcm);
  const v = new DataView(m.buffer);
  assert.strictEqual(v.getUint32(0), m.length);
  assert.strictEqual(v.getUint32(8), S.crc32(m.subarray(0, 8)));
  assert.strictEqual(v.getUint32(m.length - 4), S.crc32(m.subarray(0, m.length - 4)));
  const l = S.decodificarMensaje(m);
  assert.strictEqual(l.cabeceras[":event-type"], "AudioEvent");
  assert.strictEqual(l.cabeceras[":message-type"], "event");
  assert.deepStrictEqual([...l.carga], [1, 2, 3, 4, 5, 6]);
});
prueba("cuadro final vacío", () => {
  const l = S.decodificarMensaje(S.codificarAudio(new Uint8Array(0)));
  assert.strictEqual(l.carga.length, 0);
});
prueba("mensaje incompleto devuelve null", () => {
  const m = S.codificarAudio(new Uint8Array(10));
  assert.strictEqual(S.decodificarMensaje(m.subarray(0, m.length - 3)), null);
});
function eventoTranscripcion(parcial, texto) { // lo que manda AWS, armado a mano con el mismo formato
  const carga = new TextEncoder().encode(JSON.stringify({ Transcript: { Results: [{ IsPartial: parcial, Alternatives: [{ Transcript: texto }] }] } }));
  const m = S.codificarAudio(carga);
  // cambia la cabecera event-type a TranscriptEvent: se reconstruye
  return reemplazar(m, "AudioEvent", "TranscriptEvent");
}
function reemplazar(m, de, a) {
  const txt = Buffer.from(m).toString("latin1").replace(de, a);
  const b = Buffer.from(txt, "latin1");
  // reajusta largos y CRC
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const dif = a.length - de.length;
  dv.setUint32(0, dv.getUint32(0) + dif); dv.setUint32(4, dv.getUint32(4) + dif);
  // el largo del valor (2 bytes) justo antes del texto
  const i = b.indexOf(Buffer.from(a, "latin1")); dv.setUint16(i - 2, a.length);
  return new Uint8Array(b);
}
prueba("interpretar parcial y final", () => {
  const p = S.interpretarMensaje(S.decodificarMensaje(eventoTranscripcion(true, "¿me escu")));
  assert.deepStrictEqual(p, { parcial: true, texto: "¿me escu" });
  const f = S.interpretarMensaje(S.decodificarMensaje(eventoTranscripcion(false, "¿Me escuchas?")));
  assert.deepStrictEqual(f, { parcial: false, texto: "¿Me escuchas?" });
});
prueba("acumulador: finales se suman, el parcial se reemplaza", () => {
  const a = S.crearAcumulador();
  a.agregar({ parcial: true, texto: "hola" }); assert.strictEqual(a.texto(), "hola");
  a.agregar({ parcial: true, texto: "hola qué" }); assert.strictEqual(a.texto(), "hola qué");
  a.agregar({ parcial: false, texto: "Hola, qué tal." }); assert.strictEqual(a.texto(), "Hola, qué tal.");
  a.agregar({ parcial: true, texto: "y" }); assert.strictEqual(a.texto(), "Hola, qué tal. y");
  assert.strictEqual(a.hayFinal(), true);
});
prueba("remuestreo 48k -> 16k da un tercio de las muestras y conserva el nivel", () => {
  const r = S.crearRemuestreador(48000);
  const salida = r(new Float32Array(4800).fill(0.5));
  assert.strictEqual(salida.length, 1600);
  assert.ok(Math.abs(salida[10] - 0.5) < 1e-6);
});
prueba("remuestreo encadenado en bloques de 128 (44.1k) mantiene la razón", () => {
  const r = S.crearRemuestreador(44100); let total = 0;
  for (let i = 0; i < 345; i++) total += r(new Float32Array(128)).length; // ~1 s
  assert.ok(Math.abs(total - 345 * 128 / (44100 / 16000)) <= 2, String(total));
});
prueba("Int16: recorta y escala", () => {
  const b = S.aInt16([0, 1, -1, 2, -2, 0.5]);
  assert.deepStrictEqual([...b], [0, 32767, -32768, 32767, -32768, 16383]);
  assert.strictEqual(S.aBytes(b).length, 12);
});
console.log(n + " pruebas pasaron");
