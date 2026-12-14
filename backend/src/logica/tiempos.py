"""El segundo exacto en que se dice una cita, con los tiempos por palabra de la transcripción.

Un turno puede durar más de un minuto: su inicio no sirve para saltar a una frase. Aquí se
busca la cita en el texto completo, con la misma comparación de logica/textos.py, y el tiempo
sale de su primera y su última palabra.

`palabras` (de logica/normalizar.con_palabras) trae un elemento por turno:
{inicio_seg, hablante_id, palabras: [[texto con su puntuación, inicio, fin], ...]}.
"""
import math
from bisect import bisect_right

from logica.textos import buscar_todas, preparar


def indice(palabras):
    """Prepara las búsquedas. Se arma una vez por audiencia."""
    texto, comienzos, tiempos, turnos = "", [], [], []
    for t in palabras:
        desde = len(texto)
        for palabra, inicio, fin in t["palabras"]:
            comienzos.append(len(texto))
            tiempos.append((inicio, fin))
            texto += palabra + " "
        turnos.append((t["inicio_seg"], t["hablante_id"], desde, len(texto)))
    return {"preparado": preparar(texto), "comienzos": comienzos, "tiempos": tiempos,
            "turnos": turnos}


def ubicar(cita, inicio_seg, indice, hablante_id=None):
    """(inicio_seg, fin_seg) exactos de `cita`, o None si no se encuentra.

    `inicio_seg` es el segundo que ya se tenía: el inicio del turno donde está la cita o, si ya
    se había ubicado, el suyo. Si la cita se repite, se elige:
    1. la que empieza en ese mismo segundo (así, volver a ubicar no la mueve);
    2. la primera que empieza dentro de ese turno. Es la misma que comprueban hechos y chat, y
       quien la oye desde ahí alcanza a oír también las repeticiones.
    Nunca se va a otro turno: antes que un segundo equivocado, mejor None.

    El inicio se redondea hacia abajo y el fin hacia arriba, para no cortar ninguna palabra.
    """
    halladas = []
    for desde, hasta in buscar_todas(cita, indice["preparado"]):
        primera = bisect_right(indice["comienzos"], desde) - 1
        ultima = bisect_right(indice["comienzos"], hasta - 1) - 1
        inicio = math.floor(indice["tiempos"][primera][0])
        fin = max(math.ceil(indice["tiempos"][ultima][1]), inicio + 1)
        turno = next(t for t in indice["turnos"] if t[2] <= desde < t[3])
        if hablante_id is None or turno[1] == hablante_id:
            halladas.append((inicio, fin, turno[0]))
    elegida = next((h for h in halladas if h[0] == inicio_seg), None) or next(
        (h for h in halladas if h[2] == inicio_seg), None
    )
    return elegida[:2] if elegida else None


# --- Aplicarlo a cada cosa que cita el video. Sin índice, o sin hallar la cita, queda igual. ---


def en_hechos(hechos, indice):
    """Hechos con inicio_seg y fin_seg exactos, otra vez en orden de tiempo."""
    return sorted(
        (_con_tiempo(h, h["cita"], indice, h["hablante_id"], fin=True) for h in hechos),
        key=lambda h: (h["inicio_seg"], h["fin_seg"]),
    )


def en_citas(citas, indice):
    """Citas del chat o de la ficha. Las de documentos no cambian."""
    return [
        _con_tiempo(c, c["texto"], indice) if c["fuente"] == "video" else c for c in citas
    ]


def en_momentos(momentos, indice):
    """El segundo de un momento es el de su respuesta, que es de quien habla `hablante_id`."""
    return sorted(
        (_con_tiempo(m, m["respuesta"], indice, m["hablante_id"]) for m in momentos),
        key=lambda m: m["inicio_seg"],
    )


def en_diferencias(diferencias, hechos):
    """Una diferencia lleva el segundo de su hecho."""
    de_hecho = {h["hecho_id"]: h["inicio_seg"] for h in hechos}
    return sorted(
        ({**d, "inicio_seg": de_hecho.get(d["hecho_id"], d["inicio_seg"])} for d in diferencias),
        key=lambda d: (d["inicio_seg"], d["hecho_id"]),
    )


def _con_tiempo(elemento, cita, indice, hablante_id=None, fin=False):
    hallado = indice and ubicar(cita, elemento["inicio_seg"], indice, hablante_id)
    if not hallado:
        return elemento
    return {**elemento, "inicio_seg": hallado[0], **({"fin_seg": hallado[1]} if fin else {})}
