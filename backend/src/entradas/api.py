"""Lambda `api`: todas las rutas de CONTRATO_API.md."""
import base64
import json
import os
import re
import secrets
import time
from datetime import datetime, timezone
from decimal import Decimal

from logica import audio, chat, conversacion, enfoque, ficha, notas, tiempos
from logica.validaciones import (
    SolicitudInvalida, validar_audiencia, validar_audio, validar_historial, validar_nota,
    validar_pregunta, validar_preparado_por, validar_texto_voz, validar_voz,
)
from servicios import almacen, buscador, funciones, limites, modelo, reloj, repositorio, voz

CHAT_SEG = 22  # el contrato promete menos de 25 en total
ENFOQUE_SEG = 25


class ErrorApi(Exception):
    def __init__(self, http, codigo, mensaje):
        super().__init__(mensaje)
        self.http, self.codigo, self.mensaje = http, codigo, mensaje


# --- Ayudas ---------------------------------------------------------------


def responder(http, cuerpo):
    return {
        "statusCode": http,
        "headers": {"Content-Type": "application/json; charset=utf-8"},
        "body": json.dumps(cuerpo, ensure_ascii=False, default=_a_json),
    }


def responder_error(http, codigo, mensaje):
    return responder(http, {"error": {"codigo": codigo, "mensaje": mensaje}})


def _a_json(valor):
    if isinstance(valor, Decimal):
        return int(valor)
    raise TypeError(f"No se puede convertir {type(valor)}")


def leer_cuerpo(evento):
    texto = evento.get("body") or ""
    try:
        if evento.get("isBase64Encoded"):
            texto = base64.b64decode(texto).decode("utf-8")
        return json.loads(texto)
    except ValueError:
        raise SolicitudInvalida("El cuerpo no es JSON válido")


def buscar(audiencia_id):
    meta = repositorio.leer_meta(audiencia_id)
    if not meta:
        raise ErrorApi(404, "NO_ENCONTRADA", "La audiencia no existe")
    return meta


def exigir_lista(audiencia_id):
    meta = buscar(audiencia_id)
    if meta["estado"] != "lista":
        raise ErrorApi(409, "NO_LISTA", "La audiencia todavía no está lista")
    return meta


def datos_subida(clave, tipo):
    return {
        "url": almacen.enlace_subida(clave, tipo),
        "metodo": "PUT",
        "encabezados": {"Content-Type": tipo},
    }


def ahora():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def lanzar_proceso(audiencia_id):
    """Invoca la Lambda `iniciar_transcripcion` sin esperarla. En local se reemplaza."""
    funciones.invocar_en_segundo_plano(os.environ["FUNCION_INICIAR"], {"audiencia_id": audiencia_id})


# --- Rutas ----------------------------------------------------------------


def crear(evento):
    solicitud = validar_audiencia(leer_cuerpo(evento))
    video, documentos = solicitud["video"], solicitud["documentos"]
    audiencia_id = "aud_" + secrets.token_hex(5)
    video_key = f"videos/{audiencia_id}/{video['nombre']}"
    repositorio.crear_audiencia(
        {
            "audiencia_id": audiencia_id,
            "titulo": solicitud["titulo"],
            "estado": "creada",
            "mensaje_error": None,
            "creada_en": ahora(),
            "duracion_seg": None,
            "desfase_seg": solicitud["desfase_seg"],
            "video_key": video_key,
            "documentos": documentos,
            "hablantes": None,
        }
    )
    return responder(
        201,
        {
            "audiencia_id": audiencia_id,
            "subida_video": datos_subida(video_key, video["tipo"]),
            "subida_documentos": [
                {
                    **d,
                    **datos_subida(
                        almacen.clave_documento(audiencia_id, d["nombre"]), "application/pdf"
                    ),
                }
                for d in documentos
            ],
        },
    )


def procesar(evento, audiencia_id):
    meta = buscar(audiencia_id)
    estado = meta["estado"]
    if estado == "creada":
        if not almacen.existe(meta["video_key"]):
            raise SolicitudInvalida("El video todavía no se ha subido")
        limites.gastar("procesamientos")
        # `desde` evita lanzar dos veces el proceso si llegan dos llamadas.
        if repositorio.cambiar_estado(
            meta, "transcribiendo", desde="creada", procesada_desde=int(time.time())
        ):
            try:
                lanzar_proceso(audiencia_id)
            except Exception:
                # Sin esto quedaría en `transcribiendo` para siempre: procesar no relanza.
                repositorio.cambiar_estado(
                    meta, "error", mensaje_error="No se pudo iniciar el procesamiento"
                )
                raise
            estado = "transcribiendo"
        else:
            estado = buscar(audiencia_id)["estado"]
    return responder(202, {"audiencia_id": audiencia_id, "estado": estado})


def listar(evento):
    campos = ("audiencia_id", "titulo", "estado", "creada_en")
    filas = repositorio.listar_audiencias()
    return responder(200, {"audiencias": [{c: f[c] for c in campos} for f in filas]})


