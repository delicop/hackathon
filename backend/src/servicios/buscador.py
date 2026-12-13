"""Busca en el material de una audiencia lo más cercano a una pregunta."""


def buscar(audiencia_id, pregunta):
    """Devuelve fragmentos {fuente, inicio_seg, texto, documento, pagina}.

    Paso B6: aquí se consultará la Knowledge Base, siempre filtrada por audiencia_id.
    En local se reemplaza por local/buscador_local.py.
    """
    raise NotImplementedError("Falta configurar la Knowledge Base (paso B6) en buscador.py")


def primeras_paginas(audiencia_id):
    """Devuelve [{documento, pagina, texto}] con las primeras páginas de cada documento.

    Para la ruta 10. Paso B6: saldrá del texto ya extraído para la Knowledge Base.
    En local se reemplaza por local/buscador_local.py.
    """
    raise NotImplementedError("Falta el texto de los documentos (paso B6) en buscador.py")
