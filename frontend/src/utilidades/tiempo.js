// Segundos a hh:mm:ss.
export function aTexto(segundos) {
  const total = Math.max(0, Math.floor(segundos))
  return [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}

// "00:15:26", "15:26" o "926" a segundos. Devuelve null si no es un tiempo válido.
export function aSegundos(texto) {
  const partes = texto.trim().split(':')
  if (partes.length > 3 || !partes.every((p) => /^\d+$/.test(p))) return null
  const numeros = partes.map(Number)
  if (numeros.slice(1).some((n) => n > 59)) return null
  return numeros.reduce((total, n) => total * 60 + n, 0)
}

// Índice del último elemento que ya empezó en `segundo`, o -1. La lista viene ordenada.
export function indiceActual(elementos, segundo) {
  return elementos.findLastIndex((e) => e.inicio_seg <= segundo)
}