def detalle(evento, audiencia_id):
    meta = buscar(audiencia_id)
    totales = None
    if meta["estado"] == "lista":
        totales = repositorio.contar_totales(audiencia_id)
    campos = (
        "audiencia_id", "titulo", "estado", "mensaje_error", "creada_en",
        "duracion_seg", "desfase_seg", "hablantes", "documentos",
    )
    return responder(
        200,
        {
            **{c: meta[c] for c in campos},
            "video_url": almacen.enlace_lectura(meta["video_key"]),
            "totales": totales,
        },
    )


def hechos(evento, audiencia_id):
    exigir_lista(audiencia_id)
    campos = (
        "hecho_id", "inicio_seg", "fin_seg", "hablante_id", "tipo", "texto", "cita",
    )
    filas = repositorio.leer_hechos(audiencia_id)
    return responder(200, {"hechos": [{c: f[c] for c in campos} for f in filas]})


def diferencias(evento, audiencia_id):
    exigir_lista(audiencia_id)
    campos = (
        "diferencia_id", "hecho_id", "inicio_seg", "hablante_id", "resultado",
        "dicho_en_audiencia", "dice_el_documento", "documento", "pagina", "explicacion",
    )
    filas = repositorio.leer_diferencias(audiencia_id)
    return responder(200, {"diferencias": [{c: f.get(c) for c in campos} for f in filas]})


def turnos(evento, audiencia_id):
    exigir_lista(audiencia_id)
    campos = ("inicio_seg", "fin_seg", "hablante_id", "texto")
    filas = almacen.leer_turnos(audiencia_id)
    return responder(200, {"turnos": [{c: f[c] for c in campos} for f in filas]})


def preguntar(evento, audiencia_id):
    vence = time.monotonic() + CHAT_SEG
    meta = exigir_lista(audiencia_id)
    cuerpo = leer_cuerpo(evento)
    pregunta = validar_pregunta(cuerpo)
    historial = validar_historial(cuerpo)
    # La orden de anotar solo vale en lo que la persona escribe ahora, nunca en el historial.
    por_anotar = notas.separar_orden(pregunta)
    if por_anotar is not None:
        return anotar_desde_el_chat(audiencia_id, por_anotar)
    limites.gastar("preguntas")
    # Las notas no son material del caso: tampoco entran por el historial.
    historial = conversacion.limpiar_historial(
        [t for t in historial if notas.separar_orden(t["pregunta"]) is None]
    )
    orientar = ficha.texto_para_orientar(meta.get("ficha"), meta.get("hablantes"))
    # Con historial, primero la pregunta se reescribe para que se entienda sola: con ella se busca.
    sola = conversacion.reescribir(pregunta, historial, orientar, modelo.pedir_json)
    fragmentos = buscador.buscar(audiencia_id, sola)
    if ficha.pide_panorama(sola):
        apoyo = ficha.fragmentos_de_apoyo(
            meta.get("ficha"), almacen.leer_turnos(audiencia_id), buscador.todas_las_paginas(audiencia_id)
        )
        fragmentos = apoyo + [f for f in fragmentos if f not in apoyo]
    area = (meta.get("enfoque") or {}).get("area")
    contexto = conversacion.orientacion(orientar, historial, pregunta, sola)
    respuesta = chat.responder(sola, fragmentos, modelo.pedir_json, vence, area, contexto)
    if any(c["fuente"] == "video" for c in respuesta["citas"]):
        respuesta["citas"] = tiempos.en_citas(respuesta["citas"], reloj.de(audiencia_id))
    return responder(200, {**respuesta, "nota_agregada": None})


def anotar_desde_el_chat(audiencia_id, texto):
    """No llama al modelo: la nota queda con las palabras de la persona."""
    if not texto:
        return responder(200, {"respuesta": notas.PIDE_TEXTO, "citas": [], "nota_agregada": None})
    nota = repositorio.crear_nota(audiencia_id, texto, None, ahora())
    return responder(
        200, {"respuesta": notas.confirmacion(texto), "citas": [], "nota_agregada": nota}
    )


def ver_notas(evento, audiencia_id):
    buscar(audiencia_id)
    campos = ("nota_id", "texto", "inicio_seg", "creada_en")
    filas = repositorio.leer_notas(audiencia_id)
    return responder(200, {"notas": [{c: f[c] for c in campos} for f in filas]})


def agregar_nota(evento, audiencia_id):
    buscar(audiencia_id)
    texto, inicio_seg = validar_nota(leer_cuerpo(evento))
    return responder(201, repositorio.crear_nota(audiencia_id, texto, inicio_seg, ahora()))


def borrar_nota(evento, audiencia_id, numero):
    if not repositorio.borrar_nota(audiencia_id, int(numero)):
        raise ErrorApi(404, "NO_ENCONTRADA", "La nota no existe")
    return responder(200, {"nota_id": f"n_{int(numero):04d}"})


def ver_resumen(evento, audiencia_id):
    meta = exigir_lista(audiencia_id)
    guardada = meta.get("ficha") or ficha.VACIA
    return responder(200, {c: guardada[c] for c in ("resumen", "personas", "citas")})


