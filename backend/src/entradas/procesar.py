"""Lambda `procesar_transcripcion`: la dispara EventBridge cuando termina un trabajo de Transcribe.

Normaliza, extrae hechos, prepara los documentos para la búsqueda, calcula el enfoque y deja
la audiencia en `lista`. Cualquier falla la deja en `error` con un mensaje entendible.
"""
import time

from entradas.api import calcular_enfoque
from logica import diferencias, hechos, normalizar
from servicios import almacen, buscador, documentos, modelo, repositorio, transcriptor


class FallaEntendible(Exception):
    """Su mensaje se le muestra tal cual a quien usa la app."""


def handler(evento, contexto=None):
    if "recalcular_diferencias" in evento:
        return recalcular_diferencias(evento["recalcular_diferencias"])
    detalle = evento.get("detail") or {}
    audiencia_id = detalle.get("TranscriptionJobName", "")
    meta = repositorio.leer_meta(audiencia_id) if audiencia_id.startswith("aud_") else None
    if not meta:
        print(f"Procesar: el trabajo {audiencia_id!r} no es de una audiencia; se ignora")
        return
    if detalle.get("TranscriptionJobStatus") == "FAILED":
        print(f"Procesar: Transcribe falló en {audiencia_id}: {transcriptor.motivo_de_falla(audiencia_id)}")
        repositorio.cambiar_estado(
            meta, "error", desde="transcribiendo",
            mensaje_error="No se pudo transcribir el archivo. Revise que sea un video con audio.",
        )
        return
    # Si el aviso llega dos veces, solo el primero pasa de `transcribiendo` a `extrayendo`.
    if not repositorio.cambiar_estado(meta, "extrayendo", desde="transcribiendo"):
        print(f"Procesar: {audiencia_id} ya se estaba procesando; se ignora el aviso repetido")
        return
    try:
        procesar(meta)
    except Exception as e:
        print(f"ERROR al procesar {audiencia_id}: {e!r}")
        mensaje = str(e) if isinstance(e, FallaEntendible) else "Falló el procesamiento de la audiencia"
        repositorio.cambiar_estado(meta, "error", mensaje_error=mensaje)


def procesar(meta):
    audiencia_id, inicio = meta["audiencia_id"], time.monotonic()

    def avance(etapa):
        print(f"Procesar {audiencia_id}: {etapa} a los {time.monotonic() - inicio:.1f} s")

    crudo = almacen.leer_json(almacen.clave_crudo(audiencia_id))
    if crudo is None:
        raise RuntimeError("Transcribe terminó pero no dejó crudo.json")
    turnos = normalizar.normalizar(crudo)
    if not turnos:
        raise FallaEntendible("El video no tiene voz que se pueda transcribir")
    almacen.guardar_turnos(audiencia_id, turnos)
    repositorio.cambiar_estado(meta, "extrayendo", **normalizar.resumen(turnos))
    avance(f"{len(turnos)} turnos")

    resultado = hechos.extraer(turnos, modelo.pedir_json)
    repositorio.guardar_hechos(audiencia_id, resultado["hechos"])
    repositorio.cambiar_estado(meta, "indexando")
    avance(f"{len(resultado['hechos'])} hechos, descartados {resultado['descartados']}")

    paginas = documentos.preparar(audiencia_id, [d["nombre"] for d in meta["documentos"]])
    avance(f"{paginas} páginas de documentos")
    calcular_diferencias(audiencia_id, resultado["hechos"])
    avance("diferencias")
    try:
        calcular_enfoque(repositorio.leer_meta(audiencia_id))
        avance("enfoque")
    except Exception as e:  # la ruta 10 lo vuelve a intentar cuando la pidan
        print(f"Procesar {audiencia_id}: no se pudo calcular el enfoque: {e!r}")
    repositorio.cambiar_estado(meta, "lista")
    avance("lista")


def calcular_diferencias(audiencia_id, lista_de_hechos):
    """Si falla, la audiencia igual queda lista, sin diferencias (la ruta 6 devuelve [])."""
    try:
        r = diferencias.calcular(
            lista_de_hechos, buscador.todas_las_paginas(audiencia_id), modelo.pedir_json
        )
    except Exception as e:
        print(f"Procesar {audiencia_id}: no se pudieron calcular las diferencias: {e!r}")
        return None
    repositorio.guardar_diferencias(audiencia_id, r["diferencias"])
    print(f"Procesar {audiencia_id}: {len(r['diferencias'])} diferencias de {r['revisados']} "
          f"hechos revisados; descartadas {r['descartados']}")
    return r


def recalcular_diferencias(audiencia_id):
    """Invocación manual (local/diferencias_aws.py --lambda): sin volver a transcribir."""
    meta = repositorio.leer_meta(audiencia_id)
    if not meta or meta["estado"] != "lista":
        return {"error": f"{audiencia_id} no existe o no está lista"}
    r = calcular_diferencias(audiencia_id, repositorio.leer_hechos(audiencia_id))
    if r is None:
        return {"error": "falló el cálculo; ver los logs"}
    return {"diferencias": len(r["diferencias"]), "revisados": r["revisados"],
            "descartados": r["descartados"]}
