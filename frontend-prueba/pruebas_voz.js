"use strict";
// node pruebas_voz.js
const assert = require("assert");
const V = require("./voz_logica.js");
let n = 0;
const prueba = (nombre, fn) => { fn(); n++; console.log("ok -", nombre); };
const hablando = (id = "p1", indice = 1) => V.interrumpirHablando(V.estadoInicial(), {
  id, pregunta: "¿Qué dijo?", respuesta: "Uno. Dos. Tres.", citas: [], frases: ["Uno.", "Dos.", "Tres."], indice });

prueba("normalizar quita tildes, signos y 'por favor'", () => {
  assert.strictEqual(V.normalizar("¡Espera, un momento, por favor!"), "espera un momento");
  assert.strictEqual(V.normalizar("¿Qué me decías?"), "que me decias");
});
prueba("'para' solo es orden si es la frase entera", () => {
  assert.strictEqual(V.clasificarOrden("Para."), "pausa");
  assert.strictEqual(V.clasificarOrden("¿Para qué fue a la Fiscalía?"), null);
});
prueba("'sigue' orden contra '¿sigue vivo?' pregunta", () => {
  assert.strictEqual(V.clasificarOrden("sigue"), "retomar");
  assert.strictEqual(V.clasificarOrden("¿Sigue vivo?"), null);
  assert.strictEqual(V.decidir(hablando(), "¿sigue vivo?").accion, "pregunta");
});
prueba("'sí' sin oferta asiente; con oferta retoma con intro", () => {
  assert.strictEqual(V.decidir(hablando(), "sí").accion, "retomar_directo");
  const { estado, ofrecer } = V.alTerminarRespuesta(hablando());
  assert.strictEqual(ofrecer, true);
  assert.strictEqual(V.decidir(estado, "Sí").accion, "retomar_con_intro");
});
prueba("'sí' sin pendiente se ignora (no gasta una pregunta)", () => {
  assert.strictEqual(V.decidir(V.estadoInicial(), "sí").accion, "ignorar");
});
prueba("'no' con oferta olvida; sin oferta es pregunta", () => {
  const { estado } = V.alTerminarRespuesta(hablando());
  const r = V.decidir(estado, "no");
  assert.strictEqual(r.accion, "olvidar"); assert.strictEqual(r.estado.pendiente, null);
  assert.strictEqual(V.decidir(hablando(), "no").accion, "pregunta");
});
prueba("la oferta se hace UNA vez; otra cosa tras la oferta es pregunta y no se repite", () => {
  const { estado } = V.alTerminarRespuesta(hablando());
  const r = V.decidir(estado, "¿Y quién más estaba?");
  assert.strictEqual(r.accion, "pregunta"); assert.strictEqual(r.estado.oferta, false);
  assert.strictEqual(V.alTerminarRespuesta(r.estado).ofrecer, false);
  assert.ok(r.estado.pendiente, "el pendiente sigue ahí para 'sigue'");
  assert.strictEqual(V.decidir(r.estado, "sigue").accion, "retomar_con_intro");
});
prueba("'sí' fuera de la oferta ya no retoma con intro (solo asiente)", () => {
  const { estado } = V.alTerminarRespuesta(hablando());
  const r = V.decidir(estado, "¿Y quién más estaba?");
  assert.strictEqual(V.decidir(r.estado, "sí").accion, "retomar_directo");
});
prueba("órdenes: pausa, retomar, olvidar", () => {
  assert.strictEqual(V.decidir(hablando(), "espera un momento").accion, "pausa");
  assert.strictEqual(V.decidir(hablando(), "continúa").accion, "retomar_con_intro");
  assert.strictEqual(V.decidir(hablando(), "En qué ibas").accion, "retomar_con_intro");
  const r = V.decidir(hablando(), "olvídalo");
  assert.strictEqual(r.accion, "olvidar"); assert.strictEqual(r.estado.pendiente, null);
  assert.strictEqual(V.decidir(hablando(), "ya no").accion, "olvidar");
});
prueba("'sigue' sin pendiente: no hay nada pendiente", () => {
  assert.strictEqual(V.decidir(V.estadoInicial(), "sigue").accion, "sin_pendiente");
});
prueba("ruido o texto vacío que cortó la voz retoma solo; sin corte se ignora", () => {
  assert.strictEqual(V.decidir(hablando(), "", { cortoVoz: true }).accion, "retomar_directo");
  assert.strictEqual(V.decidir(hablando(), "  ", { cortoVoz: false }).accion, "ignorar");
  assert.strictEqual(V.decidir(V.estadoInicial(), "", { cortoVoz: true }).accion, "ignorar");
});
prueba("interrupción hablando: guarda la frase cortada", () => {
  const e = hablando("p9", 2);
  assert.strictEqual(e.pendiente.indice, 2);
  assert.deepStrictEqual(e.pendiente.frases, ["Uno.", "Dos.", "Tres."]);
});
prueba("interrupción pensando: pendiente sin respuesta; al llegar se completa", () => {
  let e = V.interrumpirPensando(V.estadoInicial(), "p2", "¿Quién?");
  assert.strictEqual(e.pendiente.frases, null);
  assert.strictEqual(V.decidir(e, "sigue").accion, "aun_pensando");
  assert.strictEqual(V.alTerminarRespuesta(e).ofrecer, false);
  e = V.llegoRespuesta(e, "p2", "Fue ella. Y él.", []);
  assert.deepStrictEqual(e.pendiente.frases, ["Fue ella.", "Y él."]);
  assert.strictEqual(V.decidir(e, "ajá").accion, "retomar_directo");
});
prueba("respuesta tardía de un pendiente reemplazado se ignora", () => {
  let e = V.interrumpirPensando(V.estadoInicial(), "p2", "¿Quién?");
  e = V.interrumpirPensando(e, "p3", "¿Cuándo?");           // dos interrupciones seguidas: queda la más reciente
  assert.strictEqual(e.pendiente.id, "p3");
  const e2 = V.llegoRespuesta(e, "p2", "Tarde.", []);
  assert.strictEqual(e2.pendiente.frases, null);
});
prueba("dos interrupciones seguidas de lo mismo conservan 'ofrecido'", () => {
  let { estado } = V.alTerminarRespuesta(hablando("p1", 0));
  estado = V.interrumpirHablando(estado, { ...estado.pendiente, indice: 1 });
  assert.strictEqual(estado.pendiente.ofrecido, true);
  assert.strictEqual(V.alTerminarRespuesta(estado).ofrecer, false);
});
prueba("cambio de audiencia descarta el pendiente", () => {
  const e = V.cambiarAudiencia(hablando());
  assert.strictEqual(e.pendiente, null);
  assert.strictEqual(V.decidir(e, "sigue").accion, "sin_pendiente");
});
console.log(n + " pruebas pasaron");
