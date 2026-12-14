"""Paso B2: de una transcripción cruda a turnos {inicio_seg, fin_seg, hablante_id, texto}.

Amazon Transcribe es la fuente en AWS. Whisper se usa en local mientras tanto.
"""
import math

MAXIMO_TURNO_SEG = 60  # pasado esto, el turno se corta en la siguiente pausa
PAUSA_SEG = 1.0  # silencio entre dos palabras que cuenta como pausa
TOPE_TURNO_SEG = 120  # si nunca hay pausa, se corta aquí para que la pantalla no muestre un muro
FIN_DE_ORACION = ".?!…"


def normalizar(crudo):
    return con_palabras(crudo)[0]


def con_palabras(crudo):
    """(turnos, palabras). `palabras` trae, por cada turno, sus palabras con los segundos en que
    empieza y termina cada una (para logica/tiempos.py); unidas con espacios dan su texto.

    Un turno nuevo cada vez que cambia el hablante, o en una pausa tras 60 s del mismo.

    Admite las etiquetas de hablante en cada palabra (`speaker_label`, formato actual) o en
    `results.speaker_labels.segments` (formato anterior). Sin etiquetas, hablante_id es None.
    """
    resultados = crudo["results"]
    por_tiempo = _hablantes_por_tiempo(resultados.get("speaker_labels"))
    turnos, actual, ultima = [], None, None
    for item in resultados.get("items", []):
        contenido = item["alternatives"][0]["content"]
        if item["type"] == "punctuation":
            if actual:
                actual["palabras"][-1][0] += contenido
                if contenido in FIN_DE_ORACION:
                    actual["oracion_cerrada"] = True
            continue
        inicio, fin = float(item["start_time"]), float(item["end_time"])
        hablante = item.get("speaker_label") or por_tiempo.get(item["start_time"])
        if actual and not _sigue(actual, hablante, inicio, ultima):
            turnos.append(actual)
            actual = None
        if actual is None:
            actual = {"inicio": inicio, "hablante_id": hablante, "palabras": []}
        actual["palabras"].append([contenido, inicio, fin])
        actual["fin"], actual["oracion_cerrada"], ultima = fin, False, fin
    if actual:
        turnos.append(actual)
    salida, palabras = [], []
    for t in turnos:
        turno = _a_turno({**t, "texto": " ".join(p[0] for p in t["palabras"])})
        salida.append(turno)
        palabras.append({"inicio_seg": turno["inicio_seg"], "hablante_id": t["hablante_id"],
                         "palabras": t["palabras"]})
    return salida, palabras


def desde_whisper(segmentos):
    """Segmentos de Whisper [{inicio, fin, texto}]. Whisper no separa hablantes: None."""
    return [
        _a_turno({"inicio": s["inicio"], "fin": s["fin"], "hablante_id": None, "texto": s["texto"]})
        for s in segmentos
    ]


def resumen(turnos):
    """duracion_seg y hablantes (en el orden en que aparecen), para guardar en META."""
    ids = list(dict.fromkeys(t["hablante_id"] for t in turnos if t["hablante_id"]))
    return {
        "duracion_seg": max((t["fin_seg"] for t in turnos), default=0),
        "hablantes": [{"hablante_id": h, "nombre": f"Hablante {i}"} for i, h in enumerate(ids, 1)],
    }


def _sigue(actual, hablante, inicio, ultima):
    if hablante != actual["hablante_id"]:
        return False
    dura = inicio - actual["inicio"]
    if dura >= TOPE_TURNO_SEG:
        return False
    hubo_pausa = inicio - ultima >= PAUSA_SEG or actual["oracion_cerrada"]
    return not (dura >= MAXIMO_TURNO_SEG and hubo_pausa)


def _hablantes_por_tiempo(etiquetas):
    if not etiquetas:
        return {}
    return {
        item["start_time"]: item["speaker_label"]
        for segmento in etiquetas.get("segments", [])
        for item in segmento.get("items", [])
    }


def _a_turno(t):
    """Segundos enteros, como en todo el contrato. Cada turno dura al menos 1 segundo."""
    inicio = math.floor(t["inicio"])
    return {
        "inicio_seg": inicio,
        "fin_seg": max(math.floor(t["fin"]), inicio + 1),
        "hablante_id": t["hablante_id"],
        "texto": t["texto"],
    }
