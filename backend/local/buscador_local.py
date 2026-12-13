"""Reemplaza la Knowledge Base: búsqueda por palabras (BM25) en los turnos y los PDF."""
import io
import math
import re
import threading
from collections import Counter

import pypdfium2

from logica.chat import linea_de_turno
from logica.textos import simplificar
from servicios import almacen, repositorio

BLOQUE_SEG = 90
MAXIMO_POR_FUENTE = 6  # aparte para video y documentos: los PDF tienen mucho más texto
RAIZ_LETRAS = 5  # "amenazas" y "amenazaron" cuentan como la misma palabra
COMUNES = set(
    "que quien quienes cual cuales como cuando donde cuanto cuantos cuanta cuantas por para "
    "con sin los las del una uno unos unas ese esa eso esos esas este esta esto estos estas "
    "sus son fue era han hay mas muy pero porque sobre entre desde hasta ella ellos ellas "
    "dijo dice dijeron".split()
)
# Una sentencia no escribe "decidió": en sus puntos resolutivos "declara, por unanimidad".
PIDE_DECISION = {"decid", "decis", "resol", "fallo"}
PALABRAS_DE_DECISION = {"resol", "decla", "dispo", "unani"}

_paginas = {}  # (audiencia_id, documento) -> textos de sus páginas
_candado = threading.Lock()  # pdfium no admite varios hilos a la vez


def buscar(audiencia_id, pregunta):
    video = fragmentos_de_turnos(almacen.leer_turnos(audiencia_id))
    documentos = [
        {"fuente": "documento", "inicio_seg": None, "texto": texto,
         "documento": d["nombre"], "pagina": n}
        for d in repositorio.leer_meta(audiencia_id)["documentos"]
        for n, texto in enumerate(leer_pdf(audiencia_id, d["nombre"]), 1)
    ]
    return mejores(video, pregunta) + mejores(documentos, pregunta)


def primeras_paginas(audiencia_id, cuantas=2):
    return [
        {"documento": d["nombre"], "pagina": n, "texto": texto}
        for d in repositorio.leer_meta(audiencia_id)["documentos"]
        for n, texto in enumerate(leer_pdf(audiencia_id, d["nombre"])[:cuantas], 1)
    ]


def fragmentos_de_turnos(turnos):
    bloques = {}
    for t in turnos:
        bloques.setdefault(t["inicio_seg"] // BLOQUE_SEG, []).append(t)
    return [
        {"fuente": "video", "inicio_seg": b[0]["inicio_seg"],
         "texto": "\n".join(linea_de_turno(t) for t in b), "documento": None, "pagina": None}
        for b in bloques.values()
    ]


def leer_pdf(audiencia_id, nombre):
    with _candado:
        if (audiencia_id, nombre) not in _paginas:
            clave = almacen.clave_documento(audiencia_id, nombre)
            if not almacen.existe(clave):
                return []
            _paginas[audiencia_id, nombre] = extraer_paginas(clave)
        return _paginas[audiencia_id, nombre]


def extraer_paginas(clave):
    archivo = io.BytesIO()
    almacen.descargar(clave, archivo)
    try:
        pdf = pypdfium2.PdfDocument(archivo.getvalue())
    except pypdfium2.PdfiumError as e:
        print(f"No se pudo leer {clave}: {e}")
        return []
    textos = [pagina.get_textpage().get_text_bounded() for pagina in pdf]
    # pdfium marca con \x02 el guion que parte una palabra al final de la línea.
    return [re.sub(r"[\x00-\x09\x0b-\x1f]", "", re.sub(r"\x02\s*", "", t)) for t in textos]


def palabras(texto):
    return [
        p[:RAIZ_LETRAS]
        for p in re.findall(r"\w+", simplificar(texto))
        if len(p) > 2 and p not in COMUNES
    ]


def mejores(fragmentos, pregunta, k1=1.5, b=0.75):
    """Los de mayor puntaje BM25. Sin ninguna palabra en común no devuelve nada."""
    conteos = [Counter(palabras(f["texto"])) for f in fragmentos]
    promedio = sum(c.total() for c in conteos) / len(conteos) if conteos else 0
    puntajes = [0.0] * len(fragmentos)
    buscadas = set(palabras(pregunta))
    if buscadas & PIDE_DECISION:
        buscadas |= PALABRAS_DE_DECISION
    for p in buscadas:
        tienen = sum(p in c for c in conteos)
        peso = math.log(1 + (len(conteos) - tienen + 0.5) / (tienen + 0.5))
        for i, c in enumerate(conteos):
            if c[p]:
                largo = k1 * (1 - b + b * c.total() / promedio)
                puntajes[i] += peso * c[p] * (k1 + 1) / (c[p] + largo)
    orden = sorted(range(len(fragmentos)), key=lambda i: -puntajes[i])[:MAXIMO_POR_FUENTE]
    return [fragmentos[i] for i in orden if puntajes[i] > 0]