def ver_momentos(evento, audiencia_id):
    meta = exigir_lista(audiencia_id)
    campos = ("momento_id", "tipo", "inicio_seg", "hablante_id", "pregunta", "respuesta",
              "descripcion")
    filas = meta.get("momentos") or []
    return responder(200, {"momentos": [{c: f[c] for c in campos} for f in filas]})


def crear_informe(evento, audiencia_id):
    from logica import informe  # solo esta ruta carga python-docx

    meta = exigir_lista(audiencia_id)
    preparado_por = validar_preparado_por(leer_cuerpo(evento) if evento.get("body") else {})
    contenido = informe.armar(
        meta, repositorio.leer_hechos(audiencia_id), repositorio.leer_diferencias(audiencia_id),
        repositorio.leer_notas(audiencia_id), preparado_por,
        datetime.now(limites.COLOMBIA).strftime("%d/%m/%Y, %H:%M (hora de Colombia)"),
    )
    clave = almacen.guardar_informe(audiencia_id, contenido)
    return responder(
        200, {"url": almacen.enlace_descarga(clave, "informe.docx"), "nombre": "informe.docx"}
    )


def hablar(evento):
    cuerpo = leer_cuerpo(evento)
    texto, elegida = validar_texto_voz(cuerpo), validar_voz(cuerpo)
    limites.gastar("voz")
    mp3 = voz.hablar(texto, elegida)
    return responder(200, {"audio_base64": base64.b64encode(mp3).decode("ascii"), "formato": "mp3"})


def escuchar(evento):
    contenido, formato = validar_audio(leer_cuerpo(evento))
    try:
        codificacion, hz, preparado = audio.preparar(contenido, formato)
    except audio.AudioInvalido as e:
        raise SolicitudInvalida(str(e))
    limites.gastar("voz")
    return responder(200, {"texto": voz.escuchar(codificacion, hz, preparado)})


def calcular_enfoque(meta):
    """También la usará el final del procesamiento (paso B5)."""
    audiencia_id = meta["audiencia_id"]
    resultado = enfoque.calcular(
        meta["titulo"],
        [d["nombre"] for d in meta["documentos"]],
        buscador.primeras_paginas(audiencia_id),
        almacen.leer_turnos(audiencia_id),
        modelo.pedir_json,
        ENFOQUE_SEG,
    )
    repositorio.guardar_enfoque(audiencia_id, resultado)
    return resultado


def ver_enfoque(evento, audiencia_id):
    meta = exigir_lista(audiencia_id)
    guardado = meta.get("enfoque") or calcular_enfoque(meta)
    campos = ("area", "area_nombre", "preguntas_sugeridas")
    return responder(200, {c: guardado[c] for c in campos})


RUTAS = [
    ("POST", r"/audiencias", crear),
    ("GET", r"/audiencias", listar),
    ("POST", r"/audiencias/([^/]+)/procesar", procesar),
    ("GET", r"/audiencias/([^/]+)", detalle),
    ("GET", r"/audiencias/([^/]+)/hechos", hechos),
    ("GET", r"/audiencias/([^/]+)/diferencias", diferencias),
    ("GET", r"/audiencias/([^/]+)/turnos", turnos),
    ("POST", r"/audiencias/([^/]+)/preguntas", preguntar),
    ("GET", r"/audiencias/([^/]+)/enfoque", ver_enfoque),
    ("GET", r"/audiencias/([^/]+)/resumen", ver_resumen),
    ("GET", r"/audiencias/([^/]+)/momentos", ver_momentos),
    ("POST", r"/audiencias/([^/]+)/informe", crear_informe),
    ("GET", r"/audiencias/([^/]+)/notas", ver_notas),
    ("POST", r"/audiencias/([^/]+)/notas", agregar_nota),
    ("POST", r"/audiencias/([^/]+)/notas/n_(\d{1,8})/borrar", borrar_nota),
    ("POST", r"/voz/hablar", hablar),
    ("POST", r"/voz/escuchar", escuchar),
]


def handler(evento, contexto=None):
    metodo = evento["requestContext"]["http"]["method"]
    ruta = evento["rawPath"].rstrip("/")
    try:
        for m, patron, funcion in RUTAS:
            coincide = re.fullmatch(patron, ruta)
            if m == metodo and coincide:
                return funcion(evento, *coincide.groups())
        raise ErrorApi(404, "NO_ENCONTRADA", "La ruta no existe")
    except SolicitudInvalida as e:
        return responder_error(400, "SOLICITUD_INVALIDA", str(e))
    except limites.LimiteDeUso as e:
        print(f"LIMITE {metodo} {ruta}: {e}")
        return responder_error(429, "LIMITE_DE_USO", str(e))
    except ErrorApi as e:
        return responder_error(e.http, e.codigo, e.mensaje)
    except Exception as e:
        print(f"ERROR {metodo} {ruta}: {e!r}")
        return responder_error(500, "ERROR_INTERNO", "Algo falló en el servidor")
