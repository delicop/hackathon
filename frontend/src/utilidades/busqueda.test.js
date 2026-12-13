import assert from 'node:assert/strict'
import { test } from 'node:test'
import { coincide, partir } from './busqueda.js'

test('coincide ignora tildes, mayúsculas y espacios alrededor', () => {
  assert.ok(coincide(' TELEFONICA ', 'la vía telefónica'))
  assert.ok(coincide('niño', 'un nino llorando'))
  assert.ok(coincide('', 'cualquier cosa'))
  assert.ok(coincide('cita', 'texto', 'la cita'))
  assert.ok(!coincide('alcalde', 'la vía telefónica'))
})

test('partir marca cada aparición y conserva el texto original', () => {
  const trozos = partir('Días y días después', 'dias')
  assert.deepEqual(
    trozos.filter((t) => t.hallado).map((t) => t.texto),
    ['Días', 'días'],
  )
  assert.equal(trozos.map((t) => t.texto).join(''), 'Días y días después')
  assert.deepEqual(partir('hola', ''), [{ texto: 'hola', hallado: false }])
})
