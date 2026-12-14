"""Lambda `procesar_transcripcion`: la dispara EventBridge cuando termina un trabajo de Transcribe.

Normaliza, extrae hechos, prepara los documentos para la búsqueda, calcula el enfoque y deja
la audiencia en `lista`. Cualquier falla la deja en `error` con un mensaje entendible.
"""
import json
import time

from entradas.api import calcular_enfoque
from logica import diferencias, ficha, hablantes, hechos, momentos, normalizar, tiempos
from servicios import (
    almacen, buscador, conocimiento, documentos, medicion, modelo, reloj, repositorio,
    transcriptor,
)


class FallaEntendible(Exception):
    """Su mensaje se le muestra tal cual a quien usa la app."""


def handler(evento, contexto=None):
    if "recalcular_diferencias" in evento:
        return recalcular(evento["recalcular_diferencias"], ["diferencias"])
    if "recalcular" in evento:
        return recalcular(evento["recalcular"], evento.get("pasos") or [])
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
    medicion.empezar()

    def avance(etapa):
        print(f"Procesar {audiencia_id}: {etapa} a los {time.monotonic() - inicio:.1f} s")

    crudo = almacen.leer_json(almacen.clave_crudo(audiencia_id))
    if crudo is None:
        raise RuntimeError("Transcribe terminó pero no dejó crudo.json")
    turnos, palabras = normalizar.con_palabras(crudo)
    if not turnos:
        raise FallaEntendible("El video no tiene voz que se pueda transcribir")
    almacen.guardar_turnos(audiencia_id, turnos)
    almacen.guardar_json(almacen.clave_palabras(audiencia_id), palabras)
    resumen = normalizar.resumen(turnos)
    repositorio.cambiar_estado(meta, "extrayendo", **resumen)
    avance(f"{len(turnos)} turnos")
    roles = identificar_hablantes(meta, turnos, resumen["hablantes"])
    avance(f"hablantes: {roles}")

    resultado = hechos.extraer(
        turnos, modelo.pedir_json, roles=roles, indice=reloj.de(audiencia_id)
    )
    repositorio.guardar_hechos(audiencia_id, resultado["hechos"])
    repositorio.cambiar_estado(meta, "indexando")
    avance(f"{len(resultado['hechos'])} hechos, descartados {resultado['descartados']}")

    paginas = documentos.preparar(audiencia_id, [d["nombre"] for d in meta["documentos"]])
    avance(f"{paginas} páginas de documentos")
    indexar(audiencia_id, turnos)
    avance("indexado en la Knowledge Base")
    calcular_diferencias(audiencia_id, resultado["hechos"])
    avance("diferencias")
    try:
        calcular_enfoque(repositorio.leer_meta(audiencia_id))
        avance("enfoque")
    except Exception as e:  # la ruta 10 lo vuelve a intentar cuando la pidan
        print(f"Procesar {audiencia_id}: no se pudo calcular el enfoque: {e!r}")
    calcular_ficha(audiencia_id, turnos)
    avance("ficha")
    calcular_momentos(audiencia_id, turnos, roles)
    avance("momentos")
    guardar_medicion(meta, time.monotonic() - inicio)
    repositorio.cambiar_estado(meta, "lista")
    avance("lista")


def calcular_diferencias(audiencia_id, lista_de_hechos):
    """Si falla, la audiencia igual queda lista, sin diferencias (la ruta 6 devuelve [])."""
    try:
        r = diferencias.calcular(
            lista_de_hechos, buscador.todas_las_paginas(audiencia_id), modelo.pedir_json,
            buscar_documentos=buscador.buscador_de_documentos(audiencia_id),
        )
    except Exception as e:
        print(f"Procesar {audiencia_id}: no se pudieron calcular las diferencias: {e!r}")
        return None
    repositorio.guardar_diferencias(audiencia_id, r["diferencias"])
    print(f"Procesar {audiencia_id}: {len(r['diferencias'])} diferencias de {r['revisados']} "
          f"hechos revisados; descartadas {r['descartados']}")
    return r


PASOS = ("hablantes", "hechos", "indexar", "diferencias", "ficha", "momentos", "tiempos")


