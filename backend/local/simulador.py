"""Reemplaza Transcribe y Bedrock: recorre los estados y guarda hechos y turnos inventados.

Nada de eso sale del video subido. Es relleno para probar la API y la pantalla.
"""
import os
import subprocess
import tempfile
import threading
import time

from servicios import almacen, repositorio

PAUSA_SEG = float(os.environ.get("PAUSA_SEG", "6"))
HABLANTES = [
    {"hablante_id": "spk_0", "nombre": "Hablante 1"},
    {"hablante_id": "spk_1", "nombre": "Hablante 2"},
]
# (hablante, tipo, texto, cita)
FRASES = [
    ("spk_1", "hecho", "La reunión fue el 3 de marzo en la alcaldía.", "la reunión fue el tres de marzo en la alcaldía"),
    ("spk_1", "afirmacion", "Dice que presentó la denuncia ese mismo día.", "yo fui ese mismo día a poner la denuncia"),
    ("spk_0", "afirmacion", "Sostiene que el informe se entregó completo.", "el informe se entregó completo"),
    ("spk_1", "admision", "Reconoce que no guardó copia del documento.", "no, la verdad no guardé copia"),
    ("spk_1", "hecho", "El traslado a Bogotá ocurrió en junio.", "en junio nos trasladamos a Bogotá"),
    ("spk_0", "admision", "Acepta que la respuesta llegó tarde.", "sí, esa respuesta llegó tarde"),
]


def hechos_inventados(duracion_seg):
    cantidad = min(24, max(1, duracion_seg // 10))
    hechos = []
    for i in range(cantidad):
        hablante, tipo, texto, cita = FRASES[i % len(FRASES)]
        inicio = duracion_seg * i // cantidad
        hechos.append(
            {
                "hecho_id": f"h_{i + 1:04d}",
                "inicio_seg": inicio,
                "fin_seg": min(inicio + 8, duracion_seg),
                "hablante_id": hablante,
                "tipo": tipo,
                "texto": f"[Simulado] {texto}",
                "cita": cita,
            }
        )
    return hechos


def turnos_inventados(hechos):
    """Un turno por hecho: su cita, dicha en el mismo momento por el mismo hablante."""
    return [
        {
            "inicio_seg": h["inicio_seg"],
            "fin_seg": h["fin_seg"],
            "hablante_id": h["hablante_id"],
            "texto": f"[Simulado] {h['cita']}",
        }
        for h in hechos
    ]


def duracion_video(clave):
    with tempfile.NamedTemporaryFile() as archivo:
        almacen.descargar(clave, archivo)
        archivo.flush()
        r = subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "v:0",
             "-show_entries", "stream=codec_type:format=duration",
             "-of", "default=noprint_wrappers=1", archivo.name],
            capture_output=True, text=True,
        )
    valores = dict(linea.split("=", 1) for linea in r.stdout.split() if "=" in linea)
    try:
        if valores.get("codec_type") != "video":
            raise ValueError
        return int(float(valores["duration"]))
    except (KeyError, ValueError):
        raise ValueError("El archivo subido no es un video válido")


def recorrer(audiencia_id, pausa=None):
    pausa = PAUSA_SEG if pausa is None else pausa
    meta = repositorio.leer_meta(audiencia_id)
    try:
        time.sleep(pausa)
        duracion = duracion_video(meta["video_key"])
        repositorio.cambiar_estado(meta, "extrayendo", duracion_seg=duracion, hablantes=HABLANTES)
        time.sleep(pausa)
        hechos = hechos_inventados(duracion)
        almacen.guardar_turnos(audiencia_id, turnos_inventados(hechos))
        repositorio.guardar_hechos(audiencia_id, hechos)
        repositorio.cambiar_estado(meta, "indexando")
        time.sleep(pausa)
        repositorio.cambiar_estado(meta, "lista")
    except Exception as e:
        print(f"ERROR al simular {audiencia_id}: {e!r}")
        mensaje = str(e) if isinstance(e, ValueError) else "Falló el procesamiento"
        repositorio.cambiar_estado(meta, "error", mensaje_error=mensaje)


def lanzar(audiencia_id):
    threading.Thread(target=recorrer, args=(audiencia_id,), daemon=True).start()
