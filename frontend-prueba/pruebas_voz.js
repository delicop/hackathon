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
prueba("charla: frase entera sí; con pregunta sobre el caso no", () => {
  for (const f of ["¿Me escuchas?", "Hola", "hola, buenas tardes", "Gracias.", "¿Qué puedes hacer?", "gracias, hasta luego"]) assert.strictEqual(V.esCharla(f), true, f);
  for (const f of ["gracias, ¿y quién es Gloria?", "hola ¿qué dijo la testigo?", "¿qué puedes hacer por la víctima?", "", "sigue"]) assert.strictEqual(V.esCharla(f), false, f);
});
prueba("relleno: nunca en charla; en lo demás, tras 700 ms", () => {
  assert.strictEqual(V.esperaRelleno("¿me escuchas?"), null);
  assert.strictEqual(V.esperaRelleno("¿Quién es Gloria?"), 700);
  assert.strictEqual(V.esperaRelleno("gracias, ¿y quién es Gloria?"), 700);
});
prueba("charla/nota no quedan pendientes; material y sin_informacion sí", () => {
  assert.strictEqual(V.tipoSinPendiente("charla"), true);
  assert.strictEqual(V.tipoSinPendiente("nota"), true);
  assert.strictEqual(V.tipoSinPendiente("material"), false);
  assert.strictEqual(V.tipoSinPendiente("sin_informacion"), false);
  assert.strictEqual(V.tipoSinPendiente(undefined), false); // tipo opcional hasta que despliegue
});
prueba("una charla interrumpida mientras pensaba no borra lo pendiente anterior", () => {
  let e = hablando("p1", 1);
  e = V.interrumpirPensando(e, "p2", "gracias");
  assert.strictEqual(e.pendiente.id, "p2");
  e = V.llegoRespuesta(e, "p2", "De nada.", [], "charla");
  assert.strictEqual(e.pendiente.id, "p1");
  assert.strictEqual(V.decidir(e, "sigue").accion, "retomar_con_intro");
});
prueba("charla sin pendiente previo: no deja pendiente", () => {
  let e = V.interrumpirPensando(V.estadoInicial(), "p2", "hola");
  e = V.llegoRespuesta(e, "p2", "Hola.", [], "charla");
  assert.strictEqual(e.pendiente, null);
});
prueba("una pregunta de material interrumpida sí queda pendiente (y olvida el previo)", () => {
  let e = V.interrumpirPensando(hablando("p1", 1), "p2", "¿Quién?");
  e = V.llegoRespuesta(e, "p2", "Ella.", [], "material");
  assert.strictEqual(e.pendiente.id, "p2"); assert.strictEqual(e.pendiente.previo, null);
});
const turnos = [
  { inicio_seg: 100, fin_seg: 110, hablante_id: "spk_0", texto: "Lo que sigue es otra cosa." },
  { inicio_seg: 120, fin_seg: 130, hablante_id: "spk_0", texto: "¿Usted ha considerado a los autores materiales durante la investigación?" },
  { inicio_seg: 150, fin_seg: 160, hablante_id: "spk_1", texto: "No, no lo he considerado." },
];
prueba("momento: empieza en el turno anterior de otro hablante que contiene la pregunta", () => {
  const m = { inicio_seg: 150, hablante_id: "spk_1", pregunta: "ha considerado a los autores materiales durante la investigación" };
  assert.strictEqual(V.inicioDePregunta(turnos, m), 120);
});
prueba("momento: no toma un turno del mismo hablante", () => {
  const m = { inicio_seg: 150, hablante_id: "spk_0", pregunta: "ha considerado a los autores materiales" };
  assert.strictEqual(V.inicioDePregunta(turnos, m), 142); // 8 s antes
});
prueba("momento: si no la encuentra, 8 s antes (sin pasar de 0)", () => {
  assert.strictEqual(V.inicioDePregunta(turnos, { inicio_seg: 150, hablante_id: "spk_1", pregunta: "algo que no está" }), 142);
  assert.strictEqual(V.inicioDePregunta([], { inicio_seg: 5, hablante_id: "spk_1", pregunta: "x" }), 0);
  assert.strictEqual(V.inicioDePregunta(undefined, { inicio_seg: 50, hablante_id: null, pregunta: "x" }), 42);
});
prueba("momento: tope de 60 s hacia atrás", () => {
  const lejos = [{ inicio_seg: 10, fin_seg: 20, hablante_id: "spk_0", texto: "¿Ha considerado a los autores materiales durante la investigación?" }];
  assert.strictEqual(V.inicioDePregunta(lejos, { inicio_seg: 100, hablante_id: "spk_1", pregunta: "ha considerado a los autores materiales durante la investigación" }), 92);
  assert.strictEqual(V.inicioDePregunta(lejos, { inicio_seg: 70, hablante_id: "spk_1", pregunta: "ha considerado a los autores materiales durante la investigación" }), 10);
});
prueba("momento: cita larga que sigue en el turno siguiente se encuentra por su comienzo", () => {
  const m = { inicio_seg: 150, hablante_id: "spk_1", pregunta: "ha considerado a los autores materiales durante la investigación y los hechos posteriores" };
  assert.strictEqual(V.inicioDePregunta(turnos, m), 120);
});
prueba("charla: respuestas fijas por categoría (máximo 6 audios)", () => {
  assert.strictEqual(V.respuestaCharla("¿Me escuchas?"), "Sí, te escucho.");
  assert.strictEqual(V.respuestaCharla("Hola"), "Hola, ¿qué quieres saber de la audiencia?");
  assert.strictEqual(V.respuestaCharla("gracias"), "De nada.");
  assert.strictEqual(V.respuestaCharla("hola, ¿me escuchas?"), "Sí, te escucho."); // manda "escucha"
  assert.strictEqual(V.respuestaCharla("gracias, ¿y quién es Gloria?"), null);
  assert.ok(V.FRASES_CHARLA.length <= 6);
});
prueba("fin de turno: base 700; corto 500 en charla/orden; colgante 1500; sin texto 1000", () => {
  assert.strictEqual(V.silencioNecesario("¿Quién es Gloria"), 700);
  assert.strictEqual(V.silencioNecesario(""), 700);
  assert.strictEqual(V.silencioNecesario("¿me escuchas"), 500);
  assert.strictEqual(V.silencioNecesario("espera"), 500);
  assert.strictEqual(V.silencioNecesario("para"), 500);        // "para" es orden, no palabra colgante
  assert.strictEqual(V.silencioNecesario("quiero saber si ella y"), 1500);
  assert.strictEqual(V.silencioNecesario("la declarante dijo que"), 1500);
  assert.strictEqual(V.silencioNecesario("pero"), 1500);
  assert.strictEqual(V.silencioNecesario("¿qué dijo sobre"), 1500);
  assert.strictEqual(V.silencioNecesario("", { tieneTexto: false }), 1000);
  assert.strictEqual(V.silencioNecesario("no"), 700);           // "no" suelto no es orden
});
console.log(n + " pruebas pasaron");