def recalcular(audiencia_id, pasos):
    """Invocación manual (local/recalcular_aws.py --lambda): rehace pasos sin transcribir.

    Los pasos van en orden: hablantes -> hechos -> indexar -> diferencias -> ficha -> momentos (las
    diferencias dependen de los hechos y del índice, los hechos usan los roles de los
    hablantes, y la ficha usa los nombres).
    """
    meta = repositorio.leer_meta(audiencia_id)
    if not meta or meta["estado"] != "lista":
        return {"error": f"{audiencia_id} no existe o no está lista"}
    if not pasos or any(p not in PASOS for p in pasos):
        return {"error": f"pasos debe ser una lista con {PASOS}"}
    informe = {}
    turnos = almacen.leer_turnos(audiencia_id) if {"hablantes", "hechos"} & set(pasos) else []
    roles = meta.get("roles") or {}
    if "hablantes" in pasos:
        roles = identificar_hablantes(meta, turnos, normalizar.resumen(turnos)["hablantes"]) or roles
        informe["hablantes"] = repositorio.leer_meta(audiencia_id)["hablantes"]
    lista_de_hechos = None
    if "hechos" in pasos:
        r = hechos.extraer(
            turnos, modelo.pedir_json, roles=roles, indice=reloj.de(audiencia_id)
        )
        repositorio.guardar_hechos(audiencia_id, r["hechos"])
        lista_de_hechos = r["hechos"]
        informe["hechos"] = {"total": len(r["hechos"]), "descartados": r["descartados"]}
    if "indexar" in pasos:
        informe["indexar"] = indexar(audiencia_id, turnos or almacen.leer_turnos(audiencia_id))
    if "diferencias" in pasos:
        r = calcular_diferencias(
            audiencia_id, lista_de_hechos or repositorio.leer_hechos(audiencia_id)
        )
        informe["diferencias"] = (
            {"error": "falló el cálculo; ver los logs"} if r is None else
            {"total": len(r["diferencias"]), "revisados": r["revisados"],
             "descartados": r["descartados"]}
        )
    if "ficha" in pasos:
        informe["ficha"] = calcular_ficha(audiencia_id, turnos or almacen.leer_turnos(audiencia_id))
    if "momentos" in pasos:
        informe["momentos"] = calcular_momentos(
            audiencia_id, turnos or almacen.leer_turnos(audiencia_id), roles
        )
    if "tiempos" in pasos:
        informe["tiempos"] = recolocar_tiempos(audiencia_id)
    return informe


def recolocar_tiempos(audiencia_id):
    """Pone el segundo exacto en lo ya guardado de una audiencia, sin modelo ni Transcribe.

    Antes deja una copia en S3. Solo cambian inicio_seg y fin_seg; repetirlo no cambia nada.
    """
    turnos, palabras = normalizar.con_palabras(almacen.leer_json(almacen.clave_crudo(audiencia_id)))
    if turnos != almacen.leer_turnos(audiencia_id):
        return {"error": "los turnos guardados no salen de su crudo.json; no se cambió nada"}
    meta = repositorio.leer_meta(audiencia_id)
    sin_clave = ("pk", "sk")
    antes = {
        "hechos": [{c: v for c, v in h.items() if c not in sin_clave}
                   for h in repositorio.leer_hechos(audiencia_id)],
        "diferencias": [{c: v for c, v in d.items() if c not in sin_clave}
                        for d in repositorio.leer_diferencias(audiencia_id)],
        "ficha": meta.get("ficha"), "momentos": meta.get("momentos"),
    }
    antes = json.loads(json.dumps(antes, default=int))  # DynamoDB da los números como Decimal
    copia = almacen.clave_copia(audiencia_id, time.strftime("%Y%m%dT%H%M%SZ", time.gmtime()))
    almacen.guardar_json(copia, antes)
    almacen.guardar_json(almacen.clave_palabras(audiencia_id), palabras)

    indice = tiempos.indice(palabras)
    sin_ubicar = [h["hecho_id"] for h in antes["hechos"] if not tiempos.ubicar(
        h["cita"], h["inicio_seg"], indice, h["hablante_id"])]
    nuevos = tiempos.en_hechos(antes["hechos"], indice)
    repositorio.guardar_hechos(audiencia_id, nuevos)
    repositorio.guardar_diferencias(
        audiencia_id, tiempos.en_diferencias(antes["diferencias"], nuevos)
    )
    if antes["ficha"]:
        repositorio.guardar_ficha(
            audiencia_id,
            {**antes["ficha"], "citas": tiempos.en_citas(antes["ficha"]["citas"], indice)},
        )
    if antes["momentos"]:
        repositorio.guardar_momentos(audiencia_id, tiempos.en_momentos(antes["momentos"], indice))
    return {"hechos": len(nuevos), "hechos_sin_ubicar": sin_ubicar, "copia": copia}


