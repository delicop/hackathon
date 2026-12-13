"""Búsqueda por palabras (BM25) en la transcripción y los documentos de una audiencia.

Mientras no exista la Knowledge Base (paso B6), es la búsqueda del chat en AWS y en local.
"""
import math
import re
from collections import Counter

from logica.chat import linea_de_turno
from logica.textos import simplificar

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


def elegir(pregunta, turnos, paginas):
    """Los fragmentos más cercanos a la pregunta: primero del video, luego de los documentos.

    `paginas`: [{documento, pagina, texto}].
    """
    documentos = [
        {"fuente": "documento", "inicio_seg": None, "texto": p["texto"],
         "documento": p["documento"], "pagina": p["pagina"]}
        for p in paginas
    ]
    return mejores(fragmentos_de_turnos(turnos), pregunta) + mejores(documentos, pregunta)


def fragmentos_de_turnos(turnos):
    bloques = {}
    for t in turnos:
        bloques.setdefault(t["inicio_seg"] // BLOQUE_SEG, []).append(t)
    return [
        {"fuente": "video", "inicio_seg": b[0]["inicio_seg"],
         "texto": "\n".join(linea_de_turno(t) for t in b), "documento": None, "pagina": None}
        for b in bloques.values()
    ]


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


TROZO_LETRAS = 1500  # una página entera diluye la búsqueda y alarga el mensaje al modelo
PASO_LETRAS = 1100  # los trozos se pisan, para que una frase no quede partida en dos


def trozos_de_paginas(paginas, largo=TROZO_LETRAS, paso=PASO_LETRAS):
    """Parte cada página en trozos que se pisan, cortando entre palabras."""
    trozos = []
    for p in paginas:
        texto = p["texto"]
        desde = 0
        while desde < len(texto):
            hasta = min(len(texto), desde + largo)
            if hasta < len(texto):
                espacio = texto.rfind(" ", desde + paso, hasta)
                hasta = espacio if espacio > 0 else hasta
            trozo = texto[desde:hasta].strip()
            if trozo:
                trozos.append({"fuente": "documento", "inicio_seg": None, "texto": trozo,
                               "documento": p["documento"], "pagina": p["pagina"]})
            if hasta >= len(texto):
                break
            siguiente = texto.find(" ", desde + paso - (largo - paso) // 2)
            desde = siguiente + 1 if desde < siguiente < hasta else hasta
    return trozos


def cercanos_en_documentos(texto, trozos, cuantos=3):
    """Los `cuantos` trozos de documentos más parecidos a `texto` (ya partidos con trozos_de_paginas)."""
    return mejores(trozos, texto)[:cuantos]
