// Búsqueda sin distinguir tildes ni mayúsculas: "telefonica" encuentra "telefónica".
const simplificar = (texto) =>
  Array.from(texto, (letra) => letra.normalize('NFD')[0].toLowerCase()).join('')

export function coincide(busqueda, ...textos) {
  const buscado = simplificar(busqueda.trim())
  return textos.some((texto) => simplificar(texto).includes(buscado))
}

// Parte el texto en trozos { texto, hallado } para poder resaltar lo encontrado.
export function partir(texto, busqueda) {
  const buscado = simplificar(busqueda.trim())
  if (!buscado) return [{ texto, hallado: false }]
  const donde = simplificar(texto)
  const trozos = []
  let desde = 0
  for (let i = donde.indexOf(buscado); i >= 0; i = donde.indexOf(buscado, desde)) {
    if (i > desde) trozos.push({ texto: texto.slice(desde, i), hallado: false })
    desde = i + buscado.length
    trozos.push({ texto: texto.slice(i, desde), hallado: true })
  }
  if (desde < texto.length) trozos.push({ texto: texto.slice(desde), hallado: false })
  return trozos
}
