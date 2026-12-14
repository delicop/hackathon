import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as V from './logica.js'

const hablando = (id = 'p1', indice = 1) =>
  V.interrumpirHablando(V.estadoInicial(), {
    id,
    pregunta: '¿Qué dijo?',
    respuesta: 'Uno. Dos. Tres.',
    citas: [],
    frases: ['Uno.', 'Dos.', 'Tres.'],
    indice,
  })

test("'para' solo es orden si es la frase entera", () => {
  assert.equal(V.clasificarOrden('Para.'), 'pausa')
  assert.equal(V.clasificarOrden('¿Para qué fue a la Fiscalía?'), null)
})
test("'sigue' orden contra '¿sigue vivo?' pregunta", () => {
  assert.equal(V.clasificarOrden('sigue'), 'retomar')
  assert.equal(V.clasificarOrden('¿Sigue vivo?'), null)
  assert.equal(V.decidir(hablando(), '¿sigue vivo?').accion, 'pregunta')
})
test("'sí' sin oferta asiente; con oferta retoma con intro", () => {
  assert.equal(V.decidir(hablando(), 'sí').accion, 'retomar_directo')
  const { estado, ofrecer } = V.alTerminarRespuesta(hablando())
  assert.equal(ofrecer, true)
  assert.equal(V.decidir(estado, 'Sí').accion, 'retomar_con_intro')
})
test("'sí' sin pendiente se ignora (no gasta una pregunta)", () => {
  assert.equal(V.decidir(V.estadoInicial(), 'sí').accion, 'ignorar')
})
test("'no' con oferta olvida; sin oferta es pregunta", () => {
  const { estado } = V.alTerminarRespuesta(hablando())
  const r = V.decidir(estado, 'no')
  assert.equal(r.accion, 'olvidar')
  assert.equal(r.estado.pendiente, null)
  assert.equal(V.decidir(hablando(), 'no').accion, 'pregunta')
})
test('la oferta se hace UNA vez; otra cosa tras la oferta es pregunta y no se repite', () => {
  const { estado } = V.alTerminarRespuesta(hablando())
  const r = V.decidir(estado, '¿Y quién más estaba?')
  assert.equal(r.accion, 'pregunta')
  assert.equal(r.estado.oferta, false)
  assert.equal(V.alTerminarRespuesta(r.estado).ofrecer, false)
  assert.ok(r.estado.pendiente, "el pendiente sigue ahí para 'sigue'")
  assert.equal(V.decidir(r.estado, 'sigue').accion, 'retomar_con_intro')
})
test("'sí' fuera de la oferta ya no retoma con intro (solo asiente)", () => {
  const { estado } = V.alTerminarRespuesta(hablando())
  const r = V.decidir(estado, '¿Y quién más estaba?')
  assert.equal(V.decidir(r.estado, 'sí').accion, 'retomar_directo')
})
test('órdenes: pausa, retomar, olvidar', () => {
  assert.equal(V.decidir(hablando(), 'espera un momento').accion, 'pausa')
  assert.equal(V.decidir(hablando(), 'continúa').accion, 'retomar_con_intro')
  assert.equal(V.decidir(hablando(), 'En qué ibas').accion, 'retomar_con_intro')
  const r = V.decidir(hablando(), 'olvídalo')
  assert.equal(r.accion, 'olvidar')
  assert.equal(r.estado.pendiente, null)
  assert.equal(V.decidir(hablando(), 'ya no').accion, 'olvidar')
})
test("'sigue' sin pendiente: no hay nada pendiente", () => {
  assert.equal(V.decidir(V.estadoInicial(), 'sigue').accion, 'sin_pendiente')
})
test('ruido o texto vacío que cortó la voz retoma solo; sin corte se ignora', () => {
  assert.equal(V.decidir(hablando(), '', { cortoVoz: true }).accion, 'retomar_directo')
  assert.equal(V.decidir(hablando(), '  ', { cortoVoz: false }).accion, 'ignorar')
  assert.equal(V.decidir(V.estadoInicial(), '', { cortoVoz: true }).accion, 'ignorar')
})
test('interrupción hablando: guarda la frase cortada', () => {
  const e = hablando('p9', 2)
  assert.equal(e.pendiente.indice, 2)
  assert.deepEqual(e.pendiente.frases, ['Uno.', 'Dos.', 'Tres.'])
})
test('interrupción pensando: pendiente sin respuesta; al llegar se completa', () => {
  let e = V.interrumpirPensando(V.estadoInicial(), 'p2', '¿Quién?')
  assert.equal(e.pendiente.frases, null)
  assert.equal(V.decidir(e, 'sigue').accion, 'aun_pensando')
  assert.equal(V.alTerminarRespuesta(e).ofrecer, false)
  e = V.llegoRespuesta(e, 'p2', 'Fue ella. Y él.', [])
  assert.deepEqual(e.pendiente.frases, ['Fue ella.', 'Y él.'])
  assert.equal(V.decidir(e, 'ajá').accion, 'retomar_directo')
})
test('respuesta tardía de un pendiente reemplazado se ignora', () => {
  let e = V.interrumpirPensando(V.estadoInicial(), 'p2', '¿Quién?')
  e = V.interrumpirPensando(e, 'p3', '¿Cuándo?') // dos interrupciones seguidas: queda la más reciente
  assert.equal(e.pendiente.id, 'p3')
  const e2 = V.llegoRespuesta(e, 'p2', 'Tarde.', [])
  assert.equal(e2.pendiente.frases, null)
})
test("dos interrupciones seguidas de lo mismo conservan 'ofrecido'", () => {
  let { estado } = V.alTerminarRespuesta(hablando('p1', 0))
  estado = V.interrumpirHablando(estado, { ...estado.pendiente, indice: 1 })
  assert.equal(estado.pendiente.ofrecido, true)
  assert.equal(V.alTerminarRespuesta(estado).ofrecer, false)
})
test('cambio de audiencia descarta el pendiente', () => {
  const e = V.cambiarAudiencia(hablando())
  assert.equal(e.pendiente, null)
  assert.equal(V.decidir(e, 'sigue').accion, 'sin_pendiente')
})
test('charla: frase entera sí; con pregunta sobre el caso no', () => {
  for (const f of [
    '¿Me escuchas?',
    'Hola',
    'hola, buenas tardes',
    'Gracias.',
    '¿Qué puedes hacer?',
    'gracias, hasta luego',
  ])
    assert.equal(V.categoriaCharla(f) !== null, true, f)
  for (const f of [
    'gracias, ¿y quién es Gloria?',
    'hola ¿qué dijo la testigo?',
    '¿qué puedes hacer por la víctima?',
    '',
    'sigue',
  ])
    assert.equal(V.categoriaCharla(f), null, f)
})
test('charla/nota no quedan pendientes; material y sin_informacion sí', () => {
  assert.equal(V.tipoSinPendiente('charla'), true)
  assert.equal(V.tipoSinPendiente('nota'), true)
  assert.equal(V.tipoSinPendiente('material'), false)
  assert.equal(V.tipoSinPendiente('sin_informacion'), false)
  assert.equal(V.tipoSinPendiente(undefined), false) // tipo opcional hasta que despliegue
})
test('una charla interrumpida mientras pensaba no borra lo pendiente anterior', () => {
  let e = hablando('p1', 1)
  e = V.interrumpirPensando(e, 'p2', 'gracias')
  assert.equal(e.pendiente.id, 'p2')
  e = V.llegoRespuesta(e, 'p2', 'De nada.', [], 'charla')
  assert.equal(e.pendiente.id, 'p1')
  assert.equal(V.decidir(e, 'sigue').accion, 'retomar_con_intro')
})
test('charla sin pendiente previo: no deja pendiente', () => {
  let e = V.interrumpirPensando(V.estadoInicial(), 'p2', 'hola')
  e = V.llegoRespuesta(e, 'p2', 'Hola.', [], 'charla')
  assert.equal(e.pendiente, null)
})
test('una pregunta de material interrumpida sí queda pendiente (y olvida el previo)', () => {
  let e = V.interrumpirPensando(hablando('p1', 1), 'p2', '¿Quién?')
  e = V.llegoRespuesta(e, 'p2', 'Ella.', [], 'material')
  assert.equal(e.pendiente.id, 'p2')
  assert.equal(e.pendiente.previo, null)
})
