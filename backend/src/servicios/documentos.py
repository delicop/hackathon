"""Texto de los PDF de una audiencia, página por página.

Se extrae una vez (al procesar, o la primera vez que se pide) y se guarda en S3 junto al
índice: indice/{audiencia_id}/{nombre}.paginas.json.
"""
import io
import re
import threading

import pypdfium2

from servicios import almacen

_en_memoria = {}  # (audiencia_id, nombre) -> páginas, mientras viva el contenedor
_candado = threading.Lock()  # pdfium no admite varios hilos a la vez


def clave_paginas(audiencia_id, nombre):
    return f"indice/{audiencia_id}/{nombre}.paginas.json"


def paginas(audiencia_id, nombre):
    """Textos de las páginas, en orden. Lista vacía si el PDF no se subió o no se puede leer."""
    with _candado:
        if (audiencia_id, nombre) not in _en_memoria:
            guardadas = almacen.leer_json(clave_paginas(audiencia_id, nombre))
            if guardadas is None:
                guardadas = _extraer_y_guardar(audiencia_id, nombre)
            _en_memoria[audiencia_id, nombre] = guardadas
        return _en_memoria[audiencia_id, nombre]


def preparar(audiencia_id, nombres):
    """Extrae y guarda el texto de todos los documentos. Devuelve cuántas páginas hubo."""
    return sum(len(paginas(audiencia_id, n)) for n in nombres)


def _extraer_y_guardar(audiencia_id, nombre):
    clave = almacen.clave_documento(audiencia_id, nombre)
    if not almacen.existe(clave):
        return []  # sin guardar: puede subirse después
    archivo = io.BytesIO()
    almacen.descargar(clave, archivo)
    textos = extraer(archivo.getvalue(), clave)
    almacen.guardar_json(clave_paginas(audiencia_id, nombre), textos)
    return textos


def extraer(contenido, nombre="documento"):
    try:
        pdf = pypdfium2.PdfDocument(contenido)
    except pypdfium2.PdfiumError as e:
        print(f"No se pudo leer {nombre}: {e}")
        return []
    textos = [pagina.get_textpage().get_text_bounded() for pagina in pdf]
    # pdfium marca con \x02 el guion que parte una palabra al final de la línea.
    return [re.sub(r"[\x00-\x09\x0b-\x1f]", "", re.sub(r"\x02\s*", "", t)) for t in textos]
