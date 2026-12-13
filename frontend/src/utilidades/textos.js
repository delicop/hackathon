export const NOMBRE_APP = 'Audiencia al Minuto'
export const AVISO_IA = 'Análisis generado con IA. Verifique cada punto contra la fuente.'

export const ESTADOS = {
  creada: 'Esperando los archivos',
  transcribiendo: 'Transcribiendo el video...',
  extrayendo: 'Buscando los hechos...',
  indexando: 'Preparando el buscador...',
  lista: 'Lista',
  error: 'No se pudo analizar',
}

// Los estados en que el servidor está trabajando, en orden.
export const PASOS = ['transcribiendo', 'extrayendo', 'indexando']

export const TIPOS = { hecho: 'Hecho', afirmacion: 'Afirmación', admision: 'Admisión' }
export const TIPOS_PLURAL = { hecho: 'Hechos', afirmacion: 'Afirmaciones', admision: 'Admisiones' }

export const DETALLE_TIPOS = {
  hecho: 'Algo que pasó, con fecha o lugar.',
  afirmacion: 'Algo que la persona sostiene.',
  admision: 'Algo que la persona reconoce cuando le preguntan.',
}

export const RESULTADOS = { difiere: 'Difiere', no_aparece: 'No aparece en el documento' }
export const DETALLE_RESULTADOS = {
  difiere: 'El documento dice otra cosa.',
  no_aparece: 'El documento no lo menciona.',
}

// Solo si el servidor no entrega las del caso (ruta 10).
export const PREGUNTAS_SUGERIDAS = [
  '¿Qué hechos relató la persona que declaró?',
  '¿Qué fechas y lugares se mencionan?',
  '¿Qué dicen los documentos sobre lo ocurrido?',
]

// `hablante_id` puede venir en null: en ese caso no se adivina.
export function nombreHablante(id, hablantes) {
  return hablantes?.find((h) => h.hablante_id === id)?.nombre ?? null
}
