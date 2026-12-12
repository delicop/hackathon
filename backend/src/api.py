"""Lambda `api`: rutas 1 a 5 de CONTRATO_API.md."""
import base64
import json
import re
import secrets
from datetime import datetime, timezone
from decimal import Decimal

from botocore.exceptions import ClientError

import datos


class ErrorApi(Exception):
    def __init__(self, http, codigo, mensaje):
        super().__init__(mensaje)
        self.http, self.codigo, self.mensaje = http, codigo, mensaje


def invalida(mensaje):
    return ErrorApi(400, "SOLICITUD_INVALIDA", mensaje)


# --- Ayudas ---------------------------------------------------------------


def responder(http, cuerpo):
    return {
        "statusCode": http,
        "headers": {"Content-Type": "application/json; charset=utf-8"},
        "body": json.dumps(cuerpo, ensure_ascii=False, default=_a_json),
    }


def _a_json(valor):
    if isinstance(valor, Decimal):
        return int(valor)
    raise TypeError(f"No se puede convertir {type(valor)}")


def leer_cuerpo(evento):
    texto = evento.get("body") or ""
    try:
        if evento.get("isBase64Encoded"):
            texto = base64.b64decode(texto).decode("utf-8")
        cuerpo = json.loads(texto)
    except ValueError:
        raise invalida("El cuerpo no es JSON válido")
    if not isinstance(cuerpo, dict):
        raise invalida("El cuerpo debe ser un objeto JSON")
    return cuerpo


def texto_obligatorio(objeto, campo, donde):
    valor = objeto.get(campo) if isinstance(objeto, dict) else None
    if not isinstance(valor, str) or not valor.strip():
        raise invalida(f"Falta {donde}")
    return valor.strip()


def nombre_archivo(objeto, donde):
    nombre = texto_obligatorio(objeto, "nombre", donde)
    if len(nombre) > 200 or re.search(r"[/\\\x00-\x1f]", nombre):
        raise invalida(f"{donde} no es un nombre de archivo válido")
    return nombre


def buscar(audiencia_id):
    meta = datos.leer_meta(audiencia_id)
    if not meta:
        raise ErrorApi(404, "NO_ENCONTRADA", "La audiencia no existe")
    return meta


def enlace_subida(clave, tipo):
    return {
        "url": datos.s3.generate_presigned_url(
            "put_object",
            Params={"Bucket": datos.BUCKET, "Key": clave, "ContentType": tipo},
            ExpiresIn=datos.VENCE_SEG,
        ),
        "metodo": "PUT",
        "encabezados": {"Content-Type": tipo},
    }


def lanzar_proceso(audiencia_id):
    """Paso B5: aquí se invocará `iniciar_transcripcion`. En local se reemplaza."""


# --- Rutas ----------------------------------------------------------------


def crear(evento):
    cuerpo = leer_cuerpo(evento)
    titulo = texto_obligatorio(cuerpo, "titulo", "titulo")
    video = cuerpo.get("video")
    nombre_video = nombre_archivo(video, "video.nombre")
    tipo_video = texto_obligatorio(video, "tipo", "video.tipo")
    if not tipo_video.startswith("video/"):
        raise invalida("video.tipo debe empezar por video/")

    documentos = cuerpo.get("documentos", [])
    if not isinstance(documentos, list):
        raise invalida("documentos debe ser una lista")
    nombres = [nombre_archivo(d, "documentos[].nombre") for d in documentos]
    if len(set(nombres)) != len(nombres):
        raise invalida("Hay documentos con el mismo nombre")

    desfase = cuerpo.get("desfase_seg", 0)
    if type(desfase) is not int or desfase < 0:
        raise invalida("desfase_seg debe ser un entero mayor o igual a 0")

    audiencia_id = "aud_" + secrets.token_hex(5)
    video_key = f"videos/{audiencia_id}/{nombre_video}"
    datos.crear_audiencia(
        {
            "audiencia_id": audiencia_id,
            "titulo": titulo,
            "estado": "creada",
            "mensaje_error": None,
            "creada_en": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "duracion_seg": None,
            "desfase_seg": desfase,
            "video_key": video_key,
            "documentos": [{"nombre": n} for n in nombres],
            "hablantes": None,
        }
    )
    return responder(
        201,
        {
            "audiencia_id": audiencia_id,
            "subida_video": enlace_subida(video_key, tipo_video),
            "subida_documentos": [
                {
                    "nombre": n,
                    **enlace_subida(f"documentos/{audiencia_id}/{n}", "application/pdf"),
                }
                for n in nombres
            ],
        },
    )


def procesar(evento, audiencia_id):
    meta = buscar(audiencia_id)
    estado = meta["estado"]
    if estado == "creada":
        try:
            datos.s3.head_object(Bucket=datos.BUCKET, Key=meta["video_key"])
        except ClientError as e:
            if e.response["Error"]["Code"] in ("404", "NoSuchKey", "NotFound"):
                raise invalida("El video todavía no se ha subido")
            raise
        # `desde` evita lanzar dos veces el proceso si llegan dos llamadas.
        if datos.cambiar_estado(meta, "transcribiendo", desde="creada"):
            lanzar_proceso(audiencia_id)
            estado = "transcribiendo"
        else:
            estado = buscar(audiencia_id)["estado"]
    return responder(202, {"audiencia_id": audiencia_id, "estado": estado})


def listar(evento):
    campos = ("audiencia_id", "titulo", "estado", "creada_en")
    filas = datos.consultar("LISTA", descendente=True)
    return responder(200, {"audiencias": [{c: f[c] for c in campos} for f in filas]})


def detalle(evento, audiencia_id):
    meta = buscar(audiencia_id)
    totales = None
    if meta["estado"] == "lista":
        pk = f"AUD#{audiencia_id}"
        totales = {
            "hechos": len(datos.consultar(pk, "HECHO#")),
            "diferencias": len(datos.consultar(pk, "DIF#")),
        }
    campos = (
        "audiencia_id", "titulo", "estado", "mensaje_error", "creada_en",
        "duracion_seg", "desfase_seg", "hablantes", "documentos",
    )
    return responder(
        200,
        {
            **{c: meta[c] for c in campos},
            "video_url": datos.s3.generate_presigned_url(
                "get_object",
                Params={"Bucket": datos.BUCKET, "Key": meta["video_key"]},
                ExpiresIn=datos.VENCE_SEG,
            ),
            "totales": totales,
        },
    )


def hechos(evento, audiencia_id):
    if buscar(audiencia_id)["estado"] != "lista":
        raise ErrorApi(409, "NO_LISTA", "La audiencia todavía no está lista")
    campos = (
        "hecho_id", "inicio_seg", "fin_seg", "hablante_id", "tipo", "texto", "cita",
    )
    filas = datos.consultar(f"AUD#{audiencia_id}", "HECHO#")
    return responder(200, {"hechos": [{c: f[c] for c in campos} for f in filas]})


RUTAS = [
    ("POST", r"/audiencias", crear),
    ("GET", r"/audiencias", listar),
    ("POST", r"/audiencias/([^/]+)/procesar", procesar),
    ("GET", r"/audiencias/([^/]+)", detalle),
    ("GET", r"/audiencias/([^/]+)/hechos", hechos),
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
    except ErrorApi as e:
        return responder(e.http, {"error": {"codigo": e.codigo, "mensaje": e.mensaje}})
    except Exception as e:
        print(f"ERROR {metodo} {ruta}: {e!r}")
        return responder(
            500, {"error": {"codigo": "ERROR_INTERNO", "mensaje": "Algo falló en el servidor"}}
        )
