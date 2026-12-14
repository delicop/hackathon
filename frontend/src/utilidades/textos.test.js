import assert from 'node:assert/strict'
import { test } from 'node:test'
import { origenDe, sinAtribucion } from './textos.js'

test('quita solo la atribución neutra', () => {
  assert.equal(sinAtribucion('La declarante dice que nunca volvió.'), 'Nunca volvió.')
  assert.equal(sinAtribucion('El testigo dice que, ese día, llovía.'), 'Ese día, llovía.')
  const admision = 'La declarante reconoce que se reunió con ellos.'
  assert.equal(sinAtribucion(admision), admision)
})

test('dice dónde comprobar una cita', () => {
  assert.equal(origenDe({ fuente: 'video', inicio_seg: 75 }), 'Video, 00:01:15')
  assert.equal(origenDe({ documento: 'a.pdf', pagina: 3 }), 'a.pdf, pág. 3')
  assert.equal(origenDe({ documento: 'a.pdf', pagina: null }), 'a.pdf')
})
