"""Busca en el material de una audiencia lo más cercano a una pregunta.

Por ahora con palabras (logica/busqueda.py) sobre lo guardado en S3. La Knowledge Base
(paso B6) podrá reemplazar a `buscar` sin que cambie quien la usa.
"""
from logica import busqueda
from servicios import almacen, documentos, repositorio


def buscar(audiencia_id, pregunta):
    """Devuelve fragmentos {fuente, inicio_seg, texto, documento, pagina}."""
    return busqueda.elegir(pregunta, almacen.leer_turnos(audiencia_id), _paginas(audiencia_id))


def primeras_paginas(audiencia_id, cuantas=2):
    """[{documento, pagina, texto}] con las primeras páginas de cada documento (ruta 10)."""
    return [p for p in _paginas(audiencia_id) if p["pagina"] <= cuantas]


def todas_las_paginas(audiencia_id):
    """[{documento, pagina, texto}] de todos los documentos de la audiencia."""
    return _paginas(audiencia_id)


def _paginas(audiencia_id):
    return [
        {"documento": d["nombre"], "pagina": n, "texto": texto}
        for d in repositorio.leer_meta(audiencia_id)["documentos"]
        for n, texto in enumerate(documentos.paginas(audiencia_id, d["nombre"]), 1)
    ]
