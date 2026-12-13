import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aSegundos, aTexto, indiceActual } from './tiempo.js'

test('aTexto convierte segundos a hh:mm:ss', () => {
  assert.equal(aTexto(0), '00:00:00')
  assert.equal(aTexto(312), '00:05:12')
  assert.equal(aTexto(2062.9), '00:34:22')
  assert.equal(aTexto(3661), '01:01:01')
})

test('aSegundos acepta hh:mm:ss, mm:ss y segundos', () => {
  assert.equal(aSegundos('00:15:26'), 926)
  assert.equal(aSegundos(' 15:26 '), 926)
  assert.equal(aSegundos('926'), 926)
})

test('aSegundos rechaza lo que no es un tiempo', () => {
  for (const texto of ['', 'abc', '1:2:3:4', '15:', '-5', '1.5', '10:75']) {
    assert.equal(aSegundos(texto), null, texto)
  }
})

test('indiceActual devuelve el último que ya empezó', () => {
  const lista = [{ inicio_seg: 10 }, { inicio_seg: 20 }, { inicio_seg: 20 }, { inicio_seg: 30 }]
  assert.equal(indiceActual(lista, 9), -1)
  assert.equal(indiceActual(lista, 10), 0)
  assert.equal(indiceActual(lista, 25), 2)
  assert.equal(indiceActual(lista, 999), 3)
  assert.equal(indiceActual([], 5), -1)
})
