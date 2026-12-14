"""Busca en el material de una audiencia lo más cercano a una pregunta.

BUSQUEDA=kb usa la Knowledge Base de Bedrock (servicios/conocimiento.py); si no está
configurada, falla o todavía no indexó la audiencia, se usa la búsqueda por palabras (BM25,
logica/busqueda.py) sobre lo guardado en S3. BUSQUEDA=bm25 (el valor por defecto) usa solo BM25.
"""
import os
from concurrent.futures import ThreadPoolExecutor

from logica import busqueda
from servicios import almacen, conocimiento, cronometro, documentos, repositorio

POR_FUENTE = busqueda.MAXIMO_POR_FUENTE


def usa_kb():
    return os.environ.get("BUSQUEDA", "bm25") == "kb" and conocimiento.configurada()


def buscar(audiencia_id, pregunta):
    """Devuelve fragmentos {fuente, inicio_seg, texto, documento, pagina}: video y documentos."""
    if usa_kb():
        try:
            with ThreadPoolExecutor(max_workers=2) as grupo:
                video, docs = grupo.map(
                    lambda fuente: conocimiento.buscar(audiencia_id, pregunta, fuente, POR_FUENTE),
                    ("video", "documento"),
                )
            if video or docs:
                return video + docs
            print(f"Buscador: la KB no tiene nada de {audiencia_id}; se usa BM25")
        except Exception as e:
            print(f"Buscador: falló la KB ({e!r}); se usa BM25")
    with cronometro.etapa("turnos_s3"):
        turnos = almacen.leer_turnos(audiencia_id)
    with cronometro.etapa("paginas_s3"):
        paginas = _paginas(audiencia_id)
    with cronometro.etapa("bm25"):
        return busqueda.elegir(pregunta, turnos, paginas)


def buscador_de_documentos(audiencia_id):
    """Función texto -> 3 fragmentos de documentos, para logica/diferencias.py. None = BM25."""
    if not usa_kb():
        return None

    def buscar_documentos(texto, cuantos):
        try:
            encontrados = conocimiento.buscar(audiencia_id, texto, "documento", cuantos)
        except Exception as e:
            print(f"Buscador: falló la KB en diferencias ({e!r})")
            return None  # diferencias usa BM25 para ese hecho
        return encontrados or None

    return buscar_documentos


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