def identificar_hablantes(meta, turnos, lista):
    """Guarda en META los nombres comprobados y devuelve {hablante_id: rol}. Si falla, quedan
    "Hablante N" y la audiencia sigue su curso."""
    try:
        r = hablantes.identificar(turnos, lista, modelo.pedir_json)
    except Exception as e:
        print(f"Procesar {meta['audiencia_id']}: no se pudieron identificar los hablantes: {e!r}")
        return {}
    repositorio.guardar_hablantes(meta["audiencia_id"], r["hablantes"], r["roles"])
    print(f"Procesar {meta['audiencia_id']}: hablantes {r['hablantes']}; apoyos {r['apoyos']}; "
          f"descartados {r['descartados']}")
    return r["roles"]


def indexar(audiencia_id, turnos):
    """Publica los fragmentos en la Knowledge Base y espera el indexado, con tiempo acotado.
    Si no hay KB o falla, la búsqueda sigue con BM25: no bloquea `lista`."""
    if not conocimiento.configurada():
        return "sin Knowledge Base"
    try:
        n = conocimiento.publicar(audiencia_id, turnos, buscador.todas_las_paginas(audiencia_id))
        estado = conocimiento.sincronizar()
    except Exception as e:
        print(f"Procesar {audiencia_id}: falló el indexado en la Knowledge Base: {e!r}")
        return "error"
    print(f"Procesar {audiencia_id}: {n} fragmentos en la Knowledge Base, indexado {estado}")
    return estado


def calcular_ficha(audiencia_id, turnos):
    """Ficha del caso (ruta 11). Si falla, la ruta devuelve la ficha vacía; no bloquea `lista`."""
    meta = repositorio.leer_meta(audiencia_id)
    try:
        r = ficha.calcular(turnos, buscador.todas_las_paginas(audiencia_id), meta.get("hablantes"),
                           modelo.pedir_json, (meta.get("enfoque") or {}).get("area"))
    except Exception as e:
        print(f"Procesar {audiencia_id}: no se pudo calcular la ficha: {e!r}")
        return None
    r["citas"] = tiempos.en_citas(r["citas"], reloj.de(audiencia_id))
    repositorio.guardar_ficha(audiencia_id, r)
    print(f"Procesar {audiencia_id}: ficha con {len(r['citas'])} citas y {len(r['personas'])} personas")
    return r


def calcular_momentos(audiencia_id, turnos, roles):
    """Momentos a revisar (ruta 15). Si falla, la ruta devuelve []; no bloquea `lista`."""
    try:
        r = momentos.calcular(
            turnos, modelo.pedir_json, roles, indice=reloj.de(audiencia_id)
        )
    except Exception as e:
        print(f"Procesar {audiencia_id}: no se pudieron calcular los momentos: {e!r}")
        return None
    repositorio.guardar_momentos(audiencia_id, r["momentos"])
    print(f"Procesar {audiencia_id}: {len(r['momentos'])} momentos; descartados {r['descartados']}")
    return r


def guardar_medicion(meta, analisis_seg):
    """Lo gastado en este procesamiento, para la ficha técnica del informe."""
    try:
        desde = meta.get("procesada_desde")
        datos = {
            **medicion.leer(),
            "analisis_seg": round(analisis_seg),
            "total_seg": int(time.time()) - int(desde) if desde else None,
        }
        repositorio.guardar_medicion(meta["audiencia_id"], datos)
        print(f"Procesar {meta['audiencia_id']}: medición {datos}")
    except Exception as e:
        print(f"Procesar {meta['audiencia_id']}: no se pudo guardar la medición: {e!r}")
