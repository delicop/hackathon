import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inicioDePregunta } from './momentos.js'

const turnos = [
  { inicio_seg: 100, hablante_id: 'a', texto: 'Lo que sigue es otra cosa.' },
  { inicio_seg: 120, hablante_id: 'a', texto: '¿Usted ha considerado a los autores materiales?' },
  { inicio_seg: 150, hablante_id: 'b', texto: 'No, no lo he considerado.' },
]
const momento = { inicio_seg: 150, hablante_id: 'b', pregunta: 'ha considerado a los autores' }

test('empieza donde otra persona hizo la pregunta', () => {
  assert.equal(inicioDePregunta(turnos, momento), 120)
})

test('si no la encuentra, empieza 8 segundos antes', () => {
  assert.equal(inicioDePregunta(turnos, { ...momento, pregunta: 'algo que nadie dijo' }), 142)
  assert.equal(inicioDePregunta(turnos, { ...momento, hablante_id: 'a' }), 142)
  assert.equal(inicioDePregunta(turnos, { ...momento, inicio_seg: 190 }), 182)
  assert.equal(inicioDePregunta([], { ...momento, inicio_seg: 5 }), 0)
})
